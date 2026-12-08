---
name: ats-boards-search
version: 1.0.0
description: >
  Use this skill to search the public job boards (Greenhouse, Lever, Ashby) of a
  watchlist of target employers in payment networks, fintech and IT infrastructure
  (Stripe, Adyen, EBANX, Yuno, Twilio, Datadog, Canonical, Cloudflare,
  ClickHouse, Supabase and more), filtered to roles open to candidates in Colombia
  or LATAM. Also fetches a single Greenhouse, Lever or Ashby posting. Trigger
  phrases: company job boards, target companies, watchlist jobs, Greenhouse jobs,
  Lever jobs, Ashby jobs, payments companies hiring, infrastructure companies
  hiring, ofertas en empresas objetivo, empleos remotos Colombia, vacantes LATAM.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/ats-boards-search/cli/src/cli.ts *)
---

# ATS Boards Search Skill

Searches the **employer-published job boards** of the companies in `watchlist.json`
through the official, unauthenticated board APIs of Greenhouse, Lever and Ashby.
These APIs exist so third parties can list a company's openings, so no scraping
and no personal-use restriction apply. Zero runtime dependencies: runs with `bun`.

The shipped `watchlist.example.json` covers **payment networks and fintech**
(`sector: payments`) and **IT infrastructure, data and AI platforms**
(`sector: infra`). For your own list, copy it to `watchlist.json` (git-ignored,
read first when present) and add or remove companies there.

## Commands

### Search

```bash
bun run .agents/skills/ats-boards-search/cli/src/cli.ts search [flags]
```

- `--query`/`-q <text>`: keywords matched against title and department. `|` separates
  alternatives (OR); the words inside one alternative must all appear (AND).
  e.g. `"java|backend|software engineer|architect"`.
- `--location`/`-l <mode>`: `latam` (default) keeps postings open to someone in
  Colombia: an explicit Colombia / LATAM / Americas / worldwide / global region, or a
  bare "Remote" with no country. `any` disables the filter. Any other text is a
  case-insensitive substring match (e.g. `colombia`, `mexico`).
- `--sector <payments|infra|other>`: only watchlist companies of that sector.
- `--company <slug|name>`: only one watchlist company.
- `--jobage <days>`: published within N days. Postings without a date are dropped.
- `--page <n>` (25 per page), `--limit`/`-n <n>`, `--format json|table|plain` (default `json`).

JSON output: `{ "meta": { count, total, page, companies, errors }, "results": [...] }`.
Each result has `id`, `title`, `company`, `location`, `date`, `url`, plus `ats`,
`sector`, `department`. A board that fails is listed in `meta.errors` and the search
continues; the command exits 1 only when every board fails.

### Detail

```bash
bun run .agents/skills/ats-boards-search/cli/src/cli.ts detail <id|url> [--format json|plain]
```

Accepts a search `id` (`greenhouse:<slug>:<jobId>`, `lever:<slug>:<uuid>`,
`ashby:<slug>:<uuid>`) or a public posting URL from any of the three systems, even
for a company not on the watchlist. Returns the full description, department,
employment type and (Greenhouse only) the application deadline.

## Usage examples

```bash
# Backend / Java / architecture roles open to Colombia, last 14 days
bun run .agents/skills/ats-boards-search/cli/src/cli.ts search -q "java|backend|software engineer|architect" --jobage 14 --format table

# Only payment companies
bun run .agents/skills/ats-boards-search/cli/src/cli.ts search -q "engineer" --sector payments --format table

# Everything Twilio lists for Colombia
bun run .agents/skills/ats-boards-search/cli/src/cli.ts search --company twilio -l colombia --format table

# One posting in full
bun run .agents/skills/ats-boards-search/cli/src/cli.ts detail https://job-boards.greenhouse.io/acme/jobs/1234567 --format plain
```

## Notes

- **Dates.** Greenhouse: `first_published` (falls back to `updated_at`). Lever:
  `createdAt`. Ashby: `publishedAt`. Greenhouse's list endpoint carries no
  description, so filtering is by title and location only; use `detail` for the text.
- **Location strings are free text** chosen by each employer ("Remote - Colombia",
  "Home Based - Americas", "NAMER and LatAm"). The `latam` filter errs toward
  inclusion for regional labels; `/rank` still checks the posting's own wording.
- **Local DNS.** On the candidate's Windows machine (2026-12-07) the system resolver
  failed for `*.greenhouse.io` while `nslookup` resolved it; Greenhouse boards then
  show up in `meta.errors`. It does not affect GitHub Actions runners. Lever and
  Ashby are unaffected.
- One search makes one request per watchlist company (about 40), concurrency 8.
