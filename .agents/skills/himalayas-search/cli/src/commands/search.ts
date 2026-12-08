import { API, PER_PAGE, countryParam, jsonFetch, locationMatches, normalizeType, parseJob, stripInvisible, writeError, type Job } from "../helpers.js"

export interface SearchOpts {
  query: string
  location: string // colombia (default) | any | country name
  jobage?: number
  minSalary?: number
  type?: string // normalized employment type
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

function salaryText(j: Job): string {
  const s = j.salaryUsdMonth
  if (!s) return j.salary ? `${j.salary.currency ?? "?"} ${j.salary.min ?? ""}-${j.salary.max ?? ""}/${j.salary.period ?? "?"}` : "—"
  return s.min && s.max ? `${s.min}-${s.max}` : String(s.min ?? s.max)
}

function renderTable(jobs: Job[]): string {
  if (jobs.length === 0) return "No results."
  const header = "COMPANY".padEnd(22) + " " + "TITLE".padEnd(44) + " " + "TYPE".padEnd(11) + " " + "LOCATION".padEnd(32) + " " + "USD/MO".padEnd(11) + " DATE"
  const rows = jobs.map(
    (j) =>
      `${(j.company ?? "—").slice(0, 22).padEnd(22)} ${j.title.slice(0, 44).padEnd(44)} ${(j.employmentType ?? "—").slice(0, 11).padEnd(11)} ${(j.location ?? "—").slice(0, 32).padEnd(32)} ${salaryText(j).slice(0, 11).padEnd(11)} ${j.date ?? "—"}`,
  )
  return [header, "-".repeat(header.length), ...rows].join("\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    const params = new URLSearchParams({ q: opts.query, page: String(opts.page) })
    const country = countryParam(opts.location)
    if (country) params.set("country", country)
    const payload = (await jsonFetch(`${API}?${params}`)) as { jobs?: unknown[]; totalCount?: number } | null
    const raw = (payload?.jobs ?? []) as Record<string, any>[]
    const cutoff = opts.jobage ? new Date(Date.now() - opts.jobage * 86400000).toISOString().slice(0, 10) : null

    let jobs: Job[] = raw
      .map((x) => parseJob(x))
      .filter((j): j is NonNullable<typeof j> => j !== null)
      .map(({ description, categories, ...rest }) => rest)
      .filter((j) => locationMatches(j, opts.location))
      .filter((j) => !cutoff || (j.date !== null && j.date >= cutoff))
      .filter((j) => !opts.type || (j.employmentType ?? "").toLowerCase() === opts.type)
      .filter((j) => !opts.minSalary || !j.salaryUsdMonth || (j.salaryUsdMonth.max ?? j.salaryUsdMonth.min ?? 0) >= opts.minSalary)
    if (opts.limit !== undefined) jobs = jobs.slice(0, opts.limit)
    jobs = stripInvisible(jobs)

    const total = payload?.totalCount ?? null
    if (opts.format === "table") {
      process.stdout.write(renderTable(jobs) + "\n")
    } else if (opts.format === "plain") {
      process.stdout.write(
        jobs
          .map((j) => `${j.title}\n  ${j.company ?? "—"} · ${j.employmentType ?? "—"} · ${j.location ?? "—"} · USD/mo ${salaryText(j)} · ${j.date ?? "—"}\n  id: ${j.id}\n  ${j.url}`)
          .join("\n\n") + "\n",
      )
    } else {
      process.stdout.write(
        JSON.stringify(
          { meta: { count: jobs.length, page: opts.page, totalCount: total, totalPages: total === null ? null : Math.ceil(total / PER_PAGE) }, results: jobs },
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

export { normalizeType }
