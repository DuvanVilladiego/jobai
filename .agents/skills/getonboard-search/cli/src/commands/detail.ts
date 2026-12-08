import {
  API,
  EXPAND,
  companySlugFromPage,
  htmlFetch,
  idFromRef,
  jsonFetch,
  parseJob,
  stripInvisible,
  writeError,
} from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const id = idFromRef(opts.id)
  if (!id) {
    writeError(`cannot read "${opts.id}": pass a job id from search or a getonbrd.com job URL`, "BAD_ID")
    return 1
  }
  try {
    const page = await htmlFetch(`https://www.getonbrd.com/jobs/${encodeURIComponent(id)}`)
    const slug = page ? companySlugFromPage(page) : null
    if (!slug) {
      writeError("posting not found: the job page is gone or no longer names its company", "NOT_FOUND")
      return 1
    }
    let found: Record<string, any> | undefined
    for (let p = 1; p <= 5 && !found; p++) {
      const payload = (await jsonFetch(
        `${API}/companies/${encodeURIComponent(slug)}/jobs?per_page=100&page=${p}&expand=${EXPAND}`,
      )) as { data?: Record<string, any>[] } | null
      const data = payload?.data ?? []
      found = data.find((x) => x?.id === id)
      if (data.length < 100) break
    }
    const d = found ? parseJob(found, true) : null
    if (!d) {
      writeError("posting not found among the company's open jobs: it may have closed", "NOT_FOUND")
      return 1
    }
    const job = stripInvisible(d)
    if (opts.format === "plain") {
      const s = job.salaryUsdMonth
      process.stdout.write(
        [
          job.title,
          `${job.company ?? "—"} · ${job.location ?? "—"} · ${job.date ?? "—"}`,
          s ? `Salary (USD/month): ${s.min ?? "?"}-${s.max ?? "?"}` : null,
          job.category ? `Category: ${job.category}` : null,
          "",
          job.description ?? "(no description)",
          "",
          `URL: ${job.url}`,
        ]
          .filter((l) => l !== null)
          .join("\n") + "\n",
      )
    } else {
      process.stdout.write(JSON.stringify(job, null, 2) + "\n")
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), "DETAIL_FAILED")
    return 1
  }
}
