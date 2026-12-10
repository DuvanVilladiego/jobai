// Read models for the portal: applications (tracker + documents + archived
// posting), dashboard stats (same rules as /html-report) and the scraped-job
// pipeline from job_scraper/seen_jobs.json.

import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { FINAL, normalizeStatus, readTracker, sameJob, type TrackerRow } from "./tracker.js"

export type Bucket = "Pending" | "Drafted" | "Active" | "Interview" | "Offer" | "Hired" | "Rejected/Closed" | "Discarded"

/** Buckets of rows that were never sent: left out of every statistic but the breakdown. */
const UNSENT: ReadonlySet<Bucket> = new Set(["Pending", "Drafted", "Discarded"])

export function bucketOf(status: string): Bucket {
  const s = normalizeStatus(status)
  if (s === "pending") return "Pending"
  if (s === "drafted") return "Drafted"
  if (s === "discarded") return "Discarded"
  if (s === "applied") return "Active"
  if (s === "interview") return "Interview"
  if (s === "offer") return "Offer"
  if (s === "hired") return "Hired"
  return "Rejected/Closed"
}

/** documents/README.md "Subfolder naming": lowercase, underscores, only [a-z0-9_]. */
export function archiveSlug(company: string, role: string): string {
  return `${company}_${role}`
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // existing folders transliterate accents: Bogotá -> bogota
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
}

export interface DocRef {
  kind: "cv" | "cover_letter"
  tex: string | null
  pdf: string | null // repo-relative path, served by /files
}

export interface Application extends TrackerRow {
  bucket: Bucket
  final: boolean
  archive: string | null // documents/applications/<slug>
  hasPosting: boolean
  hasOutcome: boolean
  documents: DocRef[]
  fit: number | null
}

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

async function docRef(root: string, kind: DocRef["kind"], tex: string): Promise<DocRef> {
  const t = tex.trim().replace(/\\/g, "/")
  if (!t) return { kind, tex: null, pdf: null }
  const pdf = t.replace(/\.tex$/i, ".pdf")
  return { kind, tex: (await exists(join(root, t))) ? t : null, pdf: (await exists(join(root, pdf))) ? pdf : null }
}

export async function listApplications(root: string): Promise<Application[]> {
  const { rows } = await readTracker(root)
  const archives = await listArchives(root)
  // Older archives were named from a slightly different role wording; fall back
  // to the single folder that starts with the company slug, when unambiguous.
  const findArchive = (company: string, role: string): string | null => {
    const exact = archiveSlug(company, role)
    if (archives.includes(exact)) return exact
    const prefix = archiveSlug(company, "") + "_"
    const hits = archives.filter((a) => a.startsWith(prefix))
    return hits.length === 1 ? hits[0] : null
  }
  return Promise.all(
    rows.map(async (r) => {
      const slug = findArchive(r.company, r.role)
      const dir = slug ? join(root, "documents", "applications", slug) : ""
      const hasDir = slug !== null
      const fit = Number(r.fit_rating)
      return {
        ...r,
        status: normalizeStatus(r.status),
        bucket: bucketOf(r.status),
        final: FINAL.has(normalizeStatus(r.status)),
        archive: hasDir ? `documents/applications/${slug}` : null,
        hasPosting: hasDir && (await exists(join(dir, "job_posting.md"))),
        hasOutcome: hasDir && (await exists(join(dir, "outcome.md"))),
        documents: [await docRef(root, "cv", r.cv_file), await docRef(root, "cover_letter", r.cover_letter_file)],
        fit: r.fit_rating.trim() && Number.isFinite(fit) ? fit : null,
      }
    }),
  )
}

export async function readPosting(root: string, app: Application): Promise<string | null> {
  if (!app.archive) return null
  try {
    const text = await readFile(join(root, app.archive, "job_posting.md"), "utf-8")
    // The posting_guard section holds only counts; keep the posting text itself.
    return text
  } catch {
    return null
  }
}

export interface Stats {
  total: number
  sent: number
  drafted: number
  pending: number
  byBucket: Record<Bucket, number>
  bySector: Record<string, number>
  byChannel: Record<string, number>
  funnel: { stage: string; count: number }[]
  pastScreenPct: number
  rejectionRate: number | null
}

/** Same rules as /html-report Step 2: pending, drafted and discarded rows are excluded from every statistic but the breakdown. */
export function computeStats(apps: Application[]): Stats {
  const byBucket: Record<Bucket, number> = { Pending: 0, Drafted: 0, Active: 0, Interview: 0, Offer: 0, Hired: 0, "Rejected/Closed": 0, Discarded: 0 }
  for (const a of apps) byBucket[a.bucket]++
  const sent = apps.filter((a) => !UNSENT.has(a.bucket))
  const bySector: Record<string, number> = {}
  const byChannel: Record<string, number> = {}
  for (const a of sent) {
    const s = a.sector.trim() || "Unspecified"
    bySector[s] = (bySector[s] ?? 0) + 1
    const c = ["portal", "online", "referral"].includes(a.channel.trim().toLowerCase()) ? a.channel.trim().toLowerCase() : "other"
    byChannel[c] = (byChannel[c] ?? 0) + 1
  }
  const rank = (a: Application) => {
    const s = a.status
    if (s === "hired") return 3
    if (s === "offer" || s === "offer_declined") return 2
    if (s === "interview") return 1
    return 0
  }
  const funnel = [
    { stage: "Applied", count: sent.length },
    { stage: "Interview", count: sent.filter((a) => rank(a) >= 1).length },
    { stage: "Offer", count: sent.filter((a) => rank(a) >= 2).length },
    { stage: "Hired", count: sent.filter((a) => rank(a) >= 3).length },
  ]
  const trueRej = sent.filter((a) => a.status === "rejected" || a.status === "no_response").length
  const finalCount = sent.filter((a) => a.final).length
  return {
    total: apps.length,
    sent: sent.length,
    drafted: byBucket.Drafted,
    pending: byBucket.Pending,
    byBucket,
    bySector,
    byChannel,
    funnel,
    pastScreenPct: sent.length ? Math.round((100 * funnel[1].count) / sent.length) : 0,
    rejectionRate: finalCount ? Math.round((100 * trueRej) / finalCount) : null,
  }
}

