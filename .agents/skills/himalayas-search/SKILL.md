---
name: himalayas-search
version: 1.0.0
description: >
  Use this skill to search Himalayas (himalayas.app), a remote-jobs board where many
  US and European companies post roles open to Colombia and Latin America. Also
  fetches a single Himalayas posting. Trigger phrases: Himalayas, remote jobs LATAM,
  remote jobs Colombia, foreign companies hiring in Colombia, trabajo remoto para
  empresas extranjeras, vacantes remotas internacionales, empleo remoto en dólares.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/himalayas-search/cli/src/cli.ts *)
---

# Himalayas Search Skill

Searches **Himalayas**, a remote-only job board, through its public JSON API. No
authentication, zero runtime dependencies (runs with `bun`). Each posting lists the
countries it accepts, so the default filter keeps only roles a candidate living in
Colombia can take: worldwide roles and roles whose country list includes Colombia.

## Use restrictions

Himalayas publishes this API for public use. Its `robots.txt` disallows `/apply` and
the `/jobs?q=` search pages, and its job pages answer 403 to automated clients, so
this CLI uses the API only. Personal job search, low volume, no commercial use.

## Commands

### Search

```bash
bun run .agents/skills/himalayas-search/cli/src/cli.ts search -q "<keywords>" [flags]
```

- `--query`/`-q <text>`: **required.**
- `--location`/`-l <mode>`: `colombia` (default), `any`, or a country name.
- `--type <t>`: `full-time` | `part-time` | `contractor` | `temporary` | `intern`.
- `--jobage <days>`: published within N days.
- `--min-salary <usd>`: drop postings whose monthly USD maximum is below this; postings
  without a USD salary are kept (annual USD is divided by 12, hourly multiplied by 160).
- `--page <n>` (20 postings per page, before filtering), `--limit`/`-n <n>`,
  `--format json|table|plain` (default `json`).

Each result has `id` (`<company-slug>/<job-slug>`), `title`, `company`, `location`,
`date`, `url`, plus `employmentType`, `seniority`, `countries` (empty = worldwide),
`timezones` (UTC offsets accepted), `salary` (as published) and `salaryUsdMonth`.

### Detail

```bash
bun run .agents/skills/himalayas-search/cli/src/cli.ts detail <id|url> [--format json|plain]
```

Accepts a search `id` or a himalayas.app job URL and returns the full description.

## Usage examples

```bash
# Java roles open to Colombia, last 14 days
bun run .agents/skills/himalayas-search/cli/src/cli.ts search -q "java" --jobage 14 --format table

# Architecture roles, full-time only (contractor roles are a separate track)
bun run .agents/skills/himalayas-search/cli/src/cli.ts search -q "software architect" --type full-time --format table

# Contractor roles for the freelance / second-job track
bun run .agents/skills/himalayas-search/cli/src/cli.ts search -q "java" --type contractor --format table
```

## Notes

- **Employment type matters.** Apply the contract rules in `preferences.json`
  (`contract.*`): `Contractor` postings may fail a permanent-contract requirement, and
  `Full Time` contractor-style roles through staffing firms are common, so `/rank` must
  read the description, not only this field.
- Most postings state no salary; `--min-salary` only removes the ones that do and fall short.
- Many postings come from staffing intermediaries (lemon.io, Dev.Pro, recruiters). Score the
  end employer when the description names it.
- A worldwide or LATAM role may still require overlap with US hours: check `timezones`
  (Colombia is UTC-5).
