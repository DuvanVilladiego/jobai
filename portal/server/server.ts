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
//   JOBAI_ALLOWED_ORIGINS=https://your-panel.dev,http://localhost:3000
//                                         hosts that embed <jobai-portal> (served at /jobai-portal.js)

import { readFileSync, existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { createJobAIHandler } from "../packages/core/src/index.ts"
import { parseOrigins, withCors } from "./cors.ts"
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
// Hosts that load <jobai-portal> from another origin: they get CORS headers and may write.
const embedOrigins = parseOrigins(process.env.JOBAI_ALLOWED_ORIGINS)

const api = createJobAIHandler({
  root,
  basePath,
  token: process.env.JOBAI_TOKEN || undefined,
  allowedOrigins: [origin, `http://localhost:${port}`, ...embedOrigins],
  sink,
  gmail:
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, redirectUri: `${origin}${basePath}/gmail/callback` }
      : undefined,
})

const pub = join(import.meta.dir, "public")
const page = () =>
  readFileSync(join(pub, "index.html"), "utf-8").replace("__JOBAI_TOKEN__", JSON.stringify(process.env.JOBAI_TOKEN ?? ""))

const script = (name: string) =>
  new Response(Bun.file(join(pub, name)), { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" } })

Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch: withCors(embedOrigins, (req) => {
    const url = new URL(req.url)
    if (url.pathname.startsWith(basePath)) return api(req)
    if (url.pathname === "/app.js" && existsSync(join(pub, "app.js"))) return script("app.js")
    if (url.pathname === "/jobai-portal.js" && existsSync(join(pub, "jobai-portal.js"))) return script("jobai-portal.js")
    if (url.pathname === "/") return new Response(page(), { headers: { "Content-Type": "text/html; charset=utf-8" } })
    return new Response("Not found", { status: 404 })
  }),
})

console.log(`JobAI portal: ${origin}${sink && db ? ` · mirroring to ${db.label} (${db.prefix}*)` : ""}`)
if (embedOrigins.length) console.log(`<jobai-portal> embeddable from: ${embedOrigins.join(", ")}`)
if (sink) {
  // Initial full push in the background, so the page is available immediately.
  api(new Request(`${origin}${basePath}/sync`, { method: "POST" }))
    .then(async (r) => (r.ok ? null : console.error("initial database sync failed:", ((await r.json()) as { error?: string }).error)))
    .catch((e) => console.error("initial database sync failed:", e))
}
