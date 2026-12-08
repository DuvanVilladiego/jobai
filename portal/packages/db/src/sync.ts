// Mirror the workspace into the JOBAI_* tables (an alternative to /notion-sync).
// The files stay the source of truth (Claude writes them); the database is a
// read model for dashboards, reports and other apps. Each sync reads only the
// key and hash of existing rows, then writes just the rows that changed, in one
// transaction, and appends a STATUS_HISTORY row for every status change.
// Input types are plain and structural: any object with these fields works,
// so this package does not depend on @jobai/portal-core.

import { createHash } from "node:crypto"
import { DEFAULT_PREFIX, dialectFor, placeholders, type D } from "./dialect.js"
import type { SqlExecutor } from "./executor.js"

export interface ApplicationInput {
  date: string
  company: string
  sector?: string
  role: string
  role_type?: string
  channel?: string
  status: string
  bucket: string
  contact_person?: string
  fit?: number | null
  notes?: string
  cv_file?: string
  cover_letter_file?: string
  source?: string
  deadline?: string
}

export interface JobInput {
  key: string
  title: string
  company?: string | null
  url?: string | null
  location?: string | null
  portal?: string | null
  firstSeen?: string | null
  postedDate?: string | null
  deadline?: string | null
  status?: string | null
  rankScore?: number | null
  rankVerdict?: string | null
}

export interface SyncCounts {
  inserted: number
  updated: number
  unchanged: number
  statusChanges: number
}

export interface SyncOptions {
  prefix?: string
  /** Who caused the change, stored in STATUS_HISTORY.origin: "sync" (default), "portal", "gmail", ... */
  origin?: string
  note?: string
}

const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex")
const s = (v: unknown, max: number): string | null => {
  if (v === null || v === undefined) return null
  const t = String(v)
  return t === "" ? null : t.slice(0, max)
}
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null)

const norm = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

/** Stable application key: company + role, normalised. Repeats get #2, #3 in tracker order. */
export function applicationKeys(apps: Pick<ApplicationInput, "company" | "role">[]): string[] {
  const seen = new Map<string, number>()
  return apps.map((a) => {
    const base = `${norm(a.company)}|${norm(a.role)}`.slice(0, 290)
    const k = (seen.get(base) ?? 0) + 1
    seen.set(base, k)
    return k === 1 ? base : `${base}#${k}`
  })
}

const run = <R>(ex: SqlExecutor, fn: (tx: SqlExecutor) => Promise<R>) => (ex.transaction ? ex.transaction(fn) : fn(ex))

export async function syncApplications(ex: SqlExecutor, apps: ApplicationInput[], opts: SyncOptions = {}): Promise<SyncCounts> {
  const d = dialectFor(ex, opts.prefix ?? DEFAULT_PREFIX)
  const keys = applicationKeys(apps)
  const rows = apps.map((a, i) => {
    const r = {
      app_key: keys[i],
      applied_date: s(a.date, 10),
      company: s(a.company, 200) ?? "",
      sector: s(a.sector, 120),
      role: s(a.role, 300) ?? "",
      role_type: s(a.role_type, 200),
      channel: s(a.channel, 40),
      status: s(a.status, 30) ?? "",
      bucket: s(a.bucket, 30) ?? "",
      contact_person: s(a.contact_person, 200),
      fit: n(a.fit),
      notes: a.notes ? String(a.notes) : null,
      cv_file: s(a.cv_file, 400),
      cover_letter_file: s(a.cover_letter_file, 400),
      source: s(a.source, 1000),
      deadline: s(a.deadline, 10),
    }
    return { ...r, row_hash: sha(r) }
  })
  const cols = Object.keys(rows[0] ?? { app_key: 0 }).filter((c) => c !== "app_key")
  return run(ex, async (tx) => {
    const existing = new Map(
      (await tx.query<{ k: string; h: string; st: string }>(
        `SELECT ${d.c("app_key")} AS k, ${d.c("row_hash")} AS h, ${d.c("status")} AS st FROM ${d.t("APPLICATIONS")}`,
      )).map((r) => [String(r.k), { h: String(r.h), st: String(r.st) }]),
    )
    const counts: SyncCounts = { inserted: 0, updated: 0, unchanged: 0, statusChanges: 0 }
    for (const r of rows) {
      const cur = existing.get(r.app_key)
      const now = d.now()
      if (!cur) {
        const all = ["app_key", ...cols, "created_at", "updated_at"]
        await tx.query(
          `INSERT INTO ${d.t("APPLICATIONS")} (${all.map(d.c).join(", ")}) VALUES (${placeholders(d, all.length)})`,
          [r.app_key, ...cols.map((c) => (r as any)[c]), now, now],
        )
        await history(tx, d, r.app_key, null, r.status, opts)
        counts.inserted++
        counts.statusChanges++
      } else if (cur.h !== r.row_hash) {
        const set = [...cols, "updated_at"]
        await tx.query(
          `UPDATE ${d.t("APPLICATIONS")} SET ${set.map((c, i) => `${d.c(c)} = ${d.p(i + 1)}`).join(", ")} WHERE ${d.c("app_key")} = ${d.p(set.length + 1)}`,
          [...cols.map((c) => (r as any)[c]), now, r.app_key],
        )
        if (cur.st !== r.status) {
          await history(tx, d, r.app_key, cur.st, r.status, opts)
          counts.statusChanges++
        }
        counts.updated++
      } else counts.unchanged++
    }
    return counts
  })
}

