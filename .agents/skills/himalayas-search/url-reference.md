# Himalayas API reference

Verified live on 2026-12-07.

| Purpose | Endpoint |
|---|---|
| Search | `GET https://himalayas.app/jobs/api/search?q=<q>&country=<Country>&page=<n>` (20 per page; `page`, no cursor) |
| A company's jobs | `GET https://himalayas.app/jobs/api/search?company=<company-slug>&page=<n>` |
| Browse feed | `GET https://himalayas.app/jobs/api` (cursor pagination, `nextCursor`; not used) |

Response: `{ comments, updatedAt, offset, limit, totalCount, jobs: [...] }`.

## Job record

- `title`, `excerpt`, `description` (HTML), `companyName`, `companySlug`, `companyLogo`
- `employmentType`: `Full Time` | `Part Time` | `Contractor` | `Temporary` | `Intern`
- `seniority`: e.g. `["Senior"]`, `["Mid-level"]`
- `locationRestrictions`: accepted countries (English names); `[]` means worldwide
- `timezoneRestrictions`: accepted UTC offsets
- `minSalary`, `maxSalary`, `currency`, `salaryPeriod` (`annual` | `monthly` | ...); usually null
- `pubDate`, `expiryDate`: Unix seconds
- `guid`: `https://himalayas.app/companies/<company>/jobs/<job>` (the CLI's id is `<company>/<job>`)
- `applicationLink`: the same page with tracking parameters (not used)

`country=Colombia` returns worldwide roles too; the CLI still re-checks the country list.

## robots.txt (2026-12-07)

`Disallow: /apply`, `/jobs?q=`, `/es-419/empleos?q=`, `/pt-BR/vagas?q=`. Job pages answer
403 to non-browser clients. The CLI uses only the API, with an honest User-Agent and
backoff on 429/5xx.
