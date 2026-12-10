import { describe, expect, test, beforeEach } from "bun:test"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseCsv, csvLine } from "./csv.js"
import { postingKey, readTracker, removeDuplicates, sameJob, updateStatus, TrackerConflict } from "./tracker.js"
import { readDocument, FileDenied } from "./files.js"
import { detectSignal, matchApp, propose, type EmailMessage } from "./classify.js"
import { archiveSlug, computeStats, listApplications } from "./data.js"
import { createJobAIHandler } from "./handler.js"
import { cleanupStaleDocs, lastActivity } from "./cleanup.js"

const HEADER = "date,company,sector,role,role_type,channel,status,contact_person,fit_rating,notes,cv_file,cover_letter_file,source,deadline"
const TRACKER = [
  HEADER,
  `2026-11-19,Compañía Ejemplo,Banking,Arquitecto Junior,,portal,applied,,62,"Applied via LinkedIn, ""quoted"" note",cv/a.tex,cover_letters/a.tex,https://x/1,`,
  `2026-12-07,Acme,Audit,Java Software Engineer,"Software Developer II, Data",portal,drafted,,68,Note one,cv/b.tex,cover_letters/b.tex,https://x/2,`,
  `2026-10-01,OldCo,IT,Dev,,online,no response,,40,,,,,`,
].join("\r\n") + "\r\n"

let root = ""
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "jobai-"))
  writeFileSync(join(root, "job_search_tracker.csv"), TRACKER, "utf-8")
  mkdirSync(join(root, "cv"))
  writeFileSync(join(root, "cv", "b.pdf"), "%PDF-1.4 test")
  writeFileSync(join(root, "secret.txt"), "nope")
  mkdirSync(join(root, "documents", "applications", "acme_java_software_engineer"), { recursive: true })
  writeFileSync(join(root, "documents", "applications", "acme_java_software_engineer", "job_posting.md"), "Posting text")
})

describe("csv", () => {
  test("quoted fields, embedded quotes and CRLF", () => {
    const recs = parseCsv(TRACKER)
    expect(recs.length).toBe(4)
    expect(recs[1].fields[9]).toBe('Applied via LinkedIn, "quoted" note')
    expect(recs[2].fields[4]).toBe("Software Developer II, Data")
  })
  test("csvLine quotes only when needed", () => expect(csvLine(["a", "b,c", 'd"e'])).toBe('a,"b,c","d""e"'))
})

describe("tracker updates", () => {
  test("changes only the target record, keeps every other byte", async () => {
    await updateStatus(root, {
      id: "2", expect: { company: "Acme", role: "Java Software Engineer", status: "drafted" },
      status: "applied", note: "portal: drafted -> applied", setDate: "2026-12-08",
    })
    const after = readFileSync(join(root, "job_search_tracker.csv"), "utf-8")
    const before = TRACKER.split("\r\n")
    const now = after.split("\r\n")
    expect(now[0]).toBe(before[0])
    expect(now[1]).toBe(before[1])
    expect(now[3]).toBe(before[3])
    expect(now[2]).toContain(",applied,")
    expect(now[2]).toStartWith("2026-12-08,Acme")
    expect(now[2]).toContain("Note one ")
    const { rows } = await readTracker(root)
    expect(rows[1].status).toBe("applied")
    expect(rows[1].role_type).toBe("Software Developer II, Data")
  })
  test("refuses a row that changed since it was read", async () => {
    await expect(
      updateStatus(root, { id: "2", expect: { company: "Acme", role: "Java Software Engineer", status: "applied" }, status: "interview", note: "x" }),
    ).rejects.toBeInstanceOf(TrackerConflict)
  })
  test("legacy 'no response' reads as final no_response", async () => {
    const apps = await listApplications(root)
    expect(apps[2].status).toBe("no_response")
    expect(apps[2].final).toBe(true)
  })
})

