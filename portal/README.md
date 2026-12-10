# JobAI portal

Local portal for the JobAI application workspace, packaged as two libraries you
can install in another admin panel:

| Package | What it is |
|---|---|
| `@jobai/portal-core` | Node/TypeScript API over this folder: applications (tracker + CV + cover letter + archived posting), dashboard stats, the `/scrape` job pipeline, assisted-apply kit and read-only Gmail status sync. One framework-agnostic `Request -> Response` handler. |
| `@jobai/portal-db` | Optional mirror into **your own SQL database** (an alternative to Notion): `migrate()` creates the `JOBAI_*` tables, sync writes only changed rows. PostgreSQL, SQL Server, MySQL, SQLite. No driver bundled, no dependency on the other packages. |
| `jobai-portal-react` | React components: dashboard, applications table, detail drawer with CV / cover-letter PDF viewer, assisted apply, new-jobs pipeline and Gmail proposals. Works in Next.js App Router (`"use client"`). |

Everything stays local: the API reads and writes the JobAI folder on disk, binds
to `127.0.0.1` in the bundled server, serves documents only from `cv/`,
`cover_letters/` and `documents/applications/`, and edits the tracker one row at a
time with a dated note (the same rules `/outcome` and `/gmail-sync` follow).

## Run it standalone

```bash
cd portal
bun install
bun run start          # builds the page and serves http://127.0.0.1:4317
```

## Install in a Next.js admin panel

Build the packages once (`bun run build` in `portal/`), then from your panel:

```bash
npm install /path/to/JobAI/portal/packages/core /path/to/JobAI/portal/packages/react
```

API route, `app/api/jobai/[...path]/route.ts`:

```ts
import { createJobAIHandler } from "@jobai/portal-core"

export const runtime = "nodejs"          // needs the filesystem
export const dynamic = "force-dynamic"

const handler = createJobAIHandler({
  root: process.env.JOBAI_ROOT!,          // absolute path of the JobAI folder
  basePath: "/api/jobai",
  token: process.env.JOBAI_TOKEN,         // optional: required on writes
  gmail: process.env.GOOGLE_CLIENT_ID ? {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    redirectUri: "http://localhost:3000/api/jobai/gmail/callback",
  } : undefined,
})

export { handler as GET, handler as POST }
```

Page, `app/admin/postulaciones/page.tsx`:

```tsx
import { JobAIPortal } from "jobai-portal-react"

export default function Page() {
  return <JobAIPortal apiBase="/api/jobai" showHeader={false} />
}
```

Put the route behind your panel's own authentication: the handler trusts whoever
reaches it. If you set `token`, pass it to the component (`token=...`) only from a
page that is already authenticated. Building blocks are exported too
(`ApplicationsTable`, `Dashboard`, `ApplicationDrawer`, `JobAIClient`) if you want
your own layout.

## Database (optional): JOBAI_* tables

The files stay the source of truth (Claude writes them); the database is a
read model for your own dashboards, reports or other apps.

```ts
import { Pool } from "pg"
import { createJobAIHandler } from "@jobai/portal-core"
import { createSqlSink, fromPg, migrate } from "@jobai/portal-db"

const db = fromPg(new Pool({ connectionString: process.env.DATABASE_URL }))
await migrate(db)                       // idempotent; options: { prefix: "JOBAI_" }

const handler = createJobAIHandler({ root: process.env.JOBAI_ROOT!, basePath: "/api/jobai", sink: createSqlSink(db) })
```

