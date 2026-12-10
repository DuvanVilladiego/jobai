// Reads and updates job_search_tracker.csv under the repo's tracker rules:
// canonical status vocabulary, never restructure or reorder the file, touch
// only the target row, and record every change as a dated note.

import { readFile, writeFile, rename } from "node:fs/promises"
import { join } from "node:path"
import { csvLine, parseCsv } from "./csv.js"

export const FIELDS = [
  "date", "company", "sector", "role", "role_type", "channel", "status", "contact_person",
  "fit_rating", "notes", "cv_file", "cover_letter_file", "source", "deadline",
] as const
export type Field = (typeof FIELDS)[number]

// pending: a shortlisted posting waiting for the user's decision (no documents yet).
// discarded: the user decided not to apply; final, and never counted as sent.
export const STATUSES = [
  "pending", "drafted", "applied", "interview", "offer", "hired", "rejected", "no_response", "offer_declined", "withdrawn", "discarded",
] as const
export type Status = (typeof STATUSES)[number]
export const FINAL: ReadonlySet<string> = new Set(["hired", "rejected", "no_response", "offer_declined", "withdrawn", "discarded"])

/** Canonical status for a stored value; legacy space spellings are read as their underscore forms. */
export function normalizeStatus(s: string): string {
  const v = s.trim().toLowerCase()
  if (v === "no response") return "no_response"
  if (v === "offer declined") return "offer_declined"
  return v
}

/** Progress order used for "never move backwards" checks on open rows. */
export const PROGRESS: Record<string, number> = { pending: -1, drafted: 0, applied: 1, interview: 2, offer: 3 }

export interface TrackerRow extends Record<Field, string> {
  id: string // 1-based data-row index in the file (header excluded)
}

export function trackerPath(root: string): string {
  return join(root, "job_search_tracker.csv")
}

export async function readTracker(root: string): Promise<{ header: string[]; rows: TrackerRow[] }> {
  const text = await readFile(trackerPath(root), "utf-8")
  const recs = parseCsv(text)
  if (!recs.length) return { header: [...FIELDS], rows: [] }
  const header = recs[0].fields.map((h) => h.trim())
  const rows = recs.slice(1).map((r, idx) => {
    const row = { id: String(idx + 1) } as TrackerRow
    for (const f of FIELDS) {
      const at = header.indexOf(f)
      row[f] = at >= 0 ? (r.fields[at] ?? "") : ""
    }
    return row
  })
  return { header, rows }
}

export interface StatusChange {
  id: string
  expect: { company: string; role: string; status: string } // guards against editing a row that moved
  status: Status
  note: string // appended to notes, prefixed with today's date
  setDate?: string // YYYY-MM-DD written to the date column (drafted -> applied)
}

export class TrackerConflict extends Error {}

const today = () => new Date().toISOString().slice(0, 10)

/** Apply one status change, rewriting only that record's text. Returns the updated row. */
export async function updateStatus(root: string, ch: StatusChange): Promise<TrackerRow> {
  if (!(STATUSES as readonly string[]).includes(ch.status)) throw new TrackerConflict(`unknown status "${ch.status}"`)
  const path = trackerPath(root)
  const text = await readFile(path, "utf-8")
  const recs = parseCsv(text)
  const header = recs[0]?.fields.map((h) => h.trim()) ?? []
  const idx = Number(ch.id)
  const rec = Number.isInteger(idx) && idx >= 1 ? recs[idx] : undefined
  if (!rec) throw new TrackerConflict(`no tracker row ${ch.id}`)
  const col = (f: Field) => header.indexOf(f)
  for (const f of ["company", "role", "status", "notes", "date"] as Field[]) {
    if (col(f) < 0) throw new TrackerConflict(`tracker header has no "${f}" column`)
  }
  const fields = [...rec.fields]
  while (fields.length < header.length) fields.push("")
  const cur = { company: fields[col("company")], role: fields[col("role")], status: normalizeStatus(fields[col("status")]) }
  if (
    cur.company.trim().toLowerCase() !== ch.expect.company.trim().toLowerCase() ||
    cur.role.trim().toLowerCase() !== ch.expect.role.trim().toLowerCase() ||
    cur.status !== normalizeStatus(ch.expect.status)
  ) {
    throw new TrackerConflict("the tracker row changed since it was loaded; reload and try again")
  }
  fields[col("status")] = ch.status
  const notes = fields[col("notes")].trim()
  const line = `${today()} ${ch.note}`.trim()
  fields[col("notes")] = notes ? `${notes} ${line}` : line
  if (ch.setDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ch.setDate)) throw new TrackerConflict("setDate must be YYYY-MM-DD")
    fields[col("date")] = ch.setDate
  }

  const updated = text.slice(0, rec.start) + csvLine(fields) + text.slice(rec.end)
  const tmp = `${path}.tmp-${process.pid}`
  await writeFile(tmp, updated, "utf-8")
  await rename(tmp, path)

  const row = { id: ch.id } as TrackerRow
  for (const f of FIELDS) row[f] = col(f) >= 0 ? (fields[col(f)] ?? "") : ""
  return row
}