describe("data", () => {
  test("archive slug transliterates accents", () => expect(archiveSlug("Compañía Ejemplo", "Arquitecto Junior")).toBe("compania_ejemplo_arquitecto_junior"))
  test("stats exclude drafted rows", async () => {
    const s = computeStats(await listApplications(root))
    expect(s.total).toBe(3)
    expect(s.sent).toBe(2)
    expect(s.drafted).toBe(1)
    expect(s.rejectionRate).toBe(100)
  })
  test("pending and discarded rows are never counted as sent", async () => {
    writeFileSync(
      join(root, "job_search_tracker.csv"),
      TRACKER + `2026-12-09,PendCo,Banking,Backend,,portal,pending,,70,,,,https://x/3,\r\n2026-12-09,GoneCo,Banking,Backend,,portal,discarded,,60,,,,https://x/4,\r\n`,
      "utf-8",
    )
    const apps = await listApplications(root)
    expect(apps[3].bucket).toBe("Pending")
    expect(apps[3].final).toBe(false)
    expect(apps[4].bucket).toBe("Discarded")
    expect(apps[4].final).toBe(true)
    const s = computeStats(apps)
    expect(s.sent).toBe(2)
    expect(s.pending).toBe(1)
    expect(s.rejectionRate).toBe(100) // a discarded posting is not a rejection
  })
  test("pending can move to drafted (forward), and discarded is accepted", async () => {
    writeFileSync(join(root, "job_search_tracker.csv"), TRACKER + `2026-12-09,PendCo,Banking,Backend,,portal,pending,,70,,,,https://x/3,\r\n`, "utf-8")
    await updateStatus(root, { id: "4", expect: { company: "PendCo", role: "Backend", status: "pending" }, status: "discarded", note: "portal: pending -> discarded" })
    expect((await readTracker(root)).rows[3].status).toBe("discarded")
  })
  test("documents and posting are linked", async () => {
    const app = (await listApplications(root))[1]
    expect(app.documents[0].pdf).toBe("cv/b.pdf")
    expect(app.hasPosting).toBe(true)
  })
})

describe("files", () => {
  test("serves allowed folders only", async () => {
    expect((await readDocument(root, "cv/b.pdf")).type).toBe("application/pdf")
    await expect(readDocument(root, "secret.txt")).rejects.toBeInstanceOf(FileDenied)
    await expect(readDocument(root, "cv/../secret.txt")).rejects.toBeInstanceOf(FileDenied)
    await expect(readDocument(root, "job_search_tracker.csv")).rejects.toBeInstanceOf(FileDenied)
  })
})

describe("email classification", () => {
  const apps = [
    { id: "1", company: "Compañía Ejemplo", role: "Arquitecto Junior", status: "applied" },
    { id: "2", company: "Acme", role: "Java Software Engineer", status: "drafted" },
    { id: "3", company: "OldCo", role: "Dev", status: "no_response" },
  ]
  const msg = (subject: string, body: string, from = "Talent <jobs@lever.co>"): EmailMessage => ({ id: "m", threadId: "t", date: "2026-12-08", from, subject, body })

  test("acknowledgement moves drafted to applied", () => {
    const m = msg("Thank you for applying to Acme", "We have received your application.")
    const app = matchApp(m, apps)!
    expect(app.id).toBe("2")
    expect(propose(m, app, detectSignal(m)!).toStatus).toBe("applied")
  })
  test("spanish rejection", () => {
    const m = msg("Proceso Compañía Ejemplo", "Lamentamos informarte que decidimos continuar con otros candidatos.")
    const p = propose(m, matchApp(m, apps)!, detectSignal(m)!)
    expect(p.toStatus).toBe("rejected")
  })
  test("interview invitation", () => {
    const m = msg("Acme - next steps", "We would like to schedule a call with you.")
    expect(propose(m, matchApp(m, apps)!, detectSignal(m)!).toStatus).toBe("interview")
  })
  test("offer never becomes hired", () => {
    const m = msg("Offer from Acme", "We are pleased to offer you the position.")
    expect(propose(m, matchApp(m, apps)!, detectSignal(m)!).toStatus).toBe("offer")
  })
  test("final row produces a conflict, not a write", () => {
    const m = msg("OldCo interview", "We would like to schedule a call.")
    expect(propose(m, matchApp(m, apps)!, detectSignal(m)!).kind).toBe("conflict")
  })
  test("no company match, no proposal", () => expect(matchApp(msg("Newsletter", "Tips for your job search"), apps)).toBeNull())
})