async function history(tx: SqlExecutor, d: D, key: string, from: string | null, to: string, opts: SyncOptions) {
  await tx.query(
    `INSERT INTO ${d.t("STATUS_HISTORY")} (${["app_key", "from_status", "to_status", "origin", "note", "changed_at"].map(d.c).join(", ")}) VALUES (${placeholders(d, 6)})`,
    [key, from, to, (opts.origin ?? "sync").slice(0, 20), opts.note ? opts.note.slice(0, 500) : null, d.now()],
  )
}

export async function syncJobs(ex: SqlExecutor, jobs: JobInput[], opts: SyncOptions = {}): Promise<SyncCounts> {
  const d = dialectFor(ex, opts.prefix ?? DEFAULT_PREFIX)
  const rows = jobs.map((j) => {
    const r = {
      job_key: s(j.key, 300) ?? "",
      title: s(j.title, 300) ?? "",
      company: s(j.company, 200),
      url: s(j.url, 1000),
      location: s(j.location, 200),
      portal: s(j.portal, 60),
      first_seen: s(j.firstSeen, 30),
      posted_date: s(j.postedDate, 10),
      deadline: s(j.deadline, 10),
      status: s(j.status, 30),
      rank_score: n(j.rankScore),
      rank_verdict: s(j.rankVerdict, 40),
    }
    return { ...r, row_hash: sha(r) }
  })
  const cols = Object.keys(rows[0] ?? { job_key: 0 }).filter((c) => c !== "job_key")
  return run(ex, async (tx) => {
    const existing = new Map(
      (await tx.query<{ k: string; h: string }>(`SELECT ${d.c("job_key")} AS k, ${d.c("row_hash")} AS h FROM ${d.t("JOBS")}`)).map((r) => [String(r.k), String(r.h)]),
    )
    const counts: SyncCounts = { inserted: 0, updated: 0, unchanged: 0, statusChanges: 0 }
    for (const r of rows) {
      if (!r.job_key) continue
      const h = existing.get(r.job_key)
      const now = d.now()
      if (h === undefined) {
        const all = ["job_key", ...cols, "created_at", "updated_at"]
        await tx.query(`INSERT INTO ${d.t("JOBS")} (${all.map(d.c).join(", ")}) VALUES (${placeholders(d, all.length)})`, [
          r.job_key, ...cols.map((c) => (r as any)[c]), now, now,
        ])
        counts.inserted++
      } else if (h !== r.row_hash) {
        const set = [...cols, "updated_at"]
        await tx.query(
          `UPDATE ${d.t("JOBS")} SET ${set.map((c, i) => `${d.c(c)} = ${d.p(i + 1)}`).join(", ")} WHERE ${d.c("job_key")} = ${d.p(set.length + 1)}`,
          [...cols.map((c) => (r as any)[c]), now, r.job_key],
        )
        counts.updated++
      } else counts.unchanged++
    }
    return counts
  })
}

