import { describe, expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { applicationKeys, createSqlSink, fromSqlite, loadPreferences, migrate, syncApplications, syncJobs, type SqlExecutor } from "../src/index"

const fresh = () => fromSqlite(new Database(":memory:"))
const app = (over: Partial<Parameters<typeof syncApplications>[1][number]> = {}) => ({
  date: "2026-12-07", company: "Acme", role: "Java Software Engineer", status: "drafted", bucket: "Drafted", fit: 68, notes: "n", ...over,
})

describe("migrate", () => {
  test("creates JOBAI_ tables once and is idempotent", async () => {
    const db = fresh()
    const r1 = await migrate(db)
    expect(r1.applied.map((a) => a.version)).toEqual([1])
    const r2 = await migrate(db)
    expect(r2.applied).toEqual([])
    expect(r2.current).toBe(1)
    const tables = (await db.query<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'JOBAI_%' ORDER BY name")).map((t) => t.name)
    expect(tables).toEqual(["JOBAI_APPLICATIONS", "JOBAI_FX_RATES", "JOBAI_JOBS", "JOBAI_MIGRATIONS", "JOBAI_PREFERENCES", "JOBAI_STATUS_HISTORY"])
  })
  test("custom prefix and invalid prefix", async () => {
    const db = fresh()
    await migrate(db, { prefix: "MYAPP_JOBAI_" })
    expect((await db.query("SELECT name FROM sqlite_master WHERE name = 'MYAPP_JOBAI_APPLICATIONS'")).length).toBe(1)
    await expect(migrate(fresh(), { prefix: "x; DROP TABLE y" })).rejects.toThrow(/invalid table prefix/)
  })
})

describe("sync", () => {
  test("inserts, skips unchanged, updates changed and records status history", async () => {
    const db = fresh()
    await migrate(db)
    expect(await syncApplications(db, [app(), app({ company: "Globex", role: "Senior Backend Engineer" })])).toEqual({ inserted: 2, updated: 0, unchanged: 0, statusChanges: 2 })
    expect(await syncApplications(db, [app(), app({ company: "Globex", role: "Senior Backend Engineer" })])).toEqual({ inserted: 0, updated: 0, unchanged: 2, statusChanges: 0 })
    const r = await syncApplications(db, [app({ status: "applied", bucket: "Active", date: "2026-12-08" }), app({ company: "Globex", role: "Senior Backend Engineer" })], { origin: "portal", note: "sent" })
    expect(r).toEqual({ inserted: 0, updated: 1, unchanged: 1, statusChanges: 1 })
    const h = await db.query<{ from_status: string; to_status: string; origin: string }>(
      `SELECT from_status, to_status, origin FROM "JOBAI_STATUS_HISTORY" WHERE app_key = 'acme|java software engineer' ORDER BY id`,
    )
    expect(h.map((x) => `${x.from_status}>${x.to_status}@${x.origin}`)).toEqual(["null>drafted@sync", "drafted>applied@portal"])
  })
  test("keys are stable and repeats are numbered", () => {
    expect(applicationKeys([{ company: "Compañía Andina", role: "Arquitecto" }, { company: "compania andina", role: "Arquitecto!" }])).toEqual([
      "compania andina|arquitecto", "compania andina|arquitecto#2",
    ])
  })
  test("jobs, preferences and fx through the sink", async () => {
    const db = fresh()
    await migrate(db)
    const sink = createSqlSink(db)
    expect((await sink.jobs([{ key: "himalayas:a/b", title: "Java Dev", company: "Acme", rankScore: 80 }])).inserted).toBe(1)
    expect((await syncJobs(db, [{ key: "himalayas:a/b", title: "Java Dev", company: "Acme", rankScore: 85 }])).updated).toBe(1)
    await sink.preferences({ salary: { min: 8000000 } })
    await sink.preferences({ salary: { min: 9000000 } })
    expect(await loadPreferences(db)).toEqual({ salary: { min: 9000000 } })
    await sink.fxRate({ rate: 3523.12, source: "trm", valid_for: "2026-12-07" })
    await sink.fxRate({ rate: 3524, source: "trm", valid_for: "2026-12-07" })
    expect((await db.query<{ c: number }>(`SELECT COUNT(*) AS c FROM "JOBAI_FX_RATES"`))[0].c).toBe(1)
  })
  test("a failing write rolls the whole sync back", async () => {
    const db = fresh()
    await migrate(db)
    await expect(syncApplications(db, [app(), { ...app({ company: "X" }), company: null as any, role: null as any }])).rejects.toThrow()
    expect((await db.query<{ c: number }>(`SELECT COUNT(*) AS c FROM "JOBAI_APPLICATIONS"`))[0].c).toBe(0)
  })
})

describe("dialect SQL", () => {
  const recorder = (dialect: SqlExecutor["dialect"]) => {
    const seen: string[] = []
    const ex: SqlExecutor = { dialect, query: async (sql) => (seen.push(sql), []) }
    return { ex, seen }
  }
  test("postgres uses $n, quoted names, TIMESTAMPTZ and identity", async () => {
    const { ex, seen } = recorder("postgres")
    await migrate(ex)
    const all = seen.join("\n")
    expect(all).toContain(`CREATE TABLE "JOBAI_APPLICATIONS"`)
    expect(all).toContain("TIMESTAMPTZ")
    expect(all).toContain("GENERATED ALWAYS AS IDENTITY")
    expect(all).toContain("VALUES ($1, $2, $3, $4)")
  })
  test("sql server uses @pN, brackets and NVARCHAR", async () => {
    const { ex, seen } = recorder("mssql")
    await migrate(ex)
    const all = seen.join("\n")
    expect(all).toContain("CREATE TABLE [JOBAI_APPLICATIONS]")
    expect(all).toContain("NVARCHAR(300)")
    expect(all).toContain("IDENTITY(1,1)")
    expect(all).toContain("VALUES (@p1, @p2, @p3, @p4)")
  })
  test("mysql uses backticks and AUTO_INCREMENT", async () => {
    const { ex, seen } = recorder("mysql")
    await migrate(ex)
    expect(seen.join("\n")).toContain("CREATE TABLE `JOBAI_JOBS`")
    expect(seen.join("\n")).toContain("AUTO_INCREMENT")
  })
})