describe("http handler", () => {
  test("lists applications and blocks cross-origin writes", async () => {
    const h = createJobAIHandler({ root, basePath: "/api/jobai" })
    const r = await h(new Request("http://127.0.0.1:4317/api/jobai/applications"))
    expect(r.status).toBe(200)
    const body = (await r.json()) as { applications: unknown[] }
    expect(body.applications.length).toBe(3)
    const w = await h(new Request("http://127.0.0.1:4317/api/jobai/applications/2/status", {
      method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ expect: { company: "Acme", role: "Java Software Engineer", status: "drafted" }, status: "applied" }),
    }))
    expect(w.status).toBe(403)
  })
  test("token is enforced on writes", async () => {
    const h = createJobAIHandler({ root, basePath: "/api/jobai", token: "s3cret" })
    const req = (tok?: string) => new Request("http://127.0.0.1:4317/api/jobai/applications/2/status", {
      method: "POST", headers: { "Content-Type": "application/json", ...(tok ? { "X-JobAI-Token": tok } : {}) },
      body: JSON.stringify({ expect: { company: "Acme", role: "Java Software Engineer", status: "drafted" }, status: "applied" }),
    })
    expect((await h(req())).status).toBe(401)
    expect((await h(req("s3cret"))).status).toBe(200)
  })
})

