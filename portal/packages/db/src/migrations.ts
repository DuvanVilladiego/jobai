// Versioned schema. `migrate(db)` creates the JOBAI_* tables and applies any
// pending version, recording each in JOBAI_MIGRATIONS. Safe to call on every
// start: applied versions are skipped. Never edit a released migration; add a
// new version instead.

import { createHash } from "node:crypto"
import { DEFAULT_PREFIX, dialectFor, type D } from "./dialect.js"
import type { SqlExecutor } from "./executor.js"

export interface Migration {
  version: number
  name: string
  up(d: D): string[]
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial schema",
    up: (d) => [
      `CREATE TABLE ${d.t("APPLICATIONS")} (
        ${d.c("app_key")} ${d.str(300)} NOT NULL PRIMARY KEY,
        ${d.c("applied_date")} ${d.str(10)},
        ${d.c("company")} ${d.str(200)} NOT NULL,
        ${d.c("sector")} ${d.str(120)},
        ${d.c("role")} ${d.str(300)} NOT NULL,
        ${d.c("role_type")} ${d.str(200)},
        ${d.c("channel")} ${d.str(40)},
        ${d.c("status")} ${d.str(30)} NOT NULL,
        ${d.c("bucket")} ${d.str(30)} NOT NULL,
        ${d.c("contact_person")} ${d.str(200)},
        ${d.c("fit")} ${d.int},
        ${d.c("notes")} ${d.text},
        ${d.c("cv_file")} ${d.str(400)},
        ${d.c("cover_letter_file")} ${d.str(400)},
        ${d.c("source")} ${d.str(1000)},
        ${d.c("deadline")} ${d.str(10)},
        ${d.c("row_hash")} ${d.str(64)} NOT NULL,
        ${d.c("created_at")} ${d.ts} NOT NULL,
        ${d.c("updated_at")} ${d.ts} NOT NULL
      )`,
      `CREATE INDEX ${d.c(`${d.t("APPLICATIONS").slice(1, -1)}_status`)} ON ${d.t("APPLICATIONS")} (${d.c("status")})`,
      `CREATE TABLE ${d.t("STATUS_HISTORY")} (
        ${d.c("id")} ${d.identity},
        ${d.c("app_key")} ${d.str(300)} NOT NULL,
        ${d.c("from_status")} ${d.str(30)},
        ${d.c("to_status")} ${d.str(30)} NOT NULL,
        ${d.c("origin")} ${d.str(20)} NOT NULL,
        ${d.c("note")} ${d.str(500)},
        ${d.c("changed_at")} ${d.ts} NOT NULL
      )`,
      `CREATE INDEX ${d.c(`${d.t("STATUS_HISTORY").slice(1, -1)}_app`)} ON ${d.t("STATUS_HISTORY")} (${d.c("app_key")})`,
      `CREATE TABLE ${d.t("JOBS")} (
        ${d.c("job_key")} ${d.str(300)} NOT NULL PRIMARY KEY,
        ${d.c("title")} ${d.str(300)} NOT NULL,
        ${d.c("company")} ${d.str(200)},
        ${d.c("url")} ${d.str(1000)},
        ${d.c("location")} ${d.str(200)},
        ${d.c("portal")} ${d.str(60)},
        ${d.c("first_seen")} ${d.str(30)},
        ${d.c("posted_date")} ${d.str(10)},
        ${d.c("deadline")} ${d.str(10)},
        ${d.c("status")} ${d.str(30)},
        ${d.c("rank_score")} ${d.int},
        ${d.c("rank_verdict")} ${d.str(40)},
        ${d.c("row_hash")} ${d.str(64)} NOT NULL,
        ${d.c("created_at")} ${d.ts} NOT NULL,
        ${d.c("updated_at")} ${d.ts} NOT NULL
      )`,
      `CREATE TABLE ${d.t("PREFERENCES")} (
        ${d.c("id")} ${d.int} NOT NULL PRIMARY KEY,
        ${d.c("data")} ${d.text} NOT NULL,
        ${d.c("updated_at")} ${d.ts} NOT NULL
      )`,
      `CREATE TABLE ${d.t("FX_RATES")} (
        ${d.c("rate_date")} ${d.str(10)} NOT NULL PRIMARY KEY,
        ${d.c("cop_per_usd")} ${d.dec} NOT NULL,
        ${d.c("source")} ${d.str(20)} NOT NULL,
        ${d.c("fetched_at")} ${d.ts} NOT NULL
      )`,
    ],
  },
]

