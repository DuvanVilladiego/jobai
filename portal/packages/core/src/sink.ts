// Optional mirror target for every write the portal makes (database, Notion,
// webhook, ...). Structural on purpose: @jobai/portal-db's createSqlSink fits,
// and so does any object with these optional methods. Files stay the source of
// truth: a failing sink never undoes or blocks the file write, it is reported.

import type { Application, PipelineJob } from "./data.js"
import type { FxRate } from "./fx.js"
import type { Preferences } from "./preferences.js"

export interface JobAISink {
  applications?(apps: Application[], meta?: { origin?: string; note?: string }): Promise<unknown>
  jobs?(jobs: PipelineJob[]): Promise<unknown>
  preferences?(p: Preferences): Promise<unknown>
  fxRate?(fx: FxRate): Promise<unknown>
}

/** Run a sink call; return an error message instead of throwing. */
export async function mirror(fn: (() => Promise<unknown>) | undefined): Promise<string | null> {
  if (!fn) return null
  try {
    await fn()
    return null
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}
