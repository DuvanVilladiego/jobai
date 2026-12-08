// Data source: the public job-board APIs of three applicant tracking systems.
// Employers publish these boards so that third parties can list their openings:
//   Greenhouse  https://boards-api.greenhouse.io/v1/boards/<slug>/jobs
//   Lever       https://api.lever.co/v0/postings/<slug>?mode=json
//   Ashby       https://api.ashbyhq.com/posting-api/job-board/<slug>
// No authentication. Which companies are searched comes from ../../watchlist.json
// (personal, git-ignored) or, when it does not exist, ../../watchlist.example.json.

import { existsSync, readFileSync } from "fs"
import { join } from "path"
import { htmlToText, decodeHtmlEntities, stripInvisible } from "./sanitize.js"

export { stripInvisible }

export type Ats = "greenhouse" | "lever" | "ashby"

export interface WatchEntry {
  name: string
  ats: Ats
  slug: string
  sector: string
}

export interface Job {
  id: string
  title: string
  company: string
  location: string | null
  date: string | null
  url: string
  ats: Ats
  sector: string
  department: string | null
}

export interface JobDetail extends Job {
  description: string | null
  employmentType: string | null
  deadline: string | null
  isActive: boolean
}

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

const UA = "Mozilla/5.0 (compatible; ats-boards-cli/1.0)"

/** Fetch JSON with exponential backoff on 429/5xx. Returns null on a 404. */
export async function jsonFetch(url: string): Promise<unknown> {
  const maxRetries = 6
  let delay = 500
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    })
    if (response.status === 429 || response.status >= 500) {
      if (attempt === maxRetries) throw new Error(`Request failed: ${response.status} ${response.statusText}`)
      const jitter = Math.floor(Math.random() * 500)
      await new Promise((r) => setTimeout(r, delay + jitter))
      delay = Math.min(delay * 2, 8000)
      continue
    }
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`Request failed: ${response.status} ${response.statusText}`)
    return response.json()
  }
  throw new Error("Request failed after max retries")
}

export function loadWatchlist(): WatchEntry[] {
  // Personal list (git-ignored) first; the tracked example otherwise.
  const own = join(import.meta.dir, "..", "..", "watchlist.json")
  const path = existsSync(own) ? own : join(import.meta.dir, "..", "..", "watchlist.example.json")
  const raw = JSON.parse(readFileSync(path, "utf-8")) as { companies: WatchEntry[] }
  return raw.companies.filter((c) => c.ats === "greenhouse" || c.ats === "lever" || c.ats === "ashby")
}

export function boardUrl(e: { ats: Ats; slug: string }): string {
  const s = encodeURIComponent(e.slug)
  if (e.ats === "greenhouse") return `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`
  if (e.ats === "lever") return `https://api.lever.co/v0/postings/${s}?mode=json`
  return `https://api.ashbyhq.com/posting-api/job-board/${s}`
}

function isoDay(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null
  const d = typeof v === "number" ? new Date(v) : new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

type Rec = Record<string, any>

/** Normalise one board's raw payload into Job records. Malformed entries are skipped, never fatal. */
export function parseBoard(e: WatchEntry, payload: unknown): Job[] {
  const out: Job[] = []
  const push = (j: Omit<Job, "ats" | "sector" | "company">) =>
    out.push({ ...j, ats: e.ats, sector: e.sector, company: e.name })
  try {
    if (e.ats === "greenhouse") {
      for (const j of ((payload as Rec)?.jobs ?? []) as Rec[]) {
        if (!j?.id || !j?.title) continue
        push({
          id: `greenhouse:${e.slug}:${j.id}`,
          title: String(j.title),
          location: j.location?.name ?? null,
          date: isoDay(j.first_published ?? j.updated_at),
          url: String(j.absolute_url ?? `https://job-boards.greenhouse.io/${e.slug}/jobs/${j.id}`),
          department: null,
        })
      }
    } else if (e.ats === "lever") {
      for (const j of (Array.isArray(payload) ? payload : []) as Rec[]) {
        if (!j?.id || !j?.text) continue
        const c = j.categories ?? {}
        const locs = [c.location, ...((c.allLocations as string[]) ?? [])].filter(Boolean)
        const loc = [...new Set(locs)].join("; ") + (j.workplaceType ? ` (${j.workplaceType})` : "")
        push({
          id: `lever:${e.slug}:${j.id}`,
          title: String(j.text),
          location: loc || null,
          date: isoDay(j.createdAt),
          url: String(j.hostedUrl ?? `https://jobs.lever.co/${e.slug}/${j.id}`),
          department: c.department ?? c.team ?? null,
        })
      }
    } else {
      for (const j of ((payload as Rec)?.jobs ?? []) as Rec[]) {
        if (!j?.id || !j?.title || j.isListed === false) continue
        const sec = ((j.secondaryLocations as Rec[]) ?? []).map((s) => s.location).filter(Boolean)
        const loc = [j.location, ...sec].filter(Boolean).join("; ") + (j.isRemote ? " (remote)" : "")
        push({
          id: `ashby:${e.slug}:${j.id}`,
          title: String(j.title),
          location: loc || null,
          date: isoDay(j.publishedAt),
          url: String(j.jobUrl ?? `https://jobs.ashbyhq.com/${e.slug}/${j.id}`),
          department: j.department ?? j.team ?? null,
        })
      }
    }
  } catch {
    // A board whose shape changed yields what parsed so far.
  }
  return out
}

/** Regions that include a candidate based in Colombia. */
const LATAM_RE = /colombia|bogot[aá]|medell[ií]n|latam|latin america|latinoam[eé]rica|south america|americas|worldwide|anywhere|global/i
/** A location segment that is only "remote" (no country attached). */
const BARE_REMOTE_RE = /^\s*(?:\(?\s*(?:fully\s+)?remote\s*\)?|home\s*based|distributed)\s*\)?\s*$/i

