// Windows runs this for jobai:// links (registered by `bun run launcher:install`).
// The admin panel opens `jobai://start?token=<fresh random token>`:
//   - server not running -> start it in the background, hidden, with that token. It
//     stays on until it is closed or the computer shuts down; the panel checks every
//     20 minutes that it is still up. JOBAI_IDLE_SHUTDOWN=true in portal/.env brings
//     back the old shutdown after JOBAI_IDLE_MINUTES without requests (--idle);
//   - server running     -> hand it the new token through the local control key, so
//     a page that lost its token (new tab, reload) can reconnect.
// The URL is validated before anything else: only `start` with a URL-safe token of
// 32-128 characters is accepted, and nothing from it ever reaches a shell.

import { spawn, spawnSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, openSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { loadEnv } from "./env.ts"
import { parseLaunchUrl } from "./session.ts"

const portal = resolve(import.meta.dir, "..")
const logDir = join(portal, ".logs")
mkdirSync(logDir, { recursive: true })
const log = (msg: string) => {
  try {
    appendFileSync(join(logDir, "launcher.log"), `${new Date().toISOString()} ${msg}\n`)
  } catch {}
}

const token = parseLaunchUrl(process.argv[2])
if (!token) {
  log("refused: not a jobai://start link with a valid token")
  process.exit(1)
}

loadEnv(join(portal, ".env"))
const port = Number(process.env.JOBAI_PORT ?? 4317)
const base = `http://127.0.0.1:${port}`

const running = await fetch(`${base}/api/jobai/health`, { signal: AbortSignal.timeout(1500) })
  .then((r) => r.ok)
  .catch(() => false)

if (running) {
  const keyFile = join(portal, ".secrets", "control.key")
  const key = existsSync(keyFile) ? readFileSync(keyFile, "utf-8").trim() : ""
  const r = await fetch(`${base}/__control/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-JobAI-Control": key },
    body: JSON.stringify({ token }),
  }).catch(() => null)
  log(r?.ok ? "server already running: session token rotated" : `server running but token rotation failed (${r?.status ?? "no response"})`)
  process.exit(r?.ok ? 0 : 1)
}

// Fresh bundles every start, so the page always gets the current portal.
for (const script of ["build:app", "build:element"]) {
  const b = spawnSync(process.execPath, ["run", script], { cwd: portal, windowsHide: true, encoding: "utf-8" })
  if (b.status !== 0) log(`${script} failed: ${(b.stderr || b.stdout || "").slice(0, 300)}`)
}

const idleShutdown = /^(1|true|yes)$/i.test(process.env.JOBAI_IDLE_SHUTDOWN ?? "")
const out = openSync(join(logDir, "server.log"), "a")
const child = spawn(process.execPath, ["run", "server/server.ts", ...(idleShutdown ? ["--idle"] : [])], {
  cwd: portal,
  env: { ...process.env, JOBAI_TOKEN: token },
  detached: true,
  stdio: ["ignore", out, out],
  windowsHide: true,
})
child.unref()
log(`server started on ${base} (pid ${child.pid})${idleShutdown ? ", idle shutdown on" : ""}`)
process.exit(0)