/**
 * Identity of a posting URL: site plus the posting's numeric id when the URL carries one
 * (LinkedIn /jobs/view/<id> and /jobs/view/<slug>-<id> are the same job), else the bare URL.
 */
export function postingKey(source: string): string {
  const raw = source.trim().toLowerCase()
  if (!/^https?:\/\//.test(raw)) return ""
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return ""
  }
  const site = u.hostname.split(".").slice(-2).join(".") // www.linkedin.com = co.linkedin.com
  const path = decodeURIComponent(u.pathname).replace(/\/+$/, "")
  const id = path.match(/(?:^|[\/\-_])(\d{6,})$/)
  return id ? `${site}#${id[1]}` : `${site}${path}`
}

const words = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

/** Same posting: same posting URL (see postingKey), or same company and role ignoring accents and punctuation. */
export function sameJob(a: { company: string; role: string; source: string }, b: { company: string; role: string; source: string }): boolean {
  const ka = postingKey(a.source)
  if (ka && ka === postingKey(b.source)) return true
  return words(a.company) === words(b.company) && words(a.role) === words(b.role)
}

/**
 * Delete duplicate rows: for each posting tracked more than once, keep the row that went
 * furthest (any status over pending, then the oldest) and delete the extra rows that are
 * still pending (they have no documents). Duplicates that both moved past pending are left
 * alone and reported, since deleting one could lose history.
 */
export async function removeDuplicates(root: string): Promise<{
  removed: { company: string; role: string; keptId: string }[]
  conflicts: { company: string; role: string; ids: string[] }[]
}> {
  const path = trackerPath(root)
  const text = await readFile(path, "utf-8")
  const recs = parseCsv(text)
  if (recs.length < 2) return { removed: [], conflicts: [] }
  const header = recs[0].fields.map((h) => h.trim())
  const at = (i: number, f: Field) => (header.indexOf(f) >= 0 ? recs[i].fields[header.indexOf(f)] ?? "" : "")
  const job = (i: number) => ({ company: at(i, "company"), role: at(i, "role"), source: at(i, "source") })
  const groups: number[][] = []
  for (let i = 1; i < recs.length; i++) {
    const g = groups.find((g) => sameJob(job(g[0]), job(i)))
    if (g) g.push(i)
    else groups.push([i])
  }
  const removed: { company: string; role: string; keptId: string }[] = []
  const conflicts: { company: string; role: string; ids: string[] }[] = []
  const drop: number[] = []
  for (const g of groups.filter((g) => g.length > 1)) {
    const pending = (i: number) => normalizeStatus(at(i, "status")) === "pending"
    const keep = g.find((i) => !pending(i)) ?? g[0]
    const extra = g.filter((i) => i !== keep)
    for (const i of extra) {
      if (pending(i)) {
        drop.push(i)
        removed.push({ company: at(i, "company"), role: at(i, "role"), keptId: String(keep) })
      }
    }
    const advanced = g.filter((i) => !pending(i))
    if (advanced.length > 1) conflicts.push({ company: at(advanced[0], "company"), role: at(advanced[0], "role"), ids: advanced.map(String) })
  }
  if (!drop.length) return { removed, conflicts }
  // Cut each dropped record with its line break; every other byte stays as it was.
  let out = text
  for (const i of drop.sort((a, b) => b - a)) {
    const next = i + 1 < recs.length ? recs[i + 1].start : text.length
    out = out.slice(0, recs[i].start) + out.slice(next)
  }
  // Ids after a deleted row shift down; report the kept row's id as it is now.
  for (const r of removed) r.keptId = String(Number(r.keptId) - drop.filter((d) => d < Number(r.keptId)).length)
  const tmp = `${path}.tmp-${process.pid}`
  await writeFile(tmp, out, "utf-8")
  await rename(tmp, path)
  return { removed, conflicts }
}

/**
 * Append new rows at the end of the tracker, in its header order, leaving every
 * existing byte untouched. Rows matching one already tracked (sameJob) are skipped.
 */
