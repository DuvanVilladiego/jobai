// Database connection for the standalone server and the db CLI, from env:
//   JOBAI_DATABASE_URL   postgres://user:pass@host:5432/db   (Bun's built-in client)
//                        sqlite:./jobai.sqlite                 (bun:sqlite, local file)
//   JOBAI_DB_PREFIX      table prefix, default JOBAI_
// SQL Server or MySQL: embed the library in your own app and pass fromMssql /
// fromMysql with your pool; this helper only covers the zero-dependency drivers.

import { createSqlSink, fromBunSql, fromSqlite, migrate, type SqlExecutor } from "../packages/db/src/index.ts"

export interface DbSetup {
  ex: SqlExecutor
  prefix: string
  label: string
  close(): Promise<void>
}

export async function openDatabase(env = process.env): Promise<DbSetup | null> {
  const url = env.JOBAI_DATABASE_URL?.trim()
  if (!url) return null
  const prefix = env.JOBAI_DB_PREFIX?.trim() || "JOBAI_"
  if (/^postgres(ql)?:\/\//i.test(url)) {
    const { SQL } = await import("bun")
    const sql = new SQL(url, { max: 4, idleTimeout: 30 })
    return { ex: fromBunSql(sql as any), prefix, label: `postgres ${new URL(url).host}`, close: () => sql.close() }
  }
  if (url.startsWith("sqlite:")) {
    const { Database } = await import("bun:sqlite")
    const file = url.slice("sqlite:".length) || "jobai.sqlite"
    const db = new Database(file, { create: true })
    db.exec("PRAGMA journal_mode = WAL")
    return { ex: fromSqlite(db), prefix, label: `sqlite ${file}`, close: async () => db.close() }
  }
  throw new Error("JOBAI_DATABASE_URL must start with postgres:// or sqlite:")
}

export async function sinkFor(db: DbSetup | null) {
  if (!db) return undefined
  await migrate(db.ex, { prefix: db.prefix })
  return createSqlSink(db.ex, { prefix: db.prefix })
}
