import type { Dialect, SqlExecutor } from "./executor.js"

export const DEFAULT_PREFIX = "JOBAI_"

export interface D {
  dialect: Dialect
  /** Quoted table name with the prefix: "JOBAI_APPLICATIONS". */
  t(name: string): string
  /** Quoted column / index name. */
  c(name: string): string
  /** Placeholder for the n-th parameter (1-based). */
  p(n: number): string
  text: string
  str(n: number): string
  int: string
  dec: string
  ts: string
  identity: string
  /** Value to bind for a timestamp column. */
  now(): unknown
}

export function dialectFor(ex: SqlExecutor, prefix = DEFAULT_PREFIX): D {
  if (!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(prefix)) throw new Error(`invalid table prefix "${prefix}": letters, digits and _ only`)
  const d = ex.dialect
  const q = d === "mysql" ? (s: string) => `\`${s}\`` : d === "mssql" ? (s: string) => `[${s}]` : (s: string) => `"${s}"`
  return {
    dialect: d,
    t: (name) => q(`${prefix}${name}`),
    c: q,
    p: (n) => (d === "postgres" ? `$${n}` : d === "mssql" ? `@p${n}` : "?"),
    text: d === "mssql" ? "NVARCHAR(MAX)" : "TEXT",
    str: (n) => (d === "mssql" ? `NVARCHAR(${n})` : d === "sqlite" ? "TEXT" : `VARCHAR(${n})`),
    int: "INTEGER",
    dec: d === "sqlite" ? "REAL" : "DECIMAL(12,4)",
    ts: d === "postgres" ? "TIMESTAMPTZ" : d === "mssql" ? "DATETIMEOFFSET" : d === "mysql" ? "DATETIME(3)" : "TEXT",
    identity:
      d === "postgres" ? "BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY"
      : d === "mssql" ? "BIGINT IDENTITY(1,1) PRIMARY KEY"
      : d === "mysql" ? "BIGINT AUTO_INCREMENT PRIMARY KEY"
      : "INTEGER PRIMARY KEY AUTOINCREMENT",
    now: () => (d === "sqlite" ? new Date().toISOString() : new Date()),
  }
}

/** Build "a = $1, b = $2" / "?" lists for a dialect. */
export function placeholders(d: D, count: number, start = 1): string {
  return Array.from({ length: count }, (_, i) => d.p(start + i)).join(", ")
}
