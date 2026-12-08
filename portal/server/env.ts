import { existsSync, readFileSync } from "node:fs"

/** Minimal .env loader: KEY=value lines; real environment variables win. */
export function loadEnv(file: string): void {
  if (!existsSync(file)) return
  for (const line of readFileSync(file, "utf-8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
}
