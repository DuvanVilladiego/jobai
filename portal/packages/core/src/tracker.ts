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
