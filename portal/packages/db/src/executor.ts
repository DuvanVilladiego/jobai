// Bring-your-own-connection: the library never opens a database connection and
// ships no driver. Wrap the client your platform already has (pool, Prisma,
// Drizzle, Bun.sql...) in a SqlExecutor. The adapters below are structural:
// they accept anything with the right shape, so no driver package is imported.

export type Dialect = "postgres" | "mssql" | "mysql" | "sqlite"

export interface SqlExecutor {
  dialect: Dialect
  /** Run one statement. `sql` already uses the dialect's placeholders ($1, @p1, ?). Returns rows (empty for writes). */
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
  /** Optional: run `fn` on one connection inside a transaction. Without it, statements run one by one. */
  transaction?<R>(fn: (tx: SqlExecutor) => Promise<R>): Promise<R>
}

type Rows = Record<string, unknown>[]

/** node-postgres (`pg`) Pool or Client. */
export function fromPg(pool: {
  query(text: string, values?: unknown[]): Promise<{ rows: Rows }>
  connect?(): Promise<{ query(text: string, values?: unknown[]): Promise<{ rows: Rows }>; release(): void }>
}): SqlExecutor {
  const ex: SqlExecutor = {
    dialect: "postgres",
    query: async (sql, params = []) => (await pool.query(sql, params)).rows as any,
  }
  if (pool.connect) {
    ex.transaction = async (fn) => {
      const c = await pool.connect!()
      const tx: SqlExecutor = { dialect: "postgres", query: async (sql, params = []) => (await c.query(sql, params)).rows as any }
      try {
        await c.query("BEGIN")
        const r = await fn(tx)
        await c.query("COMMIT")
        return r
      } catch (e) {
        await c.query("ROLLBACK").catch(() => undefined)
        throw e
      } finally {
        c.release()
      }
    }
  }
  return ex
}

/** `mssql` ConnectionPool (SQL Server). Parameters are bound as @p1, @p2, ... */
export function fromMssql(pool: {
  request(): { input(name: string, value: unknown): unknown; query(sql: string): Promise<{ recordset?: Rows }> }
  transaction?(): {
    begin(): Promise<unknown>
    commit(): Promise<unknown>
    rollback(): Promise<unknown>
    request(): { input(name: string, value: unknown): unknown; query(sql: string): Promise<{ recordset?: Rows }> }
  }
}): SqlExecutor {
  const run = (req: () => { input(n: string, v: unknown): unknown; query(s: string): Promise<{ recordset?: Rows }> }) =>
    async (sql: string, params: unknown[] = []) => {
      const r = req()
      params.forEach((v, i) => r.input(`p${i + 1}`, v))
      return ((await r.query(sql)).recordset ?? []) as any
    }
  const ex: SqlExecutor = { dialect: "mssql", query: run(() => pool.request()) }
  if (pool.transaction) {
    ex.transaction = async (fn) => {
      const t = pool.transaction!()
      await t.begin()
      try {
        const r = await fn({ dialect: "mssql", query: run(() => t.request()) })
        await t.commit()
        return r
      } catch (e) {
        await t.rollback().catch(() => undefined)
        throw e
      }
    }
  }
  return ex
}

/** `mysql2/promise` Pool. MySQL commits DDL implicitly, so migrations are not atomic there. */
export function fromMysql(pool: {
  query(sql: string, values?: unknown[]): Promise<[unknown, unknown]>
  getConnection?(): Promise<{ query(sql: string, values?: unknown[]): Promise<[unknown, unknown]>; beginTransaction(): Promise<void>; commit(): Promise<void>; rollback(): Promise<void>; release(): void }>
}): SqlExecutor {
  const rows = (r: [unknown, unknown]) => (Array.isArray(r[0]) ? (r[0] as any) : [])
  const ex: SqlExecutor = { dialect: "mysql", query: async (sql, params = []) => rows(await pool.query(sql, params)) }
  if (pool.getConnection) {
    ex.transaction = async (fn) => {
      const c = await pool.getConnection!()
      try {
        await c.beginTransaction()
        const r = await fn({ dialect: "mysql", query: async (sql, params = []) => rows(await c.query(sql, params)) })
        await c.commit()
        return r
      } catch (e) {
        await c.rollback().catch(() => undefined)
        throw e
      } finally {
        c.release()
      }
    }
  }
  return ex
}

/** Bun's built-in Postgres client (`new SQL(url)` / `Bun.sql`). */
export function fromBunSql(sql: {
  unsafe(text: string, params?: unknown[]): Promise<unknown>
  begin?<R>(fn: (tx: { unsafe(text: string, params?: unknown[]): Promise<unknown> }) => Promise<R>): Promise<R>
}): SqlExecutor {
  const wrap = (s: { unsafe(text: string, params?: unknown[]): Promise<unknown> }): SqlExecutor["query"] =>
    async (text, params = []) => {
      const r = await s.unsafe(text, params)
      return (Array.isArray(r) ? [...r] : []) as any
    }
  const ex: SqlExecutor = { dialect: "postgres", query: wrap(sql) }
  if (sql.begin) ex.transaction = (fn) => sql.begin!((tx) => fn({ dialect: "postgres", query: wrap(tx) }))
  return ex
}

/** SQLite through `bun:sqlite` or `better-sqlite3` (synchronous APIs). Handy for local use and tests. */
export function fromSqlite(db: { prepare(sql: string): { all(...params: unknown[]): unknown[] }; exec(sql: string): unknown }): SqlExecutor {
  const ex: SqlExecutor = {
    dialect: "sqlite",
    query: async (sql, params = []) => db.prepare(sql).all(...(params as any[])) as any,
  }
  ex.transaction = async (fn) => {
    db.exec("BEGIN")
    try {
      const r = await fn(ex)
      db.exec("COMMIT")
      return r
    } catch (e) {
      db.exec("ROLLBACK")
      throw e
    }
  }
  return ex
}