export interface MigrateOptions {
  /** Table prefix. Default "JOBAI_". */
  prefix?: string
  /** Stop at this version (default: latest). */
  to?: number
}

export interface MigrateResult {
  applied: { version: number; name: string }[]
  current: number
}

const checksum = (m: Migration, d: D) => createHash("sha256").update(m.up(d).join(";\n")).digest("hex").slice(0, 16)

async function ensureLedger(ex: SqlExecutor, d: D): Promise<void> {
  const existsSql =
    d.dialect === "postgres" ? `SELECT 1 AS x FROM information_schema.tables WHERE table_name = ${d.p(1)} AND table_schema = current_schema()`
    : d.dialect === "mssql" ? `SELECT 1 AS x FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = ${d.p(1)}`
    : d.dialect === "mysql" ? `SELECT 1 AS x FROM information_schema.tables WHERE table_name = ${d.p(1)} AND table_schema = DATABASE()`
    : `SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ${d.p(1)}`
  const name = d.t("MIGRATIONS").slice(1, -1)
  if ((await ex.query(existsSql, [name])).length) return
  await ex.query(`CREATE TABLE ${d.t("MIGRATIONS")} (
    ${d.c("version")} ${d.int} NOT NULL PRIMARY KEY,
    ${d.c("name")} ${d.str(200)} NOT NULL,
    ${d.c("checksum")} ${d.str(16)} NOT NULL,
    ${d.c("applied_at")} ${d.ts} NOT NULL
  )`)
}

/** Create or upgrade the JOBAI_* schema. Idempotent. */
export async function migrate(ex: SqlExecutor, opts: MigrateOptions = {}): Promise<MigrateResult> {
  const d = dialectFor(ex, opts.prefix ?? DEFAULT_PREFIX)
  await ensureLedger(ex, d)
  const done = new Map(
    (await ex.query<{ version: number; checksum: string }>(`SELECT ${d.c("version")} AS version, ${d.c("checksum")} AS checksum FROM ${d.t("MIGRATIONS")}`)).map(
      (r) => [Number(r.version), String(r.checksum)],
    ),
  )
  const target = opts.to ?? Math.max(...MIGRATIONS.map((m) => m.version))
  const applied: MigrateResult["applied"] = []
  for (const m of MIGRATIONS.filter((x) => x.version <= target).sort((a, b) => a.version - b.version)) {
    const sum = checksum(m, d)
    if (done.has(m.version)) {
      if (done.get(m.version) !== sum) throw new Error(`migration ${m.version} (${m.name}) changed after it was applied; add a new migration instead`)
      continue
    }
    const run = async (tx: SqlExecutor) => {
      for (const stmt of m.up(d)) await tx.query(stmt)
      await tx.query(
        `INSERT INTO ${d.t("MIGRATIONS")} (${d.c("version")}, ${d.c("name")}, ${d.c("checksum")}, ${d.c("applied_at")}) VALUES (${d.p(1)}, ${d.p(2)}, ${d.p(3)}, ${d.p(4)})`,
        [m.version, m.name, sum, d.now()],
      )
    }
    // Postgres, SQL Server and SQLite roll back DDL; MySQL commits it implicitly.
    if (ex.transaction && d.dialect !== "mysql") await ex.transaction(run)
    else await run(ex)
    applied.push({ version: m.version, name: m.name })
  }
  const current = Math.max(0, ...[...done.keys(), ...applied.map((a) => a.version)])
  return { applied, current }
}
