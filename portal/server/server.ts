// Local JobAI portal: serves the API from @jobai/portal-core and a standalone
// page built from @jobai/portal-react. Listens on 127.0.0.1 only.
//
//   bun run portal/server/server.ts            (from the JobAI folder)
//
// Optional settings, read from portal/.env (git-ignored):
//   JOBAI_PORT=4317
//   JOBAI_TOKEN=<random string>           required on writes when set
//   GOOGLE_CLIENT_ID=...                  Gmail OAuth client (type Web application, redirect URI registered)
//   GOOGLE_CLIENT_SECRET=...
//   JOBAI_DATABASE_URL=postgres://... | sqlite:./jobai.sqlite   optional mirror (JOBAI_* tables)
//   JOBAI_DB_PREFIX=JOBAI_

import { readFileSync, existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { createJobAIHandler } from "../packages/core/src/index.ts"
import { openDatabase, sinkFor } from "./database.ts"
import { loadEnv } from "./env.ts"

const root = resolve(import.meta.dir, "..", "..")
loadEnv(join(root, "portal", ".env"))

// Optional database mirror: migrate on start, then mirror every write. A database
// that is down never stops the portal; it runs on files alone and says so.
const db = await openDatabase().catch((e) => (console.error(`database disabled: ${e.message}`), null))
const sink = await sinkFor(db).catch((e) => (console.error(`database disabled: ${e.message}`), undefined))

const port = Number(process.env.JOBAI_PORT ?? 4317)
const origin = `http://127.0.0.1:${port}`
const basePath = "/api/jobai"

const api = createJobAIHandler({
  root,
  basePath,
  token: process.env.JOBAI_TOKEN || undefined,
  allowedOrigins: [origin, `http://localhost:${port}`],
  sink,
  gmail:
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, redirectUri: `${origin}${basePath}/gmail/callback` }
      : undefined,
})

const pub = join(import.meta.dir, "public")
const page = () =>
  readFileSync(join(pub, "index.html"), "utf-8").replace("__JOBAI_TOKEN__", JSON.stringify(process.env.JOBAI_TOKEN ?? ""))

Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname.startsWith(basePath)) return api(req)
    if (url.pathname === "/app.js" && existsSync(join(pub, "app.js"))) {
      return new Response(Bun.file(join(pub, "app.js")), { headers: { "Content-Type": "text/javascript; charset=utf-8" } })
    }
    if (url.pathname === "/") return new Response(page(), { headers: { "Content-Type": "text/html; charset=utf-8" } })
    return new Response("Not found", { status: 404 })
  },
})

console.log(`JobAI portal: ${origin}${sink && db ? ` · mirroring to ${db.label} (${db.prefix}*)` : ""}`)
if (sink) {
  // Initial full push in the background, so the page is available immediately.
  api(new Request(`${origin}${basePath}/sync`, { method: "POST" }))
    .then(async (r) => (r.ok ? null : console.error("initial database sync failed:", ((await r.json()) as { error?: string }).error)))
    .catch((e) => console.error("initial database sync failed:", e))
}