export interface PipelineJob {
  key: string
  title: string
  company: string
  url: string
  location: string | null
  firstSeen: string | null
  postedDate: string | null
  deadline: string | null
  fit: string | null
  status: string
  portal: string | null
  rankScore: number | null
  rankVerdict: string | null
  strengths: string[]
  gaps: string[]
  notes: string | null
  /** /rank veto verdicts: PASS, FAIL or FLAG (null when not ranked). */
  locationVerdict: string | null
  languageGate: string | null
  languageNote: string | null
}

/**
 * Scraped jobs not yet expired or skipped and not already in the tracker, best first.
 * Companies in `exclude` are never listed.
 */
export async function listPipeline(root: string, exclude: string[] = []): Promise<PipelineJob[]> {
  let tracked: { company: string; role: string; source: string }[] = []
  try {
    tracked = (await readTracker(root)).rows
  } catch {
    // no tracker yet: nothing to hide
  }
  let seen: Record<string, any> = {}
  try {
    seen = JSON.parse(await readFile(join(root, "job_scraper", "seen_jobs.json"), "utf-8")).seen ?? {}
  } catch {
    return []
  }
  const ex = exclude.map((e) => e.toLowerCase())
  return Object.entries(seen)
    .filter(([, v]) => v && ["new", "ranked"].includes(v.status))
    .filter(([, v]) => !ex.some((e) => String(v.company ?? "").toLowerCase().includes(e)))
    .filter(([, v]) => !tracked.some((t) => sameJob(t, { company: String(v.company ?? ""), role: String(v.title ?? ""), source: String(v.url ?? "") })))
    .map(([key, v]) => ({
      key,
      title: String(v.title ?? ""),
      company: String(v.company ?? ""),
      url: String(v.url ?? ""),
      location: v.location ?? null,
      firstSeen: v.first_seen ?? null,
      postedDate: v.posted_date ?? null,
      deadline: v.deadline ?? null,
      fit: v.fit ?? null,
      status: String(v.status),
      portal: v.portal ?? null,
      rankScore: typeof v.rank_score === "number" ? v.rank_score : null,
      rankVerdict: v.rank_verdict ?? null,
      strengths: Array.isArray(v.strengths) ? v.strengths : [],
      gaps: Array.isArray(v.gaps) ? v.gaps : [],
      notes: v.notes ?? null,
      locationVerdict: v.location_verdict ?? (/^(PASS|FAIL|FLAG)$/.test(String(v.location ?? "")) ? v.location : null),
      languageGate: v.language_gate ?? null,
      languageNote: v.language_note ?? null,
    }))
    .sort((a, b) => (b.rankScore ?? -1) - (a.rankScore ?? -1) || (b.firstSeen ?? "").localeCompare(a.firstSeen ?? ""))
}

/** List archive folders (for the documents browser). */
export async function listArchives(root: string): Promise<string[]> {
  try {
    return (await readdir(join(root, "documents", "applications"), { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  } catch {
    return []
  }
}

/**
 * Mark the scraped posting(s) matching a job as skipped in job_scraper/seen_jobs.json, with the
 * reason in notes, so a posting removed from the tracker does not come back to Vacantes nuevas.
 * Returns how many entries changed. Every other entry and field is kept.
 */
export async function skipScraped(root: string, job: { company: string; role: string; source: string }, reason: string): Promise<number> {
  const path = join(root, "job_scraper", "seen_jobs.json")
  let raw: string
  try {
    raw = await readFile(path, "utf-8")
  } catch {
    return 0
  }
  const data = JSON.parse(raw)
  const seen: Record<string, any> = data.seen ?? {}
  let n = 0
  for (const v of Object.values(seen)) {
    if (!v || !sameJob(job, { company: String(v.company ?? ""), role: String(v.title ?? ""), source: String(v.url ?? "") })) continue
    v.status = "skipped"
    v.notes = `${new Date().toISOString().slice(0, 10)} no cumple al preparar: ${reason}`.slice(0, 300)
    n++
  }
  if (!n) return 0
  const tmp = `${path}.tmp-${process.pid}`
  // Same shape the Python tools write (indent 2, raw UTF-8), keeping the line endings of the file.
  const eol = raw.includes("\r\n") ? "\r\n" : "\n"
  const body = JSON.stringify(data, null, 2).replace(/\n/g, eol) + (/\n$/.test(raw) ? eol : "")
  await writeFile(tmp, body, "utf-8")
  await rename(tmp, path)
  return n
}

/** Changes whenever the tracker, the scraped jobs or the Gmail proposals change on disk (for live pages). */
export async function changeStamp(root: string): Promise<string> {
  const files = ["job_search_tracker.csv", join("job_scraper", "seen_jobs.json"), join("gmail_sync", "pending.json")]
  const parts = await Promise.all(
    files.map(async (f) => {
      try {
        const s = await stat(join(root, f))
        return `${s.mtimeMs}:${s.size}`
      } catch {
        return "-"
      }
    }),
  )
  return parts.join("|")
}