Adapters: `fromPg` (node-postgres), `fromMssql` (mssql), `fromMysql` (mysql2),
`fromBunSql` (Bun's Postgres client), `fromSqlite` (bun:sqlite / better-sqlite3).
Anything else (Prisma, Drizzle, Knex): implement `SqlExecutor`, one `query(sql,
params)` method plus an optional `transaction(fn)`.

| Table | Content |
|---|---|
| `JOBAI_MIGRATIONS` | applied schema versions with checksums |
| `JOBAI_APPLICATIONS` | one row per tracker row; key = normalised company + role |
| `JOBAI_STATUS_HISTORY` | every status change, with origin (`portal`, `gmail`, `sync`) and note |
| `JOBAI_JOBS` | the `/scrape` pipeline |
| `JOBAI_PREFERENCES` | the preferences document (JSON) |
| `JOBAI_FX_RATES` | one USD/COP rate per day |

Every portal write is mirrored right after it reaches the files; **POST
`/sync`** (or the *Sincronizar BD* button) pushes everything. A sync reads only
keys and row hashes, writes only changed rows, in one transaction. If the
database is down the portal keeps working on files and returns `mirrorError`.

Standalone server: set `JOBAI_DATABASE_URL` (`postgres://...` or
`sqlite:./jobai.sqlite`) and optionally `JOBAI_DB_PREFIX` in `portal/.env`; it
migrates and syncs on start. From a terminal: `bun run db:migrate`,
`bun run db:sync` (e.g. after the daily routine).

## Pick only the pieces you need

Every package and component works alone. `<JobAIPortal tabs={["applications",
"preferences"]} labels={{ applications: "Jobs" }} />` shows a subset, or mount
the pieces directly in your own layout: `Dashboard`, `ApplicationsTable`,
`ApplicationDrawer`, `Pipeline`, `Mail`, `PreferencesForm`, `ProfileFiles`, each
taking a `JobAIClient`. Styles are scoped under `.jobai` and use CSS variables
(`--accent`, `--ink`, `--line`...) you can override.

## Preferences

The **Preferencias** tab edits `preferences.json` at the JobAI root: salary floor and
target (COP, with a COP/USD rate for dollar postings), contract rules and the
contractor threshold, work mode and office days, roles, preferred and excluded
sectors, excluded companies, English level, the freelance track and the daily
routine. `/rank`, `/apply`, the fit evaluation and the daily routine read this file
first, and its values override the prose in `CLAUDE.md`. Every save is validated,
refuses to overwrite a newer save, and appends the previous version to
`preferences.history.jsonl`. API: `GET /preferences`, `PUT /preferences`.

## Gmail (read-only)

1. In Google Cloud Console create a project, enable the **Gmail API**, configure
   the OAuth consent screen (External, add your own address as a test user) and
   create an **OAuth client ID** of type *Web application* with the redirect URI
   your handler uses: `http://127.0.0.1:4317/api/jobai/gmail/callback` for the
   standalone server, or your panel's URL.
2. Put the client in `portal/.env` (git-ignored) for the standalone server:
   ```
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```
3. In the portal, **Correo -> Conectar Gmail**. The scope is `gmail.readonly`;
   tokens are stored in `portal/.secrets/gmail-accounts.json` (git-ignored). To check
   more than one mailbox, press **Agregar otra cuenta** and pick it in Google's account
   chooser; **Revisar correo** scans every connected mailbox. Each extra address must
   also be a test user on the OAuth consent screen while the app is in testing.

**Revisar correo** searches new mail from tracked companies and ATS senders,
classifies it (acknowledgement, assessment, interview, offer, rejection; English
and Spanish) and lists **proposals** with the email and the phrase that triggered
them. Nothing touches the tracker until you press **Aprobar**. It never proposes
`hired` or `offer_declined`, and a reply about an already-closed application shows
as a conflict for you to resolve. Sync state is shared with `/gmail-sync`
(`gmail_sync/state.json`), so the two never process the same message twice.

## Assisted apply

Open an application -> **Aplicar**: the portal gives you the posting link, the CV
and cover-letter PDFs and an instruction for Claude. **Aplicar con Claude** (Windows,
standalone server) opens a new PowerShell window running `claude --chrome --model haiku` on that
instruction (saved in `portal/.launcher/`); you can still copy it by hand instead.
Claude in Chrome must be connected in Google Chrome. Claude in
Chrome fills the form in your own browser and stops before submitting; you press
submit, then **Marcar como enviada** moves the row from `drafted` to `applied`
with today's date.

## New postings and block actions

**Vacantes nuevas** lists the `/scrape` postings that are not in the tracker yet,
best rank score first. **Pasar a seguimiento** (selected) or **Pasar todas** appends
each one to `job_search_tracker.csv` as a `pending` row (rank score, link and veto
alerts included), removes it from that list and deletes extra pending copies of a
posting already tracked. With **Preparar CV y carta al pasarlas** (on by default) the
moved rows are also prepared.

**Postulaciones** is sorted by fit. Tick rows to act on them at once:

- **Preparar postulaciones** takes only rows that are `pending` or `drafted` and still
  miss a document (selecting everything costs nothing for finished rows), best fit
  first, up to *Máximo de vacantes a preparar por vez* (`apply.max_prepare`, default
  20). They are dealt round-robin to *Sesiones de Claude en paralelo*
  (`apply.workers`, 1-5, default 5): one minimized window per session, each running
  one fresh unattended `claude -p --permission-mode auto` (Sonnet) per posting.
  Each session writes only the missing documents and moves the row to `drafted`;
  a posting that does not qualify is deleted from the tracker with
  `server/drop-posting.ts` and marked skipped in `seen_jobs.json`, so it does not
  come back. A progress bar shows the percentage live and a chime (plus a desktop
  notification, if allowed) marks the end.
- **Aplicar con Claude** opens one Claude in Chrome session (Haiku) that fills every
  `drafted` row's form in its own tab without submitting (up to 15 per block).
- **Descartar** sets the `pending` rows to `discarded`; **Quitar duplicadas** deletes
  repeated pending rows (same posting id, or same company and role).

**Stale documents:** applications `applied` or `no_response` with no dated news for
more than *Borrar CV y carta tras días sin noticias* (`apply.stale_days`, default 30)
lose their tailored CV and cover letter (tex, PDF and build files; never templates).
The server does it at start and every 6 hours and adds a dated note to the row.

Pages update live: the provider polls `GET /changes` every 4 s and refetches when
the tracker, the scraped jobs or the Gmail proposals change on disk.

## Develop

```bash
bun run typecheck
bun run test           # core tests run on a temporary copy of the tracker
bun run build
```
