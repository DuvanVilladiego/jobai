import {
  boardUrl,
  jsonFetch,
  loadWatchlist,
  locationMatches,
  parseBoard,
  queryMatches,
  stripInvisible,
  writeError,
  type Job,
} from "../helpers.js"

export interface SearchOpts {
  query?: string
  location: string // "latam" (default) | "any" | free text
  sector?: string
  company?: string
  jobage?: number
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

const PAGE_SIZE = 25

async function mapLimit<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++
        out[k] = await fn(items[k])
      }
    }),
  )
  return out
}

function renderTable(jobs: Job[]): string {
  if (jobs.length === 0) return "No results."
  const header = "COMPANY".padEnd(16) + " " + "TITLE".padEnd(46) + " " + "LOCATION".padEnd(30) + " DATE"
  const rows = jobs.map(
    (j) =>
      `${j.company.slice(0, 16).padEnd(16)} ${j.title.slice(0, 46).padEnd(46)} ${(j.location ?? "—").slice(0, 30).padEnd(30)} ${j.date ?? "—"}`,
  )
  return [header, "-".repeat(header.length), ...rows].join("\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    let watch = loadWatchlist()
    if (opts.sector) watch = watch.filter((w) => w.sector.toLowerCase() === opts.sector!.toLowerCase())
    if (opts.company) {
      const c = opts.company.toLowerCase()
      watch = watch.filter((w) => w.slug.toLowerCase() === c || w.name.toLowerCase() === c)
    }
    if (watch.length === 0) {
      writeError("no watchlist company matches the --sector/--company filter", "NO_COMPANIES")
      return 1
    }

    const errors: { company: string; error: string }[] = []
    const boards = await mapLimit(watch, 8, async (w) => {
      try {
        const payload = await jsonFetch(boardUrl(w))
        if (payload === null) {
          errors.push({ company: w.name, error: "board not found (404)" })
          return []
        }
        return parseBoard(w, payload)
      } catch (e) {
        errors.push({ company: w.name, error: e instanceof Error ? e.message : String(e) })
        return []
      }
    })
    if (errors.length === watch.length) {
      writeError(`every board failed: ${errors.map((e) => `${e.company}: ${e.error}`).join("; ")}`, "SEARCH_FAILED")
      return 1
    }

    const cutoff = opts.jobage ? new Date(Date.now() - opts.jobage * 86400000).toISOString().slice(0, 10) : null
    let jobs = boards
      .flat()
      .filter((j) => locationMatches(j.location, opts.location))
      .filter((j) => queryMatches(j, opts.query))
      .filter((j) => !cutoff || (j.date !== null && j.date >= cutoff))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.company.localeCompare(b.company))

    const total = jobs.length
    jobs = jobs.slice((opts.page - 1) * PAGE_SIZE, opts.page * PAGE_SIZE)
    if (opts.limit !== undefined) jobs = jobs.slice(0, opts.limit)
    jobs = stripInvisible(jobs)

    if (opts.format === "table") {
      process.stdout.write(renderTable(jobs) + "\n")
    } else if (opts.format === "plain") {
      process.stdout.write(
        jobs.map((j) => `${j.title}\n  ${j.company} · ${j.location ?? "—"} · ${j.date ?? "—"}\n  id: ${j.id}\n  ${j.url}`).join("\n\n") + "\n",
      )
    } else {
      process.stdout.write(
        JSON.stringify(
          { meta: { count: jobs.length, total, page: opts.page, companies: watch.length, errors }, results: jobs },
          null,
          2,
        ) + "\n",
      )
    }
    if (errors.length && opts.format !== "json") {
      process.stderr.write(JSON.stringify({ warning: "some boards failed", errors }) + "\n")
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), "SEARCH_FAILED")
    return 1
  }
}
