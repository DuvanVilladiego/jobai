#!/usr/bin/env bun
// Searches Himalayas (himalayas.app), a remote-jobs board with many US/EU
// employers hiring across LATAM, through its public JSON API. Zero runtime
// dependencies: runs with plain `bun`. Keep volume low; personal job search only.

import { runSearch, normalizeType, type SearchOpts } from "./commands/search.js"
import { runDetail, type DetailOpts } from "./commands/detail.js"

interface Flags {
  _: string[]
  [k: string]: string | boolean | string[]
}

function parseFlags(argv: string[]): Flags {
  const flags: Flags = { _: [] }
  const alias: Record<string, string> = { q: "query", l: "location", n: "limit" }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith("-")) {
      const key = alias[a.replace(/^-+/, "")] ?? a.replace(/^-+/, "")
      const next = argv[i + 1]
      if (next === undefined || next.startsWith("-")) {
        flags[key] = true
      } else {
        flags[key] = next
        i++
      }
    } else {
      ;(flags._ as string[]).push(a)
    }
  }
  return flags
}

const HELP = `himalayas-cli — search Himalayas (remote jobs open to Colombia / LATAM)

USAGE
  bun run src/cli.ts search -q "<keywords>" [flags]
  bun run src/cli.ts detail <id|url> [--format json|plain]

SEARCH FLAGS
  --query, -q <text>      Keywords. REQUIRED.
  --location, -l <mode>   colombia (default): no country restriction, or Colombia listed.
                          any: no filter. Other text: a country name (e.g. Mexico).
  --type <t>              full-time | part-time | contractor | temporary | intern.
  --jobage <days>         Published within N days.
  --min-salary <usd>      Drop postings whose stated monthly USD maximum is below this.
                          Postings without a USD salary are kept.
  --page <n>              1-indexed API page (20 postings/page, before filtering). Default 1.
  --limit, -n <n>         Cap results emitted (client-side).
  --format <fmt>          json (default) | table | plain.

EXAMPLES
  bun run src/cli.ts search -q "java" --jobage 14 --format table
  bun run src/cli.ts search -q "software architect" --type full-time --format table
  bun run src/cli.ts detail acme/java-staff-software-developer --format plain
`

const KNOWN_FLAGS: Record<string, Set<string>> = {
  search: new Set(["query", "location", "type", "jobage", "min-salary", "page", "limit", "format", "help", "h"]),
  detail: new Set(["format", "help", "h"]),
}

function bad(error: string, code = "BAD_ARG"): number {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
  return 1
}

function intFlag(name: string, raw: string | boolean | string[]): number | null {
  const val = typeof raw === "string" ? Number(raw.trim()) : NaN
  if (!Number.isInteger(val) || val < 1) {
    bad(`--${name} must be a whole number of at least 1, got "${raw}"`)
    return null
  }
  return val
}

async function main(): Promise<number> {
  const flags = parseFlags(process.argv.slice(2))
  const cmd = (flags._ as string[])[0]

  if (!cmd || flags.help || flags.h) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }

  const known = KNOWN_FLAGS[cmd]
  if (known) {
    for (const key of Object.keys(flags)) {
      if (key === "_" || known.has(key)) continue
      return bad(
        `unknown flag --${key} for '${cmd}' - flags are never silently ignored, because a discarded filter changes what the search returns; see --help`,
        "UNKNOWN_FLAG",
      )
    }
  }

  if (cmd === "search") {
    if (typeof flags.query !== "string" || !flags.query.trim()) return bad("--query/-q is required and needs a value", "NO_QUERY")
    if (flags.location !== undefined && (typeof flags.location !== "string" || !flags.location.trim())) {
      return bad("--location requires a non-empty value")
    }
    const fmt = flags.format !== undefined ? String(flags.format) : "json"
    if (!["json", "table", "plain"].includes(fmt)) return bad(`--format must be one of json|table|plain, got "${fmt}"`)
    const nums: Record<string, number | undefined> = {}
    for (const name of ["jobage", "min-salary", "page", "limit"]) {
      if (flags[name] === undefined) continue
      const v = intFlag(name, flags[name])
      if (v === null) return 1
      nums[name] = v
    }
    let type: string | undefined
    if (flags.type !== undefined) {
      const t = typeof flags.type === "string" ? normalizeType(flags.type) : null
      if (!t) return bad(`--type must be one of full-time|part-time|contractor|temporary|intern, got "${flags.type}"`)
      type = t
    }
    const opts: SearchOpts = {
      type,
      query: flags.query.trim(),
      location: typeof flags.location === "string" ? flags.location.trim() : "colombia",
      jobage: nums.jobage,
      minSalary: nums["min-salary"],
      page: nums.page ?? 1,
      limit: nums.limit,
      format: fmt as SearchOpts["format"],
    }
    return runSearch(opts)
  }

  if (cmd === "detail") {
    const id = (flags._ as string[])[1]
    if (!id) return bad("detail requires an <id|url>", "NO_ID")
    const fmt = flags.format !== undefined ? String(flags.format) : "json"
    if (!["json", "plain"].includes(fmt)) return bad(`--format must be one of json|plain, got "${fmt}"`)
    const opts: DetailOpts = { id, format: fmt as DetailOpts["format"] }
    return runDetail(opts)
  }

  return bad(`Unknown command "${cmd}"`, "BAD_CMD")
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    process.stderr.write(JSON.stringify({ error: e instanceof Error ? e.message : String(e), code: "INTERNAL_ERROR" }) + "\n")
    process.exit(1)
  })
