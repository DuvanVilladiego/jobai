# ATS board API reference

Verified live on 2026-12-07. All endpoints are public, unauthenticated, JSON.

## Greenhouse

| Purpose | Endpoint |
|---|---|
| List a board | `GET https://boards-api.greenhouse.io/v1/boards/<slug>/jobs` |
| One posting | `GET https://boards-api.greenhouse.io/v1/boards/<slug>/jobs/<id>` |

List: `{ jobs: [{ id, title, absolute_url, location: { name }, first_published, updated_at, company_name, application_deadline, ... }] }`.
Detail adds `content` (HTML, **entity-escaped**: decode entities first, then strip tags), `departments[].name`, `offices`.
Public URLs: `https://job-boards.greenhouse.io/<slug>/jobs/<id>` (older: `boards.greenhouse.io/<slug>/jobs/<id>`, or a company site with `?gh_jid=<id>`).

## Lever

| Purpose | Endpoint |
|---|---|
| List a board | `GET https://api.lever.co/v0/postings/<slug>?mode=json` |
| One posting | `GET https://api.lever.co/v0/postings/<slug>/<uuid>` |

Each posting: `{ id, text (title), hostedUrl, applyUrl, createdAt (ms epoch), workplaceType, categories: { location, allLocations[], commitment, department, team }, description (HTML), descriptionPlain, lists: [{ text, content (HTML) }], additional (HTML) }`.
Public URL: `https://jobs.lever.co/<slug>/<uuid>`.

## Ashby

| Purpose | Endpoint |
|---|---|
| List a board (includes full descriptions) | `GET https://api.ashbyhq.com/posting-api/job-board/<slug>` |

`{ apiVersion, jobs: [{ id, title, department, team, employmentType, location, secondaryLocations: [{ location }], publishedAt, isListed, isRemote, workplaceType, jobUrl, applyUrl, descriptionHtml, descriptionPlain }] }`.
There is no single-posting endpoint: `detail` fetches the board and picks the id.
Public URL: `https://jobs.ashbyhq.com/<slug>/<uuid>`.

## Finding a company's slug

Open the company's careers page and follow an "Apply" link: the host and first path
segment give the ATS and slug. A wrong slug returns 404 (Greenhouse, Lever) or an
empty/invalid payload (Ashby). Slugs that returned no board on 2026-12-07 (so were
left out): checkoutcom, marqeta, moderntreasury, digitalocean, postman, wiz,
dynatrace, rapyd, nuvei, dlocal, paysafe, flywire, remitly, circle (Greenhouse);
plaid, kushki, bitso, clara, belvo, pomelo, truora, addi, rappi, mercadolibre (Lever);
tailscale, retool, anthropic (Ashby). Boards with zero openings that day:
nubank (Greenhouse), dlocal (Lever), mercury, deel, confluent (Ashby). Those
companies may use a different ATS or slug.
