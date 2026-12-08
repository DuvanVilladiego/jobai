import { API, PER_PAGE, idFromRef, jsonFetch, parseJob, stripInvisible, writeError, type JobDetail } from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
}

const MAX_PAGES = 15 // companies rarely list more than 300 open jobs

export async function findJob(id: string): Promise<JobDetail | null> {
  const [company] = id.split("/")
  for (let page = 1; page <= MAX_PAGES; page++) {
    const payload = (await jsonFetch(`${API}?${new URLSearchParams({ company, page: String(page) })}`)) as { jobs?: unknown[]; totalCount?: number } | null
    const raw = (payload?.jobs ?? []) as Record<string, any>[]
    for (const x of raw) {
      const j = parseJob(x)
      if (j && j.id.toLowerCase() === id) return j
    }
    if (raw.length < PER_PAGE || page * PER_PAGE >= (payload?.totalCount ?? 0)) break
  }
  return null
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const id = idFromRef(opts.id)
  if (!id) {
    writeError(`not a Himalayas job id (<company>/<job>) or himalayas.app job URL: "${opts.id}"`, "BAD_ID")
    return 1
  }
  try {
    const job = await findJob(id)
    if (!job) {
      writeError(`job ${id} not found: it may have expired or been removed`, "NOT_FOUND")
      return 1
    }
    const j = stripInvisible(job)
    if (opts.format === "plain") {
      const sal = j.salary ? `${j.salary.currency ?? "?"} ${j.salary.min ?? "?"}-${j.salary.max ?? "?"} / ${j.salary.period ?? "?"}` : "not stated"
      process.stdout.write(
        [
          j.title,
          `${j.company ?? "—"} · ${j.employmentType ?? "—"} · ${j.seniority.join(", ") || "—"}`,
          `Location: ${j.location}${j.countries.length ? ` [${j.countries.join(", ")}]` : ""}`,
          `Salary: ${sal}`,
          `Published: ${j.date ?? "—"} · Expires: ${j.expires ?? "—"}`,
          `URL: ${j.url}`,
          "",
          j.description ?? "(no description)",
        ].join("\n") + "\n",
      )
    } else {
      process.stdout.write(JSON.stringify(j, null, 2) + "\n")
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), "DETAIL_FAILED")
    return 1
  }
}
