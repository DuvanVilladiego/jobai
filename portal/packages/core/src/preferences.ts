// Job-search preferences: salary floors, contract rules, work mode, sectors,
// exclusions, the freelance track and the daily routine. Stored as
// preferences.json at the workspace root, the single source of truth that
// /rank, /apply, the fit evaluation and the daily routine read. The portal edits
// it; each save keeps the previous version in preferences.history.jsonl.

import { appendFile, readFile, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"

export interface Preferences {
  version: 1
  updated_at: string | null
  salary: {
    currency: "COP"
    current_monthly: number
    min_monthly_permanent: number // floor on a permanent contract
    target_monthly: number | null // what to ask for when asked
    contractor_net_min_monthly: number // net, after paying social security and prestaciones
    contractor_overhead_pct: number // share of gross that goes to those costs
    fx_mode: "live" | "manual" // live: today's official TRM; manual: cop_per_usd below
    cop_per_usd: number // manual rate, and the fallback when no live rate can be fetched
    negotiable_note: string
  }
  contract: {
    permanent_required: boolean
    contractor_allowed_if_pay_clears: boolean
  }
  work_mode: {
    remote: "required" | "preferred"
    hybrid_city: string
    hybrid_max_office_days: number // per week; 0 = no hybrid
    relocation: boolean
    travel: "ok" | "flag" | "no"
  }
  roles: {
    targets: string[]
    min_seniority: "junior" | "mid" | "senior"
  }
  sectors: {
    preferred: string[]
    excluded: string[]
  }
  companies: {
    sizes: ("large" | "medium" | "small" | "startup")[]
    excluded: string[]
  }
  language: {
    english_level: "A2" | "B1" | "B2" | "C1" | "C2"
    prefer_bilingual: boolean
  }
  benefits: {
    extra_legal_preferred: boolean
  }
  freelance: {
    enabled: boolean
    hours_min: number
    hours_max: number
    min_rate_usd_hour: number
    allow_exclusivity: boolean
  }
  routine: {
    enabled: boolean
    per_day: number
    weekdays_only: boolean
  }
  /** Links Claude writes into application forms ("Aplicar con Claude"). Empty: none. */
  apply: {
    linkedin_url: string
    portfolio_url: string
    /** Most pending rows one "Preparar" queue drafts (best fit first); the rest stay pending. */
    max_prepare: number
    /** Claude sessions a Preparar queue runs in parallel (1-5). */
    workers: number
    /** Delete the tailored CV and letter of applied rows with no news for more than this many days (0: never). */
    stale_days: number
  }
  notes: string
}

// Neutral starting values. Personal values live only in preferences.json
// (git-ignored), written from the portal's Preferencias tab.
export const DEFAULT_PREFERENCES: Preferences = {
  version: 1,
  updated_at: null,
  salary: {
    currency: "COP",
    current_monthly: 0,
    min_monthly_permanent: 0,
    target_monthly: null,
    contractor_net_min_monthly: 0,
    contractor_overhead_pct: 30,
    fx_mode: "live",
    cop_per_usd: 4000,
    negotiable_note: "",
  },
  contract: { permanent_required: false, contractor_allowed_if_pay_clears: true },
  work_mode: { remote: "preferred", hybrid_city: "", hybrid_max_office_days: 1, relocation: false, travel: "flag" },
  roles: { targets: [], min_seniority: "mid" },
  sectors: { preferred: [], excluded: [] },
  companies: { sizes: ["large", "medium"], excluded: [] },
  language: { english_level: "B2", prefer_bilingual: false },
  benefits: { extra_legal_preferred: false },
  freelance: { enabled: false, hours_min: 10, hours_max: 20, min_rate_usd_hour: 0, allow_exclusivity: false },
  routine: { enabled: false, per_day: 3, weekdays_only: true },
  apply: { linkedin_url: "", portfolio_url: "", max_prepare: 20, workers: 5, stale_days: 30 },
  notes: "",
}

/** Values derived from the settings, shown in the portal and used for screening. */
/** The COP/USD rate in force: the live rate in live mode when one is available, else the manual value. */
export function effectiveRate(p: Preferences, live: { rate: number } | null): number {
  return p.salary.fx_mode === "live" && live ? live.rate : p.salary.cop_per_usd
}

export function derived(p: Preferences, rate = p.salary.cop_per_usd) {
  const grossContractor = Math.round(p.salary.contractor_net_min_monthly / (1 - p.salary.contractor_overhead_pct / 100) / 100_000) * 100_000
  const usd = (cop: number) => Math.round(cop / rate)
  return {
    contractor_gross_min_monthly: grossContractor,
    min_monthly_permanent_usd: usd(p.salary.min_monthly_permanent),
    contractor_gross_min_usd: usd(grossContractor),
    cop_per_usd: rate,
    freelance_min_rate_cop_hour: Math.round(p.freelance.min_rate_usd_hour * rate),
  }
}

export class PreferencesInvalid extends Error {
  constructor(public problems: string[]) {
    super(`invalid preferences: ${problems.join("; ")}`)
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

/** Deep-merge known keys over the defaults, so an older file gains new fields. Unknown keys are dropped. */
function merge<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : (over as T))
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const k of Object.keys(base as Record<string, unknown>)) {
    if (k in over) out[k] = merge((base as Record<string, unknown>)[k], over[k])
  }
  return out as T
}

