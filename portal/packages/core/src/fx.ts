// Live USD -> COP rate. Primary source: the official TRM (Tasa Representativa
// del Mercado) certified by the Superintendencia Financiera, published on
// datos.gov.co. Fallback: open.er-api.com. Cached in fx_rate.json at the
// workspace root (also read by Claude's /rank and /apply) for a few hours.

import { readFile, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"

export interface FxRate {
  rate: number // COP per USD
  source: "trm" | "open.er-api" | "cache" | "manual"
  valid_for: string | null // YYYY-MM-DD the rate applies to
  fetched_at: string // ISO
  stale?: boolean // true when every live source failed and an older value is used
}

const TTL_MS = 6 * 3600_000
const TRM_URL = "https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=5"
const FALLBACK_URL = "https://open.er-api.com/v6/latest/USD"
const UA = "jobai-portal/1.0 (personal job search)"

const cacheFile = (root: string) => join(root, "fx_rate.json")
const sane = (n: number) => Number.isFinite(n) && n > 1000 && n < 20000

/** Bogotá calendar date (UTC-5, no DST). */
export function bogotaDate(now = new Date()): string {
  return new Date(now.getTime() - 5 * 3600_000).toISOString().slice(0, 10)
}

/** Pick the TRM row in force today: vigenciadesde <= today <= vigenciahasta, else the latest that started. */
export function pickTrm(rows: { valor?: string; vigenciadesde?: string; vigenciahasta?: string }[], today: string): { rate: number; date: string } | null {
  const parsed = rows
    .map((r) => ({ rate: Number(r.valor), from: String(r.vigenciadesde ?? "").slice(0, 10), to: String(r.vigenciahasta ?? "").slice(0, 10) }))
    .filter((r) => sane(r.rate) && /^\d{4}-\d{2}-\d{2}$/.test(r.from))
    .sort((a, b) => b.from.localeCompare(a.from))
  const current = parsed.find((r) => r.from <= today && (!r.to || today <= r.to)) ?? parsed.find((r) => r.from <= today)
  return current ? { rate: current.rate, date: current.from } : null
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`)
  return r.json()
}

async function readCache(root: string): Promise<FxRate | null> {
  try {
    const c = JSON.parse(await readFile(cacheFile(root), "utf-8")) as FxRate
    return sane(c.rate) ? c : null
  } catch {
    return null
  }
}

async function writeCache(root: string, fx: FxRate): Promise<void> {
  const tmp = `${cacheFile(root)}.tmp`
  await writeFile(tmp, JSON.stringify(fx, null, 2) + "\n", "utf-8")
  await rename(tmp, cacheFile(root))
}

/** Current COP per USD, from cache when fresh, else TRM, else fallback, else the last cached value (stale), else null. */
export async function liveUsdCop(root: string, opts: { force?: boolean } = {}): Promise<FxRate | null> {
  const cached = await readCache(root)
  const today = bogotaDate()
  if (!opts.force && cached && cached.valid_for === today && Date.now() - Date.parse(cached.fetched_at) < TTL_MS) {
    return { ...cached, source: cached.source }
  }
  try {
    const t = pickTrm((await getJson(TRM_URL)) as any[], today)
    if (t) {
      const fx: FxRate = { rate: t.rate, source: "trm", valid_for: t.date, fetched_at: new Date().toISOString() }
      await writeCache(root, fx)
      return fx
    }
  } catch {
    // fall through to the fallback source
  }
  try {
    const d = (await getJson(FALLBACK_URL)) as { result?: string; rates?: Record<string, number> }
    const rate = Number(d?.rates?.COP)
    if (d?.result === "success" && sane(rate)) {
      const fx: FxRate = { rate, source: "open.er-api", valid_for: today, fetched_at: new Date().toISOString() }
      await writeCache(root, fx)
      return fx
    }
  } catch {
    // fall through to the cache
  }
  return cached ? { ...cached, stale: true } : null
}