/**
 * Location filter. `latam` (default) keeps postings open to someone in
 * Colombia: an explicit Colombia/LATAM/Americas/worldwide region, or a
 * location that is only "Remote" with no country. `any` keeps everything.
 * Any other value is matched as case-insensitive text.
 */
export function locationMatches(location: string | null, mode: string): boolean {
  if (mode.toLowerCase() === "any") return true
  if (mode.toLowerCase() !== "latam") return (location ?? "").toLowerCase().includes(mode.toLowerCase())
  if (!location) return false
  if (LATAM_RE.test(location)) return true
  const segments = location.replace(/\((?:remote|hybrid|on-?site)\)/gi, "").split(/[;|]/)
  return segments.some((s) => BARE_REMOTE_RE.test(s))
}

/**
 * Keyword filter. Alternatives are separated by "|" (OR); inside one
 * alternative every word must appear in the title or department (AND).
 */
export function queryMatches(job: Job, query: string | undefined): boolean {
  if (!query) return true
  const hay = `${job.title} ${job.department ?? ""}`.toLowerCase()
  return query
    .split("|")
    .map((alt) => alt.trim().toLowerCase().split(/\s+/).filter(Boolean))
    .filter((words) => words.length)
    .some((words) => words.every((w) => hay.includes(w)))
}

/** Parse a detail reference: "<ats>:<slug>:<jobId>" or a public posting URL. */
export function parseRef(ref: string): { ats: Ats; slug: string; jobId: string } | null {
  const m = ref.match(/^(greenhouse|lever|ashby):([^:\s]+):(\S+)$/)
  if (m) return { ats: m[1] as Ats, slug: m[2], jobId: m[3] }
  let u: URL
  try {
    u = new URL(ref)
  } catch {
    return null
  }
  const parts = u.pathname.split("/").filter(Boolean)
  const host = u.hostname.toLowerCase()
  if (host === "greenhouse.io" || host.endsWith(".greenhouse.io")) {
    const ji = parts.indexOf("jobs")
    const gh = u.searchParams.get("gh_jid")
    if (ji > 0 && parts[ji + 1]) return { ats: "greenhouse", slug: parts[ji - 1], jobId: parts[ji + 1] }
    if (gh && parts[0]) return { ats: "greenhouse", slug: parts[0], jobId: gh }
  }
  if ((host === "jobs.lever.co" || host === "api.lever.co") && parts.length >= 2) {
    return { ats: "lever", slug: parts[parts.length - 2], jobId: parts[parts.length - 1] }
  }
  if (host === "jobs.ashbyhq.com" && parts.length >= 2) {
    return { ats: "ashby", slug: parts[0], jobId: parts[1] }
  }
  return null
}

/** Fetch one posting's full detail. Returns null when the posting no longer exists. */
export async function fetchDetail(ref: { ats: Ats; slug: string; jobId: string }, watch: WatchEntry[]): Promise<JobDetail | null> {
  const known = watch.find((w) => w.ats === ref.ats && w.slug === ref.slug)
  const entry: WatchEntry = known ?? { name: ref.slug, ats: ref.ats, slug: ref.slug, sector: "unlisted" }
  const s = encodeURIComponent(ref.slug)
  const id = encodeURIComponent(ref.jobId)

  if (ref.ats === "greenhouse") {
    const j = (await jsonFetch(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs/${id}`)) as Rec | null
    if (!j?.id) return null
    const base = parseBoard(entry, { jobs: [j] })[0]
    if (!base) return null
    return {
      ...base,
      company: j.company_name ?? base.company,
      department: ((j.departments as Rec[]) ?? []).map((d) => d.name).join(", ") || null,
      description: htmlToText(decodeHtmlEntities(String(j.content ?? ""))),
      employmentType: null,
      deadline: isoDay(j.application_deadline),
      isActive: true,
    }
  }
  if (ref.ats === "lever") {
    const j = (await jsonFetch(`https://api.lever.co/v0/postings/${s}/${id}`)) as Rec | null
    if (!j?.id) return null
    const base = parseBoard(entry, [j])[0]
    if (!base) return null
    const lists = ((j.lists as Rec[]) ?? [])
      .map((l) => `${l.text ?? ""}\n${htmlToText(String(l.content ?? "")) ?? ""}`)
      .join("\n\n")
    const description = [htmlToText(j.description), lists, htmlToText(j.additional)].filter(Boolean).join("\n\n")
    return {
      ...base,
      description: description || null,
      employmentType: j.categories?.commitment ?? null,
      deadline: null,
      isActive: true,
    }
  }
  const board = (await jsonFetch(`https://api.ashbyhq.com/posting-api/job-board/${s}`)) as Rec | null
  const j = ((board?.jobs as Rec[]) ?? []).find((x) => x.id === ref.jobId)
  if (!j) return null
  const base = parseBoard(entry, { jobs: [j] })[0]
  if (!base) return null
  return {
    ...base,
    description: htmlToText(j.descriptionHtml) ?? (j.descriptionPlain ? String(j.descriptionPlain) : null),
    employmentType: j.employmentType ?? null,
    deadline: null,
    isActive: true,
  }
}
