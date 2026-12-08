import { API, EXPAND, jsonFetch, locationMatches, parseJob, stripInvisible, writeError, type Job } from "../helpers.js"

export interface SearchOpts {
  query: string
  location: string // "colombia" (default) | "any" | free text
  jobage?: number
  minSalary?: number
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

const PER_PAGE = 50

function salaryText(j: Job): string {
  const s = j.salaryUsdMonth
  if (!s) return "—"
  return s.min && s.max ? `${s.min}-${s.max}` : String(s.min ?? s.max)
}

function renderTable(jobs: Job[]): string {
  if (jobs.length === 0) return "No results."
  const header = "COMPANY".padEnd(20) + " " + "TITLE".padEnd(42) + " " + "LOCATION".padEnd(30) + " " + "USD/MO".padEnd(10) + " DATE"
  const rows = jobs.map(
    (j) =>
      `${(j.company ?? "—").slice(0, 20).padEnd(20)} ${j.title.slice(0, 42).padEnd(42)} ${(j.location ?? "—").slice(0, 30).padEnd(30)} ${salaryText(j).padEnd(10)} ${j.date ?? "—"}`,
  )
  return [header, "-".repeat(header.length), ...rows].join("\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    const url = `${API}/search/jobs?query=${encodeURIComponent(opts.query)}&per_page=${PER_PAGE}&page=${opts.page}&expand=${EXPAND}`
    const payload = (await jsonFetch(url)) as { data?: unknown[]; meta?: { total_pages?: number } } | null
    const raw = (payload?.data ?? []) as Record<string, any>[]
    const cutoff = opts.jobage ? new Date(Date.now() - opts.jobage * 86400000).toISOString().slice(0, 10) : null

    let jobs: Job[] = raw
      .map((x) => parseJob(x))
      .filter((j): j is NonNullable<typeof j> => j !== null)
      .map(({ description, category, applicationsCount, ...rest }) => rest)
      .filter((j) => locationMatches(j, opts.location))
      .filter((j) => !cutoff || (j.date !== null && j.date >= cutoff))
      .filter((j) => !opts.minSalary || !j.salaryUsdMonth || (j.salaryUsdMonth.max ?? j.salaryUsdMonth.min ?? 0) >= opts.minSalary)
    if (opts.limit !== undefined) jobs = jobs.slice(0, opts.limit)
    jobs = stripInvisible(jobs)

    if (opts.format === "table") {
      process.stdout.write(renderTable(jobs) + "\n")
    } else if (opts.format === "plain") {
      process.stdout.write(
        jobs
          .map((j) => `${j.title}\n  ${j.company ?? "—"} · ${j.location ?? "—"} · USD/mo ${salaryText(j)} · ${j.date ?? "—"}\n  id: ${j.id}\n  ${j.url}`)
          .join("\n\n") + "\n",
      )
    } else {
      process.stdout.write(
        JSON.stringify(
          { meta: { count: jobs.length, page: opts.page, totalPages: payload?.meta?.total_pages ?? null }, results: jobs },
          null,
          2,
        ) + "\n",
      )
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), "SEARCH_FAILED")
    return 1
  }
}