const strList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string" && x.length <= 120) && v.length <= 50

export function validate(p: Preferences): string[] {
  const e: string[] = []
  const intIn = (v: unknown, lo: number, hi: number, name: string) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) e.push(`${name} must be a number between ${lo} and ${hi}`)
  }
  const bool = (v: unknown, name: string) => typeof v !== "boolean" && e.push(`${name} must be true or false`)
  const oneOf = (v: unknown, opts: readonly string[], name: string) => !opts.includes(v as string) && e.push(`${name} must be one of ${opts.join("|")}`)
  const s = p.salary
  if (s.currency !== "COP") e.push("salary.currency must be COP")
  intIn(s.current_monthly, 0, 1e9, "salary.current_monthly")
  intIn(s.min_monthly_permanent, 0, 1e9, "salary.min_monthly_permanent")
  if (s.target_monthly !== null) intIn(s.target_monthly, 0, 1e9, "salary.target_monthly")
  if (s.target_monthly !== null && typeof s.target_monthly === "number" && s.target_monthly < s.min_monthly_permanent) {
    e.push("salary.target_monthly cannot be below the minimum")
  }
  intIn(s.contractor_net_min_monthly, 0, 1e9, "salary.contractor_net_min_monthly")
  intIn(s.contractor_overhead_pct, 0, 60, "salary.contractor_overhead_pct")
  oneOf(s.fx_mode, ["live", "manual"], "salary.fx_mode")
  intIn(s.cop_per_usd, 1000, 10000, "salary.cop_per_usd")
  if (typeof s.negotiable_note !== "string" || s.negotiable_note.length > 500) e.push("salary.negotiable_note: text up to 500 characters")
  bool(p.contract.permanent_required, "contract.permanent_required")
  bool(p.contract.contractor_allowed_if_pay_clears, "contract.contractor_allowed_if_pay_clears")
  oneOf(p.work_mode.remote, ["required", "preferred"], "work_mode.remote")
  if (typeof p.work_mode.hybrid_city !== "string" || p.work_mode.hybrid_city.length > 80) e.push("work_mode.hybrid_city: text up to 80 characters")
  intIn(p.work_mode.hybrid_max_office_days, 0, 5, "work_mode.hybrid_max_office_days")
  bool(p.work_mode.relocation, "work_mode.relocation")
  oneOf(p.work_mode.travel, ["ok", "flag", "no"], "work_mode.travel")
  if (!strList(p.roles.targets)) e.push("roles.targets must be a list of short texts")
  oneOf(p.roles.min_seniority, ["junior", "mid", "senior"], "roles.min_seniority")
  if (!strList(p.sectors.preferred)) e.push("sectors.preferred must be a list of short texts")
  if (!strList(p.sectors.excluded)) e.push("sectors.excluded must be a list of short texts")
  if (!Array.isArray(p.companies.sizes) || !p.companies.sizes.every((x) => ["large", "medium", "small", "startup"].includes(x))) {
    e.push("companies.sizes must use large|medium|small|startup")
  }
  if (!strList(p.companies.excluded)) e.push("companies.excluded must be a list of short texts")
  oneOf(p.language.english_level, ["A2", "B1", "B2", "C1", "C2"], "language.english_level")
  bool(p.language.prefer_bilingual, "language.prefer_bilingual")
  bool(p.benefits.extra_legal_preferred, "benefits.extra_legal_preferred")
  bool(p.freelance.enabled, "freelance.enabled")
  intIn(p.freelance.hours_min, 0, 40, "freelance.hours_min")
  intIn(p.freelance.hours_max, 0, 40, "freelance.hours_max")
  if (p.freelance.hours_min > p.freelance.hours_max) e.push("freelance.hours_min cannot exceed hours_max")
  intIn(p.freelance.min_rate_usd_hour, 0, 1000, "freelance.min_rate_usd_hour")
  bool(p.freelance.allow_exclusivity, "freelance.allow_exclusivity")
  bool(p.routine.enabled, "routine.enabled")
  intIn(p.routine.per_day, 1, 10, "routine.per_day")
  bool(p.routine.weekdays_only, "routine.weekdays_only")
  const url = (v: unknown, name: string) => {
    if (typeof v !== "string" || v.length > 300) return e.push(`${name}: a link up to 300 characters`)
    if (v && !/^https?:\/\/[^\s"'<>]+$/i.test(v)) e.push(`${name} must be a link starting with https://`)
  }
  url(p.apply.linkedin_url, "apply.linkedin_url")
  url(p.apply.portfolio_url, "apply.portfolio_url")
  intIn(p.apply.max_prepare, 1, 200, "apply.max_prepare")
  intIn(p.apply.workers, 1, 5, "apply.workers")
  intIn(p.apply.stale_days, 0, 365, "apply.stale_days")
  if (typeof p.notes !== "string" || p.notes.length > 2000) e.push("notes: text up to 2000 characters")
  return e
}

const file = (root: string) => join(root, "preferences.json")
const history = (root: string) => join(root, "preferences.history.jsonl")

export async function readPreferences(root: string): Promise<{ preferences: Preferences; exists: boolean }> {
  try {
    const raw = JSON.parse(await readFile(file(root), "utf-8"))
    return { preferences: merge(DEFAULT_PREFERENCES, raw), exists: true }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { preferences: structuredClone(DEFAULT_PREFERENCES), exists: false }
    throw err
  }
}

/** Validate and save; `expectUpdatedAt` guards against overwriting a newer save (null for a first save). */
export async function writePreferences(root: string, input: unknown, expectUpdatedAt: string | null): Promise<Preferences> {
  const { preferences: current, exists } = await readPreferences(root)
  if ((exists ? current.updated_at : null) !== expectUpdatedAt) {
    throw new PreferencesConflict("preferences changed since they were loaded; reload and try again")
  }
  const next = merge(DEFAULT_PREFERENCES, input)
  next.version = 1
  const problems = validate(next)
  if (problems.length) throw new PreferencesInvalid(problems)
  next.updated_at = new Date().toISOString()
  if (exists) await appendFile(history(root), JSON.stringify(current) + "\n", "utf-8")
  const tmp = `${file(root)}.tmp`
  await writeFile(tmp, JSON.stringify(next, null, 2) + "\n", "utf-8")
  await rename(tmp, file(root))
  return next
}

export class PreferencesConflict extends Error {}
