// bun run portal/server/db.ts migrate | sync | status
// Uses JOBAI_DATABASE_URL / JOBAI_DB_PREFIX from the environment or portal/.env.
import { join, resolve } from "node:path"
import { MIGRATIONS, migrate } from "../packages/db/src/index.ts"
import { createJobAIHandler } from "../packages/core/src/index.ts"
import { loadEnv } from "./env.ts"
import { openDatabase, sinkFor } from "./database.ts"

const root = resolve(import.meta.dir, "..", "..")
loadEnv(join(root, "portal", ".env"))
const cmd = process.argv[2] ?? "status"
const db = await openDatabase()
if (!db) {
  console.error("JOBAI_DATABASE_URL is not set (portal/.env or environment)")
  process.exit(1)
}
try {
  if (cmd === "migrate" || cmd === "status") {
    const r = await migrate(db.ex, { prefix: db.prefix, ...(cmd === "status" ? {} : {}) })
    console.log(JSON.stringify({ database: db.label, prefix: db.prefix, applied: r.applied, current: r.current, latest: Math.max(...MIGRATIONS.map((m) => m.version)) }, null, 2))
  } else if (cmd === "sync") {
    const sink = await sinkFor(db)
    const h = createJobAIHandler({ root, basePath: "", sink })
    const res = await h(new Request("http://127.0.0.1/sync", { method: "POST" }))
    console.log(JSON.stringify({ database: db.label, ...(await res.json()) }, null, 2))
    if (!res.ok) process.exitCode = 1
  } else {
    console.error("usage: db.ts migrate | sync")
    process.exitCode = 1
  }
} finally {
  await db.close()
}