describe("pipeline to follow-up, and batches", () => {
  const seen = {
    seen: {
      a: { title: "Solution Architect", company: "Banco Uno", url: "https://jobs.example/1", status: "ranked", rank_score: 80, rank_verdict: "strong fit", location_verdict: "PASS", language_gate: "PASS", deadline: "2027-01-10" },
      b: { title: "Backend Engineer", company: "Pagos Dos", url: "https://jobs.example/2", status: "ranked", rank_score: 55, location_verdict: "FLAG", language_gate: "PASS" },
      c: { title: "Java Software Engineer", company: "Acme", url: "https://x/2", status: "ranked", rank_score: 70 },
      d: { title: "Old", company: "Gone", url: "https://jobs.example/4", status: "expired" },
    },
  }
  const post = (h: ReturnType<typeof createJobAIHandler>, path: string, body: unknown) =>
    h(new Request(`http://127.0.0.1:4317/api/jobai${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }))

  test("tracked postings leave the pipeline; moving appends pending rows and keeps existing bytes", async () => {
    mkdirSync(join(root, "job_scraper"))
    writeFileSync(join(root, "job_scraper", "seen_jobs.json"), JSON.stringify(seen))
    const h = createJobAIHandler({ root, basePath: "/api/jobai" })
    const list = async () => ((await (await h(new Request("http://127.0.0.1:4317/api/jobai/pipeline"))).json()) as { jobs: { key: string }[] }).jobs.map((j) => j.key)
    expect(await list()).toEqual(["a", "b"]) // c is already tracked (same URL), d expired
    const r = await post(h, "/pipeline/track", { all: true, prepare: true })
    const moved = (await r.json()) as { added: number; rows: { id: string; company: string }[]; prepared: { count: number; launched: boolean; prompt: string } }
    expect(moved.added).toBe(2)
    expect(moved.rows).toEqual([{ id: "4", company: "Banco Uno", role: "Solution Architect" }, { id: "5", company: "Pagos Dos", role: "Backend Engineer" }])
    expect(moved.prepared).toMatchObject({ count: 2, launched: false })
    expect(moved.prepared.prompt).toContain("de pending a drafted")
    expect((await post(h, "/applications/batch", { ids: Array.from({ length: 20 }, (_, i) => String(i + 1)), task: "draft" })).status).not.toBe(400)
    expect(await list()).toEqual([])
    const after = readFileSync(join(root, "job_search_tracker.csv"), "utf-8")
    expect(after.startsWith(TRACKER)).toBe(true)
    const { rows } = await readTracker(root)
    expect(rows.length).toBe(5)
    expect(rows[3]).toMatchObject({ company: "Banco Uno", status: "pending", fit_rating: "80", source: "https://jobs.example/1", deadline: "2027-01-10" })
    expect(rows[4].notes).toContain("ubicación FLAG")
    expect(((await (await post(h, "/pipeline/track", { all: true })).json()) as { added: number }).added).toBe(0)
  })

  test("batch takes only rows in the right status", async () => {
    const h = createJobAIHandler({ root, basePath: "/api/jobai" })
    const ok = await post(h, "/applications/batch", { ids: ["1", "2"], task: "apply" })
    const body = (await ok.json()) as { count: number; skipped: number; prompt: string; launched: boolean }
    expect(body).toMatchObject({ count: 1, skipped: 1, launched: false })
    expect(body.prompt).toContain("## 1. Acme: Java Software Engineer")
    expect((await post(h, "/applications/batch", { ids: ["1"], task: "draft" })).status).toBe(400) // applied: nothing to prepare
    const missing = (await (await post(h, "/applications/batch", { ids: ["2"], task: "draft" })).json()) as { count: number; prompt: string }
    expect(missing.count).toBe(1) // drafted, but its cover letter PDF is missing
  })

  test("preparing is capped by preferences apply.max_prepare, best fit first", async () => {
    mkdirSync(join(root, "job_scraper"))
    writeFileSync(join(root, "job_scraper", "seen_jobs.json"), JSON.stringify(seen))
    writeFileSync(join(root, "preferences.json"), JSON.stringify({ apply: { max_prepare: 1 } }))
    const h = createJobAIHandler({ root, basePath: "/api/jobai" })
    const r = (await (await post(h, "/pipeline/track", { all: true, prepare: true })).json()) as { added: number; prepared: { count: number; left: number; prompt: string } }
    expect(r.added).toBe(2)
    expect(r.prepared).toMatchObject({ count: 1, left: 1 })
    expect(r.prepared.prompt).toContain("Banco Uno")
    expect(r.prepared.prompt).not.toContain("Pagos Dos")
    expect((await post(h, "/applications/batch", { ids: ["2"], task: "apply", launch: true })).status).toBe(501)
  })
})

describe("preferences", () => {
  test("defaults when the file is missing, then save, conflict and history", async () => {
    const { readPreferences, writePreferences, derived } = await import("./preferences.js")
    const r = await readPreferences(root)
    expect(r.exists).toBe(false)
    expect(r.preferences.salary.min_monthly_permanent).toBe(0)
    const next = structuredClone(r.preferences)
    next.salary.contractor_net_min_monthly = 7_000_000
    expect(derived(next).contractor_gross_min_monthly).toBe(10_000_000)
    next.salary.min_monthly_permanent = 9_000_000
    const saved = await writePreferences(root, next, null)
    expect(saved.salary.min_monthly_permanent).toBe(9_000_000)
    await expect(writePreferences(root, next, null)).rejects.toThrow(/changed since/)
    await writePreferences(root, saved, saved.updated_at)
    const hist = readFileSync(join(root, "preferences.history.jsonl"), "utf-8").trim().split("\n")
    expect(hist.length).toBe(1)
  })
  test("rejects invalid values and drops unknown keys", async () => {
    const { readPreferences, writePreferences } = await import("./preferences.js")
    const p: any = structuredClone((await readPreferences(root)).preferences)
    p.salary.target_monthly = 1000
    p.work_mode.hybrid_max_office_days = 9
    await expect(writePreferences(root, p, null)).rejects.toThrow(/target_monthly|hybrid_max_office_days/)
    const ok: any = structuredClone((await readPreferences(root)).preferences)
    ok.evil = "x"
    const saved: any = await writePreferences(root, ok, null)
    expect(saved.evil).toBeUndefined()
  })
  test("http PUT validates and returns problems", async () => {
    const h = createJobAIHandler({ root, basePath: "/api/jobai" })
    const get = await (await h(new Request("http://127.0.0.1:4317/api/jobai/preferences"))).json() as any
    get.preferences.freelance.hours_min = 30
    get.preferences.freelance.hours_max = 10
    const r = await h(new Request("http://127.0.0.1:4317/api/jobai/preferences", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preferences: get.preferences, expectUpdatedAt: null }),
    }))
    expect(r.status).toBe(400)
    expect(((await r.json()) as any).problems.join(" ")).toContain("hours_min")
  })
})

describe("fx", () => {
  test("picks the TRM in force today", async () => {
    const { pickTrm } = await import("./fx.js")
    const rows = [
      { valor: "3490.52", vigenciadesde: "2026-12-08T00:00:00.000", vigenciahasta: "2026-12-09T00:00:00.000" },
      { valor: "3523.12", vigenciadesde: "2026-12-05T00:00:00.000", vigenciahasta: "2026-12-07T00:00:00.000" },
    ]
    expect(pickTrm(rows, "2026-12-07")).toEqual({ rate: 3523.12, date: "2026-12-05" })
    expect(pickTrm(rows, "2026-12-08")).toEqual({ rate: 3490.52, date: "2026-12-08" })
    expect(pickTrm([{ valor: "abc", vigenciadesde: "2026-12-08" }], "2026-12-08")).toBeNull()
  })
  test("effective rate follows the mode", async () => {
    const { DEFAULT_PREFERENCES, effectiveRate, derived } = await import("./preferences.js")
    const p = structuredClone(DEFAULT_PREFERENCES)
    expect(effectiveRate(p, { rate: 3500 })).toBe(3500)
    expect(effectiveRate(p, null)).toBe(4000)
    p.salary.fx_mode = "manual"
    expect(effectiveRate(p, { rate: 3500 })).toBe(4000)
    p.salary.min_monthly_permanent = 5_000_000
    expect(derived(p, 3500).min_monthly_permanent_usd).toBe(1429)
  })
})

describe("profile files", () => {
  test("upload, state, backup, restore and allow-list", async () => {
    const { listProfile, writeProfileFile, restoreDefault, readProfileFile } = await import("./profile.js")
    mkdirSync(join(root, "templates", "defaults"), { recursive: true })
    writeFileSync(join(root, "templates", "defaults", "CLAUDE.md"), "# Default\n")
    let files = await listProfile(root)
    expect(files.find((f) => f.path === "CLAUDE.md")!.state).toBe("missing")
    await restoreDefault(root, "CLAUDE.md")
    expect((await listProfile(root)).find((f) => f.path === "CLAUDE.md")!.state).toBe("default")
    await writeProfileFile(root, "CLAUDE.md", "# Mine\n")
    files = await listProfile(root)
    expect(files.find((f) => f.path === "CLAUDE.md")!.state).toBe("personal")
    expect((await readProfileFile(root, "CLAUDE.md")).text).toBe("# Mine\n")
    const { readdirSync } = await import("node:fs")
    expect(readdirSync(join(root, ".profile-backups")).length).toBe(1)
    await expect(writeProfileFile(root, "job_search_tracker.csv", "x")).rejects.toThrow(/not a profile file/)
    await expect(writeProfileFile(root, "../evil.md", "x")).rejects.toThrow(/not a profile file/)
  })
})

describe("database mirror (integration with @jobai/portal-db)", () => {
  test("status change in the portal lands in JOBAI_ tables with history", async () => {
    const { Database } = await import("bun:sqlite")
    const dbpkg = await import("../../db/src/index")
    const db = dbpkg.fromSqlite(new Database(":memory:"))
    await dbpkg.migrate(db)
    const h = createJobAIHandler({ root, basePath: "/api/jobai", sink: dbpkg.createSqlSink(db) })
    const full = await (await h(new Request("http://127.0.0.1:4317/api/jobai/sync", { method: "POST" }))).json() as any
    expect(full.applications.inserted).toBe(3)
    const w = await (await h(new Request("http://127.0.0.1:4317/api/jobai/applications/2/status", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expect: { company: "Acme", role: "Java Software Engineer", status: "drafted" }, status: "applied", note: "sent" }),
    }))).json() as any
    expect(w.mirrorError).toBeNull()
    const rows = await db.query<{ status: string }>(`SELECT status FROM "JOBAI_APPLICATIONS" WHERE company = 'Acme'`)
    expect(rows[0].status).toBe("applied")
    const hist = await db.query<{ origin: string }>(`SELECT origin FROM "JOBAI_STATUS_HISTORY" WHERE to_status = 'applied' AND from_status = 'drafted'`)
    expect(hist.map((x) => x.origin)).toEqual(["portal"])
  })
  test("a broken sink never blocks the file write", async () => {
    const h = createJobAIHandler({ root, basePath: "/api/jobai", sink: { applications: async () => { throw new Error("db down") } } })
    const w = await (await h(new Request("http://127.0.0.1:4317/api/jobai/applications/2/status", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expect: { company: "Acme", role: "Java Software Engineer", status: "drafted" }, status: "applied" }),
    }))).json() as any
    expect(w.mirrorError).toBe("db down")
    expect(w.application.status).toBe("applied")
  })
})

describe("duplicates", () => {
  test("same LinkedIn job with two URL shapes, and roles differing only in punctuation or accents", () => {
    expect(postingKey("https://www.linkedin.com/jobs/view/4492207109")).toBe(postingKey("https://co.linkedin.com/jobs/view/arquitecto-a-junior-producto-at-banco-de-bogot%C3%A1-4492207109?trk=x"))
    expect(postingKey("https://job-boards.greenhouse.io/twilio/jobs/8443792")).not.toBe(postingKey("https://job-boards.greenhouse.io/twilio/jobs/8443786"))
    expect(sameJob({ company: "Addi", role: "Backend Engineer IC2", source: "" }, { company: "addi", role: "Backend Engineer | IC2", source: "" })).toBe(true)
    expect(sameJob({ company: "Banco de Bogotá", role: "Arquitecto", source: "" }, { company: "Banco de Bogota", role: "arquitecto", source: "" })).toBe(true)
    expect(sameJob({ company: "Twilio", role: "SDE (L2)", source: "" }, { company: "Twilio", role: "SDE (L3)", source: "" })).toBe(false)
  })

  test("deletes the extra pending copy, keeps the advanced row and every other byte", async () => {
    const dup = `2026-12-09,Acme,,Java Software Engineer!,,portal,pending,,68,dup,,,https://x/2?ref=1,`
    const other = `2026-12-09,Otra,,Dev,,portal,pending,,50,keep,,,https://y/9,`
    writeFileSync(join(root, "job_search_tracker.csv"), TRACKER + dup + "\r\n" + other + "\r\n", "utf-8")
    const r = await removeDuplicates(root)
    expect(r.removed).toEqual([{ company: "Acme", role: "Java Software Engineer!", keptId: "2" }])
    expect(readFileSync(join(root, "job_search_tracker.csv"), "utf-8")).toBe(TRACKER + other + "\r\n")
    expect((await removeDuplicates(root)).removed).toEqual([])
  })
})

