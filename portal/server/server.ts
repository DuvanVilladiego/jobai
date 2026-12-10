// Local JobAI portal: serves the API from @jobai/portal-core and a standalone
// page built from jobai-portal-react. Listens on 127.0.0.1 only.
//
//   bun run portal/server/server.ts            (from the JobAI folder)
//   bun run portal/server/server.ts --idle     shut down after JOBAI_IDLE_MINUTES without requests
//                                              (the jobai:// launcher adds it only with JOBAI_IDLE_SHUTDOWN=true)
//
// Optional settings, read from portal/.env (git-ignored):
//   JOBAI_PORT=4317
//   JOBAI_TOKEN=<random string>           required on writes when set (the launcher sets a fresh one per session)
//   JOBAI_APPLY_MODEL=haiku               model for "Aplicar con Claude" (default haiku)
//   JOBAI_DRAFT_MODEL=sonnet              model for "Preparar postulación" on pending rows (default sonnet)
//   JOBAI_QUEUE_PERMISSION_MODE=auto      permission mode of the unattended "Preparar" queue sessions (auto|acceptEdits|dontAsk|manual)
//   GOOGLE_CLIENT_ID=...                  Gmail OAuth client (type Web application, redirect URI registered)
//   GOOGLE_CLIENT_SECRET=...
//   JOBAI_DATABASE_URL=postgres://... | sqlite:./jobai.sqlite   optional mirror (JOBAI_* tables)
//   JOBAI_DB_PREFIX=JOBAI_
//   JOBAI_ALLOWED_ORIGINS=https://your-panel.dev,http://localhost:3000
//                                         hosts that embed <jobai-portal> (served at /jobai-portal.js)
//   JOBAI_IDLE_SHUTDOWN=true              launcher: start with --idle (off by default: the server stays on)
//   JOBAI_IDLE_MINUTES=20                 with --idle: minutes without requests before shutting down

import { randomBytes, timingSafeEqual } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { createJobAIHandler } from "../packages/core/src/index.ts"
import { createClaudeLauncher } from "./claude-launch.ts"
import { parseOrigins, withCors } from "./cors.ts"
import { openDatabase, sinkFor } from "./database.ts"
import { loadEnv } from "./env.ts"
import { IdleTimer, idleMinutes, TOKEN_RE } from "./session.ts"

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

// Session token: from the environment, and replaceable at runtime by the local
// launcher (POST /__control/token with the control key written below).
let sessionToken: string | undefined = process.env.JOBAI_TOKEN || undefined
const secretsDir = join(root, "portal", ".secrets")
const controlFile = join(secretsDir, "control.key")
const controlKey = randomBytes(32).toString("hex")
mkdirSync(secretsDir, { recursive: true })
writeFileSync(controlFile, controlKey, { mode: 0o600 })

const idleMode = process.argv.includes("--idle")
const idleLimit = idleMinutes(process.env.JOBAI_IDLE_MINUTES)
const idle = new IdleTimer(idleMode ? idleLimit * 60_000 : 0)

const api = createJobAIHandler({
  root,
  basePath,
  token: () => sessionToken,
  allowedOrigins: [origin, `http://localhost:${port}`, ...embedOrigins],
  sink,
  launchClaude: createClaudeLauncher(join(import.meta.dir, "..", ".launcher")),
  gmail:
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, redirectUri: `${origin}${basePath}/gmail/callback` }
      : undefined,
})

const pub = join(import.meta.dir, "public")
const page = () => readFileSync(join(pub, "index.html"), "utf-8").replace("__JOBAI_TOKEN__", JSON.stringify(sessionToken ?? ""))

const script = (name: string) =>
  new Response(Bun.file(join(pub, name)), { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" } })

const noStore = { "Cache-Control": "no-store" }

const sameSecret = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Token rotation, for the launcher only: no browser Origin, local control key. */
async function control(req: Request): Promise<Response> {
  if (req.method !== "POST" || req.headers.get("origin")) return new Response(null, { status: 403 })
  if (!sameSecret(req.headers.get("x-jobai-control") ?? "", controlKey)) return new Response(null, { status: 403 })
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null
  if (typeof body?.token !== "string" || !TOKEN_RE.test(body.token)) return new Response(null, { status: 400 })
  sessionToken = body.token
  console.log(`${new Date().toISOString()} session token rotated by the launcher`)
  return new Response(null, { status: 204 })
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch: withCors(embedOrigins, (req) => {
    const url = new URL(req.url)
    if (url.pathname === "/__control/token") return control(req)
    idle.touch()
    if (url.pathname === `${basePath}/health`) {
      const tokenValid = !sessionToken || req.headers.get("x-jobai-token") === sessionToken
      return Response.json({ ok: true, tokenValid, idleMinutes: idleMode ? idleLimit : null }, { headers: noStore })
    }
    if (url.pathname.startsWith(basePath)) return api(req)
    if (url.pathname === "/app.js" && existsSync(join(pub, "app.js"))) return script("app.js")
    if (url.pathname === "/jobai-portal.js" && existsSync(join(pub, "jobai-portal.js"))) return script("jobai-portal.js")
    if (url.pathname === "/") return new Response(page(), { headers: { "Content-Type": "text/html; charset=utf-8" } })
    return new Response("Not found", { status: 404 })
  }),
})

function shutdown(reason: string) {
  console.log(`${new Date().toISOString()} shutting down: ${reason}`)
  rmSync(controlFile, { force: true })
  server.stop(true)
  process.exit(0)
}
process.on("SIGINT", () => shutdown("interrupted"))
process.on("SIGTERM", () => shutdown("terminated"))
// A Gmail scan running in the background keeps the server up until it finishes.
if (idleMode) setInterval(() => idle.idle() && !api.busy() && shutdown(`no requests for ${idleLimit} minutes`), 30_000)

console.log(`JobAI portal: ${origin}${sink && db ? ` · mirroring to ${db.label} (${db.prefix}*)` : ""}`)
if (embedOrigins.length) console.log(`<jobai-portal> embeddable from: ${embedOrigins.join(", ")}`)
if (idleMode) console.log(`idle shutdown after ${idleLimit} minutes without requests`)
if (sink) {
  // Initial full push in the background, so the page is available immediately.
  const headers: Record<string, string> = sessionToken ? { "X-JobAI-Token": sessionToken } : {}
  api(new Request(`${origin}${basePath}/sync`, { method: "POST", headers }))
    .then(async (r) => (r.ok ? null : console.error("initial database sync failed:", ((await r.json()) as { error?: string }).error)))
    .catch((e) => console.error("initial database sync failed:", e))
}
