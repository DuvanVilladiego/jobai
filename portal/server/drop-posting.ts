// Deletes a pending tracker row whose posting turned out not to qualify while preparing it,
// and marks the scraped posting skipped so it does not come back to Vacantes nuevas.
// Used by the unattended "Preparar" queue sessions:
//
//   bun portal/server/drop-posting.ts --company "Acme" --role "Java Developer" --source "https://..." --reason "pide inglés C1"
//
// The row is found by company and role (and the posting link when given), never by row
// number: numbers shift when an earlier row is deleted during the same queue.

import { resolve } from "node:path"
import { parseArgs } from "node:util"
import { deletePendingRow, normalizeStatus, readTracker, sameJob } from "../packages/core/src/tracker.js"
import { skipScraped } from "../packages/core/src/data.js"

const { values } = parseArgs({
  options: {
    company: { type: "string" },
    role: { type: "string" },
    source: { type: "string", default: "" },
    reason: { type: "string" },
    root: { type: "string", default: resolve(import.meta.dir, "..", "..") },
  },
})
if (!values.company || !values.role || !values.reason) {
  console.error('usage: bun portal/server/drop-posting.ts --company "<company>" --role "<role>" [--source "<url>"] --reason "<why>"')
  process.exit(2)
}
const root = values.root!
const job = { company: values.company, role: values.role, source: values.source ?? "" }
const words = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

const { rows } = await readTracker(root)
const hits = rows.filter(
  (r) => normalizeStatus(r.status) === "pending" && words(r.company) === words(job.company) && (words(r.role) === words(job.role) || (job.source && sameJob(r, job))),
)
if (hits.length !== 1) {
  console.error(hits.length ? `${hits.length} pending rows match; pass --source to pick one` : "no pending row matches that company and role: nothing deleted")
  process.exit(1)
}
const row = await deletePendingRow(root, hits[0].id, { company: hits[0].company, role: hits[0].role })
const skipped = await skipScraped(root, { company: row.company, role: row.role, source: row.source || job.source }, values.reason)
console.log(`Deleted from the tracker: ${row.company} - ${row.role}. Scraped postings marked skipped: ${skipped}.`)