/** Store the preferences document (one row, id 1) as JSON. */
export async function savePreferences(ex: SqlExecutor, prefs: unknown, opts: { prefix?: string } = {}): Promise<void> {
  const d = dialectFor(ex, opts.prefix ?? DEFAULT_PREFIX)
  const data = JSON.stringify(prefs)
  await run(ex, async (tx) => {
    const cur = await tx.query<{ data: string }>(`SELECT ${d.c("data")} AS data FROM ${d.t("PREFERENCES")} WHERE ${d.c("id")} = 1`)
    if (!cur.length) {
      await tx.query(`INSERT INTO ${d.t("PREFERENCES")} (${["id", "data", "updated_at"].map(d.c).join(", ")}) VALUES (1, ${d.p(1)}, ${d.p(2)})`, [data, d.now()])
    } else if (String(cur[0].data) !== data) {
      await tx.query(`UPDATE ${d.t("PREFERENCES")} SET ${d.c("data")} = ${d.p(1)}, ${d.c("updated_at")} = ${d.p(2)} WHERE ${d.c("id")} = 1`, [data, d.now()])
    }
  })
}

export async function loadPreferences<T = unknown>(ex: SqlExecutor, opts: { prefix?: string } = {}): Promise<T | null> {
  const d = dialectFor(ex, opts.prefix ?? DEFAULT_PREFIX)
  const r = await ex.query<{ data: string }>(`SELECT ${d.c("data")} AS data FROM ${d.t("PREFERENCES")} WHERE ${d.c("id")} = 1`)
  return r.length ? (JSON.parse(String(r[0].data)) as T) : null
}

/** Keep one rate per day (the last one fetched that day). */
export async function saveFxRate(
  ex: SqlExecutor,
  fx: { rate: number; source: string; valid_for: string | null },
  opts: { prefix?: string } = {},
): Promise<void> {
  if (!fx.valid_for) return
  const d = dialectFor(ex, opts.prefix ?? DEFAULT_PREFIX)
  await run(ex, async (tx) => {
    const cur = await tx.query(`SELECT 1 AS x FROM ${d.t("FX_RATES")} WHERE ${d.c("rate_date")} = ${d.p(1)}`, [fx.valid_for])
    if (cur.length) {
      await tx.query(
        `UPDATE ${d.t("FX_RATES")} SET ${d.c("cop_per_usd")} = ${d.p(1)}, ${d.c("source")} = ${d.p(2)}, ${d.c("fetched_at")} = ${d.p(3)} WHERE ${d.c("rate_date")} = ${d.p(4)}`,
        [fx.rate, fx.source.slice(0, 20), d.now(), fx.valid_for],
      )
    } else {
      await tx.query(
        `INSERT INTO ${d.t("FX_RATES")} (${["rate_date", "cop_per_usd", "source", "fetched_at"].map(d.c).join(", ")}) VALUES (${placeholders(d, 4)})`,
        [fx.valid_for, fx.rate, fx.source.slice(0, 20), d.now()],
      )
    }
  })
}

/**
 * A sink for @jobai/portal-core's handler (`createJobAIHandler({ sink })`):
 * every portal write is mirrored to the database right after it lands on disk.
 */
export function createSqlSink(ex: SqlExecutor, opts: { prefix?: string } = {}) {
  return {
    applications: (apps: ApplicationInput[], meta?: { origin?: string; note?: string }) => syncApplications(ex, apps, { ...opts, ...meta }),
    jobs: (jobs: JobInput[]) => syncJobs(ex, jobs, opts),
    preferences: (p: unknown) => savePreferences(ex, p, opts),
    fxRate: (fx: { rate: number; source: string; valid_for: string | null }) => saveFxRate(ex, fx, opts),
  }
}
