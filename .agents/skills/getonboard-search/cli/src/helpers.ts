// Data source: Get on Board's public API (https://www.getonbrd.com/api/v0).
//   Search:        GET /api/v0/search/jobs?query=&per_page=&page=&expand=[...]
//   Company jobs:  GET /api/v0/companies/<company-slug>/jobs?expand=[...]
// The single-job endpoint (/api/v0/jobs/<id>) requires authentication, so
// `detail` reads the company slug from the public job page and then looks the
// job up through the public company-jobs endpoint.

import { htmlToText, stripInvisible } from "./sanitize.js"

export { stripInvisible }

export const API = "https://www.getonbrd.com/api/v0"
export const EXPAND = encodeURIComponent(JSON.stringify(["company", "location_tenants", "location_regions", "location_cities"]))

export interface Job {
  id: string
  title: string
  company: string | null
  location: string | null
  date: string | null
  url: string
  remoteModality: string | null
  salaryUsdMonth: { min: number | null; max: number | null } | null
  countries: string[]
  regions: string[]
  lang: string | null
}

export interface JobDetail extends Job {
  description: string | null
  category: string | null
  applicationsCount: number | null
}

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

const UA = "Mozilla/5.0 (compatible; getonboard-cli/1.0)"

async function fetchWithBackoff(url: string, accept: string): Promise<Response | null> {
  const maxRetries = 6
  let delay = 500
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, {
      headers: { "User-Agent": UA, Accept: accept },
      redirect: "follow",
      signal: AbortSignal.timeout(30000),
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
    return response
  }
  throw new Error("Request failed after max retries")
}

export async function jsonFetch(url: string): Promise<unknown> {
  const r = await fetchWithBackoff(url, "application/json")
  return r ? r.json() : null
}

export async function htmlFetch(url: string): Promise<string> {
  const r = await fetchWithBackoff(url, "text/html")
  return r ? r.text() : ""
}

type Rec = Record<string, any>

const names = (rel: Rec | undefined): string[] =>
  (((rel?.data as Rec[]) ?? []).map((d) => d?.attributes?.name).filter(Boolean) as string[])

const MODALITY_LABEL: Record<string, string> = {
  fully_remote: "Remote (anywhere)",
  remote_local: "Remote",
  hybrid: "Hybrid",
  no_remote: "On-site",
}

/** Normalise one API job record. Returns null for a malformed record. */
export function parseJob(x: Rec, withDescription = false): JobDetail | null {
  const a = x?.attributes
  if (!x?.id || !a?.title) return null
  const countries = names(a.location_tenants)
  const regions = names(a.location_regions)
  const cities = names(a.location_cities)
  const fallbackCountries = ((a.countries as string[]) ?? []).filter((c) => c && c !== "Remote")
  const where = [...(countries.length ? countries : fallbackCountries), ...regions.map((r) => `(${r})`)]
  const modality = (a.remote_modality as string) ?? null
  const label = MODALITY_LABEL[modality ?? ""] ?? (a.remote ? "Remote" : null)
  const location =
    [label, where.length ? where.join(", ") : null, cities.length ? `[${cities.join(", ")}]` : null].filter(Boolean).join(": ") || null
  const published = typeof a.published_at === "number" ? new Date(a.published_at * 1000).toISOString().slice(0, 10) : null
  const min = typeof a.min_salary === "number" ? a.min_salary : null
  const max = typeof a.max_salary === "number" ? a.max_salary : null
  const sections = withDescription
    ? [
        ["", a.description],
        [a.functions_headline, a.functions],
        [a.desirable_headline, a.desirable],
        [a.projects ? "Projects" : "", a.projects],
        [a.benefits_headline, a.benefits],
      ]
        .map(([h, body]) => {
          const t = htmlToText(body as string | null)
          return t ? (h ? `${h}\n${t}` : `${a.description_headline ?? ""}\n${t}`.trim()) : null
        })
        .filter(Boolean)
        .join("\n\n")
    : null
  return {
    id: String(x.id),
    title: String(a.title).replace(/\s*\|\s*$/, "").trim(),
    company: a.company?.data?.attributes?.name ?? null,
    location,
    date: published,
    url: String(x.links?.public_url ?? `https://www.getonbrd.com/jobs/${x.id}`),
    remoteModality: modality,
    salaryUsdMonth: min !== null || max !== null ? { min, max } : null,
    countries: countries.length ? countries : fallbackCountries,
    regions,
    lang: a.lang ?? null,
    description: sections || null,
    category: a.category_name ?? null,
    applicationsCount: typeof a.applications_count === "number" ? a.applications_count : null,
  }
}

const SOUTH_AMERICA_RE = /sudam[eé]rica|south america|latinoam[eé]rica|latam|latin america/i

/**
 * Location filter. `colombia` (default) keeps a job a candidate living in
 * Colombia can take: remote from anywhere, remote limited to a list that
 * includes Colombia or a South America / LATAM region, or a hybrid/on-site
 * job located in Colombia. `any` keeps everything; other text matches the
 * location string case-insensitively.
 */
export function locationMatches(job: Job, mode: string): boolean {
  const m = mode.toLowerCase()
  if (m === "any") return true
  if (m !== "colombia") return (job.location ?? "").toLowerCase().includes(m)
  const inColombia = job.countries.some((c) => /colombia/i.test(c))
  if (job.remoteModality === "fully_remote") return true
  if (job.remoteModality === "remote_local") return inColombia || job.regions.some((r) => SOUTH_AMERICA_RE.test(r))
  return inColombia
}

/** Accept a job id slug or a getonbrd.com job URL; return the id slug. */
export function idFromRef(ref: string): string | null {
  if (/^[a-z0-9][a-z0-9-]*$/i.test(ref)) return ref
  try {
    const u = new URL(ref)
    if (!/(^|\.)getonbrd\.com$/i.test(u.hostname) && !/(^|\.)getonboard\.com$/i.test(u.hostname)) return null
    const parts = u.pathname.split("/").filter(Boolean)
    const i = parts.indexOf("jobs")
    const last = parts[parts.length - 1]
    return i >= 0 && last && last !== "jobs" ? last : null
  } catch {
    return null
  }
}

/** Read the company slug from a public job page's hiringOrganization block. */
export function companySlugFromPage(html: string): string | null {
  const org = html.search(/itemprop="hiringOrganization"/i)
  const scope = org >= 0 ? html.slice(org, org + 4000) : html
  const m = scope.match(/href="\/companies\/([a-z0-9-]+)"/i)
  return m ? m[1] : null
}
