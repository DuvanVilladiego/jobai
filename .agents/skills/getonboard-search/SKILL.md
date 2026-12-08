---
name: getonboard-search
version: 1.0.0
description: >
  Use this skill to search Get on Board (getonbrd.com), the Latin American tech job
  board, for remote and Colombia-based software roles, with published USD salaries.
  Also fetches a single Get on Board posting. Trigger phrases: Get on Board,
  getonbrd, LATAM tech jobs, remote jobs Latin America, empleos tech Colombia,
  ofertas remotas Latinoamérica, vacantes desarrollador, buscar empleo remoto.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/getonboard-search/cli/src/cli.ts *)
---

# Get on Board Search Skill

Searches **Get on Board**, the largest tech job board in Latin America, through its
public JSON API. No authentication, zero runtime dependencies (runs with `bun`).
Many postings state a monthly salary in USD, which lets `/rank` check the salary
floor directly.

## Use restrictions

Get on Board's `robots.txt` allows general access and sets the content signal
`ai-train=no`. This skill lists postings for a personal job search only: never use
its output to train or fine-tune a model, keep volume low, and do not use it
commercially.

## Commands

### Search

```bash
bun run .agents/skills/getonboard-search/cli/src/cli.ts search -q "<keywords>" [flags]
```

- `--query`/`-q <text>`: **required.** Get on Board full-text search (title, skills, text).
- `--location`/`-l <mode>`: `colombia` (default) keeps a job a candidate living in
  Colombia can take: remote from anywhere, remote limited to a country list that
  includes Colombia or to the South America / LATAM region, or hybrid/on-site in
  Colombia. `any` disables the filter. Other text: case-insensitive location match.
- `--jobage <days>`: published within N days.
- `--min-salary <usd>`: drop postings whose stated monthly USD maximum is below this;
  postings without a salary are kept.
- `--page <n>`: API page (50 postings per page, before filtering), `--limit`/`-n <n>`,
  `--format json|table|plain` (default `json`).

Each result has `id`, `title`, `company`, `location`, `date`, `url`, plus
`remoteModality` (`fully_remote` | `remote_local` | `hybrid` | `no_remote`),
`salaryUsdMonth` (`{min,max}` or null), `countries`, `regions`, `lang`.

### Detail

```bash
bun run .agents/skills/getonboard-search/cli/src/cli.ts detail <id|url> [--format json|plain]
```

Accepts a search `id` (the job slug) or a getonbrd.com job URL. Returns the full
description (requirements, functions, nice-to-haves, benefits), salary and category.

## Usage examples

```bash
# Java roles open to Colombia, last 14 days
bun run .agents/skills/getonboard-search/cli/src/cli.ts search -q "java" --jobage 14 --format table

# Backend roles paying at least USD 2,500/month (about COP 10M)
bun run .agents/skills/getonboard-search/cli/src/cli.ts search -q "backend" --min-salary 2500 --format table

# Architecture roles anywhere on the board
bun run .agents/skills/getonboard-search/cli/src/cli.ts search -q "arquitecto de software" -l any --format table

# Hybrid or on-site roles that mention Bogotá
bun run .agents/skills/getonboard-search/cli/src/cli.ts search -q "java" -l "bogot" --format table
```

## Notes

- `--page` pages the API before the location filter, so a page can return fewer
  than 50 results. Read `meta.totalPages` to know how far to go.
- `remote_local` means remote, but only from the listed countries. A posting limited
  to Central America (`Centroamérica`) does not include Colombia and is filtered out.
- The single-job API endpoint requires a token, so `detail` reads the company slug
  from the public job page and then finds the job in the public company-jobs endpoint.
- Salaries are monthly USD as published by the employer; `--min-salary` is a coarse
  screen. `/rank` applies the COP floor and contract rules.