export async function appendRows(root: string, rows: Partial<Record<Field, string>>[]): Promise<{ added: TrackerRow[]; skipped: number }> {
  const path = trackerPath(root)
  const text = await readFile(path, "utf-8")
  const recs = parseCsv(text)
  if (!recs.length) throw new TrackerConflict("the tracker has no header row")
  const header = recs[0].fields.map((h) => h.trim())
  for (const f of ["company", "role", "status"] as Field[]) {
    if (!header.includes(f)) throw new TrackerConflict(`tracker header has no "${f}" column`)
  }
  const at = (rec: { fields: string[] }, f: Field) => (header.indexOf(f) >= 0 ? rec.fields[header.indexOf(f)] ?? "" : "")
  const known = recs.slice(1).map((r) => ({ company: at(r, "company"), role: at(r, "role"), source: at(r, "source") }))
  const eol = text.includes("\r\n") ? "\r\n" : "\n"
  const added: TrackerRow[] = []
  let skipped = 0
  let out = ""
  for (const r of rows) {
    const job = { company: r.company ?? "", role: r.role ?? "", source: r.source ?? "" }
    if (!job.company.trim() || !job.role.trim()) throw new TrackerConflict("every new row needs company and role")
    if (r.status && !(STATUSES as readonly string[]).includes(r.status)) throw new TrackerConflict(`unknown status "${r.status}"`)
    if (known.some((k) => sameJob(k, job))) {
      skipped++
      continue
    }
    known.push(job)
    const clean = (v: string | undefined) => (v ?? "").replace(/[\r\n]+/g, " ").trim()
    out += csvLine(header.map((h) => clean(r[h as Field]))) + eol
    const row = { id: String(recs.length - 1 + added.length + 1) } as TrackerRow
    for (const f of FIELDS) row[f] = clean(r[f])
    added.push(row)
  }
  if (!added.length) return { added, skipped }
  const base = text.length && !text.endsWith("\n") ? text + eol : text
  const tmp = `${path}.tmp-${process.pid}`
  await writeFile(tmp, base + out, "utf-8")
  await rename(tmp, path)
  return { added, skipped }
}

/**
 * Delete one pending row (a posting that turned out not to qualify). Guarded like updateStatus:
 * the row must still be that company and role, and still pending; anything else is a conflict.
 */
export async function deletePendingRow(root: string, id: string, expect: { company: string; role: string }): Promise<TrackerRow> {
  const path = trackerPath(root)
  const text = await readFile(path, "utf-8")
  const recs = parseCsv(text)
  const header = recs[0]?.fields.map((h) => h.trim()) ?? []
  const idx = Number(id)
  const rec = Number.isInteger(idx) && idx >= 1 ? recs[idx] : undefined
  if (!rec) throw new TrackerConflict(`no tracker row ${id}`)
  const at = (f: Field) => (header.indexOf(f) >= 0 ? rec.fields[header.indexOf(f)] ?? "" : "")
  if (words(at("company")) !== words(expect.company) || words(at("role")) !== words(expect.role)) {
    throw new TrackerConflict("the tracker row changed since it was loaded; reload and try again")
  }
  if (normalizeStatus(at("status")) !== "pending") throw new TrackerConflict(`row ${id} is ${at("status")}, not pending: only pending rows are deleted`)
  const next = idx + 1 < recs.length ? recs[idx + 1].start : text.length
  const tmp = `${path}.tmp-${process.pid}`
  await writeFile(tmp, text.slice(0, rec.start) + text.slice(next), "utf-8")
  await rename(tmp, path)
  const row = { id } as TrackerRow
  for (const f of FIELDS) row[f] = at(f)
  return row
}

/** Append a dated note to one row, guarded by company and role like the other writes. */
export async function appendNote(root: string, id: string, expect: { company: string; role: string }, note: string): Promise<void> {
  const path = trackerPath(root)
  const text = await readFile(path, "utf-8")
  const recs = parseCsv(text)
  const header = recs[0]?.fields.map((h) => h.trim()) ?? []
  const idx = Number(id)
  const rec = Number.isInteger(idx) && idx >= 1 ? recs[idx] : undefined
  if (!rec) throw new TrackerConflict(`no tracker row ${id}`)
  const col = (f: Field) => header.indexOf(f)
  if (col("notes") < 0) throw new TrackerConflict('tracker header has no "notes" column')
  const fields = [...rec.fields]
  while (fields.length < header.length) fields.push("")
  if (words(fields[col("company")] ?? "") !== words(expect.company) || words(fields[col("role")] ?? "") !== words(expect.role)) {
    throw new TrackerConflict("the tracker row changed since it was loaded; reload and try again")
  }
  const line = `${today()} ${note}`.trim()
  fields[col("notes")] = fields[col("notes")].trim() ? `${fields[col("notes")].trim()} ${line}` : line
  const tmp = `${path}.tmp-${process.pid}`
  await writeFile(tmp, text.slice(0, rec.start) + csvLine(fields) + text.slice(rec.end), "utf-8")
  await rename(tmp, path)
}
