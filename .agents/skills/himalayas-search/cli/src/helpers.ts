// Data source: Himalayas (himalayas.app), a remote-jobs board, through its public JSON API.
//   Search:  GET https://himalayas.app/jobs/api/search?q=&country=&company=&page=   (20 per page)
// The public job pages answer 403 to automated clients and robots.txt disallows
// /apply and /jobs?q=, so this CLI only uses the documented API. `detail` finds a
// job by asking the search API for the company's jobs (company=<slug>).

import { htmlToText, stripInvisible } from "./sanitize.js"

export { stripInvisible, htmlToText }

export const API = "https://himalayas.app/jobs/api/search"
export const PER_PAGE = 20

export interface Job {
  id: string // <companySlug>/<jobSlug>
  title: string
  company: string | null
  location: string | null
  date: string | null
  url: string
  employmentType: string | null // Full Time | Part Time | Contractor | Temporary | Intern
  seniority: string[]
  countries: string[] // empty = no restriction (worldwide)
  timezones: number[]
  salary: { min: number | null; max: number | null; currency: string | null; period: string | null } | null
  salaryUsdMonth: { min: number | null; max: number | null } | null
  expires: string | null
}

export interface JobDetail extends Job {
  description: string | null
  categories: string[]
}

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

const UA = "Mozilla/5.0 (compatible; himalayas-cli/1.0; personal job search)"

export async function jsonFetch(url: string): Promise<unknown> {
  const maxRetries = 6
  let delay = 500
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(30000) })
    if (r.status === 429 || r.status >= 500) {
      if (attempt === maxRetries) throw new Error(`Request failed: ${r.status} ${r.statusText}`)
      await new Promise((res) => setTimeout(res, delay + Math.floor(Math.random() * 500)))
      delay = Math.min(delay * 2, 8000)
      continue
    }
    if (r.status === 404) return null
    if (!r.ok) throw new Error(`Request failed: ${r.status} ${r.statusText}`)
    return r.json()
  }
  throw new Error("Request failed after max retries")
}

type Rec = Record<string, any>

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null)
const isoDate = (sec: unknown): string | null => {
  const n = Number(sec)
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString().slice(0, 10) : null
}

/** Monthly USD for a USD salary; null for other currencies (no FX guessing). */
export function toUsdMonth(v: number | null, currency: string | null, period: string | null): number | null {
  if (v === null || (currency ?? "").toUpperCase() !== "USD") return null
  switch ((period ?? "").toLowerCase()) {
    case "annual":
    case "yearly":
      return Math.round(v / 12)
    case "monthly":
      return Math.round(v)
    case "weekly":
      return Math.round((v * 52) / 12)
    case "hourly":
      return Math.round(v * 160)
    default:
      return null
  }
}

const LATAM = new Set(["Argentina", "Bolivia", "Brazil", "Chile", "Colombia", "Ecuador", "Paraguay", "Peru", "Uruguay", "Venezuela", "Mexico"])

function locationLabel(countries: string[]): string {
  if (!countries.length) return "Remote (worldwide)"
  if (countries.length === 1) return `Remote (${countries[0]})`
  const latam = countries.filter((c) => LATAM.has(c)).length
  const tag = latam >= 6 && countries.length <= 50 ? "LATAM" : `${countries.length} countries`
  return `Remote (${tag}${countries.includes("Colombia") ? ", incl. Colombia" : ""})`
}

export function idFromGuid(guid: string): string | null {
  const m = /^https:\/\/himalayas\.app\/companies\/([a-z0-9-]+)\/jobs\/([a-z0-9-]+)\/?$/i.exec(guid.split("?")[0])
  return m ? `${m[1]}/${m[2]}` : null
}

/** Accepts `<company>/<job>` or a himalayas.app job URL (any locale prefix). */
export function idFromRef(ref: string): string | null {
  const s = ref.trim()
  if (/^[a-z0-9-]+\/[a-z0-9-]+$/i.test(s)) return s.toLowerCase()
  let u: URL
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (u.hostname !== "himalayas.app" && u.hostname !== "www.himalayas.app") return null
  const m = /\/companies\/([a-z0-9-]+)\/jobs\/([a-z0-9-]+)\/?$/i.exec(u.pathname)
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null
}

export function parseJob(x: Rec): JobDetail | null {
  const guid = String(x?.guid ?? "")
  const id = idFromGuid(guid)
  if (!id || !x?.title) return null
  const countries: string[] = Array.isArray(x.locationRestrictions) ? x.locationRestrictions.map(String) : []
  const currency = x.currency ? String(x.currency) : null
  const period = x.salaryPeriod ? String(x.salaryPeriod) : null
  const min = num(x.minSalary)
  const max = num(x.maxSalary)
  const hasSalary = min !== null || max !== null
  const uMin = toUsdMonth(min, currency, period)
  const uMax = toUsdMonth(max, currency, period)
  return {
    id,
    title: String(x.title).trim(),
    company: x.companyName ? String(x.companyName).trim() : null,
    location: locationLabel(countries),
    date: isoDate(x.pubDate),
    url: guid.split("?")[0],
    employmentType: x.employmentType ? String(x.employmentType) : null,
    seniority: Array.isArray(x.seniority) ? x.seniority.map(String) : [],
    countries,
    timezones: Array.isArray(x.timezoneRestrictions) ? x.timezoneRestrictions.map(Number).filter(Number.isFinite) : [],
    salary: hasSalary ? { min, max, currency, period } : null,
    salaryUsdMonth: uMin !== null || uMax !== null ? { min: uMin, max: uMax } : null,
    expires: isoDate(x.expiryDate),
    description: htmlToText(x.description ?? null),
    categories: Array.isArray(x.categories) ? x.categories.map((c: unknown) => String(c).replace(/-/g, " ")) : [],
  }
}

/** colombia (default): no country restriction or Colombia listed. any: everything. Other text: matches a listed country. */
export function locationMatches(j: Pick<Job, "countries">, mode: string): boolean {
  const m = mode.trim().toLowerCase()
  if (m === "any") return true
  if (m === "colombia") return j.countries.length === 0 || j.countries.includes("Colombia")
  return j.countries.length === 0 || j.countries.some((c) => c.toLowerCase().includes(m))
}

const TYPE_ALIASES: Record<string, string> = {
  "full-time": "full time", fulltime: "full time", "part-time": "part time", parttime: "part time",
  contract: "contractor", contractor: "contractor", temporary: "temporary", intern: "intern",
}

export function normalizeType(t: string): string | null {
  const k = t.trim().toLowerCase()
  return TYPE_ALIASES[k] ?? (["full time", "part time"].includes(k) ? k : null)
}

/** Himalayas' `country` parameter for a location mode (narrows server-side). */
export function countryParam(mode: string): string | null {
  const m = mode.trim().toLowerCase()
  if (m === "any") return null
  if (m === "colombia") return "Colombia"
  return mode.trim()
}
