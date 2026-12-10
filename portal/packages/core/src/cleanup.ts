// Deletes the tailored CV and cover letter of applications with no news for a while:
// status applied or no_response, and no dated activity (the date column or any
// YYYY-MM-DD in notes) in the last `days` days. Only per-application files are touched
// (cv/main_<slug>.* and cover_letters/cover_<slug>.*, with their PDF and build files),
// never the templates, and never a file another row still needs. The tracker keeps its
// paths and gains a dated note.

import { readdir, unlink } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { normalizeStatus, readTracker, appendNote, type TrackerRow } from "./tracker.js"

const STALE_STATUSES = new Set(["applied", "no_response"])
const OWN_FILE = /^(cv\/main_|cover_letters\/cover_)(?!example\b)[a-z0-9_]+\.tex$/i

/** Last dated activity of a row: its date column or the latest date written in its notes. */
export function lastActivity(r: Pick<TrackerRow, "date" | "notes">): string {
  const dates = [r.date, ...(r.notes.match(/\d{4}-\d{2}-\d{2}/g) ?? [])].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  return dates.sort().at(-1) ?? ""
}

export interface CleanupResult {
  company: string
  role: string
  days: number
  files: string[]
}

export async function cleanupStaleDocs(root: string, days: number, today = new Date()): Promise<CleanupResult[]> {
  if (!days || days < 1) return []
  const { rows } = await readTracker(root)
  const dayMs = 86_400_000
  const age = (d: string) => Math.floor((Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - Date.parse(`${d}T00:00:00Z`)) / dayMs)
  const isStale = (r: TrackerRow) => {
    const last = lastActivity(r)
    return STALE_STATUSES.has(normalizeStatus(r.status)) && last !== "" && age(last) > days
  }
  const tex = (p: string) => p.trim().replace(/\\/g, "/")
  // A document another (not stale) row points to is kept.
  const needed = new Set(rows.filter((r) => !isStale(r)).flatMap((r) => [tex(r.cv_file), tex(r.cover_letter_file)]).filter(Boolean))
  const out: CleanupResult[] = []
  for (const r of rows.filter(isStale)) {
    const files: string[] = []
    for (const t of [tex(r.cv_file), tex(r.cover_letter_file)]) {
      if (!t || !OWN_FILE.test(t) || needed.has(t)) continue
      const dir = join(root, dirname(t))
      const stem = basename(t).replace(/\.tex$/i, "")
      let names: string[] = []
      try {
        names = await readdir(dir)
      } catch {
        continue
      }
      // The .tex and everything compiled from it: same stem, any extension.
      for (const n of names.filter((n) => n.startsWith(`${stem}.`))) {
        await unlink(join(dir, n))
        files.push(`${dirname(t)}/${n}`)
      }
    }
    if (!files.length) continue
    const d = age(lastActivity(r))
    out.push({ company: r.company, role: r.role, days: d, files })
    await appendNote(root, r.id, { company: r.company, role: r.role }, `portal: CV y carta borrados (${d} días sin noticias)`)
  }
  return out
}
