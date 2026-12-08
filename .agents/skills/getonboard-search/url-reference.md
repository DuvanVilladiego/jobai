# Get on Board API reference

Verified live on 2026-12-07. Base: `https://www.getonbrd.com/api/v0`. JSON:API style
(`{ data: [...], meta: { page, per_page, total_pages } }`).

| Purpose | Endpoint | Auth |
|---|---|---|
| Search | `GET /search/jobs?query=<q>&per_page=<n>&page=<n>&expand=["company","location_tenants","location_regions","location_cities"]` | none |
| A company's jobs | `GET /companies/<company-slug>/jobs?per_page=<n>&page=<n>&expand=[...]` | none |
| Countries list | `GET /countries` | none |
| One job | `GET /jobs/<id>` | **401: needs a token**, not used |

`expand` must be URL-encoded (`%5B%22company%22%2C...%5D`); without it, relationships
come back as bare ids (`{ data: { id: 7, type: "location_tenant" } }`).

## Job record (`data[]`)

- `id`: job slug, e.g. `software-developer-java-remote-val-esway-consulting-llc-remote`
- `links.public_url`: `https://www.getonbrd.com/jobs/<slug>` (301 to `/jobs/<category>/<slug>`)
- `attributes`:
  - `title`, `description_headline`, `description` (HTML), `functions_headline`,
    `functions`, `desirable_headline`, `desirable`, `projects`, `benefits_headline`, `benefits`
  - `remote` (bool), `remote_modality`: `fully_remote` | `remote_local` | `hybrid` | `no_remote`
  - `countries` (e.g. `["Remote"]`, `["Chile"]`), `location_tenants` (expanded: eligible
    countries, `attributes.name`), `location_regions` (e.g. `Sudamérica`, `Centroamérica`),
    `location_cities`
  - `min_salary`, `max_salary` (monthly USD), `published_at` (Unix seconds), `lang`,
    `category_name`, `applications_count`, `seniority`/`modality` (bare ids)
  - `company` (expanded): `attributes.name`, `country`, `web`

## Detail fallback

The public job page carries schema.org microdata. `detail` reads the company slug
from the `itemprop="hiringOrganization"` block (`href="/companies/<slug>"`), then
looks the job up in `/companies/<slug>/jobs`.

## robots.txt (2026-12-07)

`User-agent: *` → `Allow: /` with `Content-Signal: search=yes,ai-train=no,use=reference`.
Named AI-training crawlers are disallowed. This CLI uses an honest User-Agent
(`getonboard-cli/1.0`) and does not collect content for training.
