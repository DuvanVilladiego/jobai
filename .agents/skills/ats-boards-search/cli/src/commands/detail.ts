import { fetchDetail, loadWatchlist, parseRef, stripInvisible, writeError } from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const ref = parseRef(opts.id)
  if (!ref) {
    writeError(
      `cannot read "${opts.id}": pass an id from search ("greenhouse:<slug>:<id>", "lever:...", "ashby:...") or a Greenhouse, Lever or Ashby posting URL`,
      "BAD_ID",
    )
    return 1
  }
  try {
    const raw = await fetchDetail(ref, loadWatchlist())
    if (!raw) {
      writeError("posting not found: it may have been closed or removed", "NOT_FOUND")
      return 1
    }
    const d = stripInvisible(raw)
    if (opts.format === "plain") {
      process.stdout.write(
        [
          d.title,
          `${d.company} · ${d.location ?? "—"} · ${d.date ?? "—"}`,
          d.department ? `Department: ${d.department}` : null,
          d.employmentType ? `Employment: ${d.employmentType}` : null,
          d.deadline ? `Deadline: ${d.deadline}` : null,
          "",
          d.description ?? "(no description)",
          "",
          `URL: ${d.url}`,
        ]
          .filter((l) => l !== null)
          .join("\n") + "\n",
      )
    } else {
      process.stdout.write(JSON.stringify(d, null, 2) + "\n")
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), "DETAIL_FAILED")
    return 1
  }
}