describe("stale documents", () => {
  test("deletes the CV and letter of an applied row with no news for more than N days, keeps templates and fresh rows", async () => {
    const rows = [
      `2026-10-01,Vieja,,Dev,,portal,applied,,60,Applied.,cv/main_vieja_dev.tex,cover_letters/cover_vieja_dev.tex,https://v/1,`,
      `2026-10-01,Reciente,,Dev,,portal,applied,,60,2026-12-01 portal: email,cv/main_reciente_dev.tex,,https://v/2,`,
      `2026-10-01,Plantilla,,Dev,,portal,applied,,60,,cv/main_example.tex,,https://v/3,`,
    ]
    writeFileSync(join(root, "job_search_tracker.csv"), TRACKER + rows.join("\r\n") + "\r\n", "utf-8")
    mkdirSync(join(root, "cover_letters"))
    for (const f of ["cv/main_vieja_dev.tex", "cv/main_vieja_dev.pdf", "cv/main_vieja_dev.log", "cover_letters/cover_vieja_dev.tex", "cv/main_reciente_dev.tex", "cv/main_example.tex", "cv/main_vieja_dev_2.tex"]) {
      writeFileSync(join(root, f), "x")
    }
    expect(lastActivity({ date: "2026-10-01", notes: "2026-12-01 portal: email" })).toBe("2026-12-01")
    const res = await cleanupStaleDocs(root, 30, new Date("2026-12-10T12:00:00Z"))
    expect(res.map((r) => r.company)).toEqual(["Vieja"])
    expect(res[0].files.sort()).toEqual(["cover_letters/cover_vieja_dev.tex", "cv/main_vieja_dev.log", "cv/main_vieja_dev.pdf", "cv/main_vieja_dev.tex"])
    const { existsSync } = await import("node:fs")
    expect(existsSync(join(root, "cv/main_vieja_dev_2.tex"))).toBe(true)
    expect(existsSync(join(root, "cv/main_reciente_dev.tex"))).toBe(true)
    expect(existsSync(join(root, "cv/main_example.tex"))).toBe(true)
    const { rows: after } = await readTracker(root)
    expect(after[3].notes).toContain("CV y carta borrados (70 días sin noticias)")
    expect(await cleanupStaleDocs(root, 30, new Date("2026-12-10T12:00:00Z"))).toEqual([])
  })
})
