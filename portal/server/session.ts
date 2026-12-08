// On-demand sessions: a host page (your admin panel) starts the local server
// through the jobai:// protocol and hands it a fresh token; the server shuts
// itself down after a period without requests.

/** Session tokens: URL-safe, 32-128 chars. Anything else is refused, never passed to a shell. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/

/** `jobai://start?token=...` -> the token, or null when the URL is anything else. */
export function parseLaunchUrl(raw: string | undefined): string | null {
  if (!raw) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== "jobai:") return null
  // "jobai://start?..." parses with host "start"; some browsers hand over "jobai:start?...".
  const action = (url.host || url.pathname).replace(/^\/+|\/+$/g, "")
  if (action !== "start") return null
  const token = url.searchParams.get("token")
  return token && TOKEN_RE.test(token) ? token : null
}

/** Tracks the last request; `idle()` says whether the server has been unused for too long. */
export class IdleTimer {
  private last: number
  constructor(
    private readonly limitMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.last = now()
  }
  touch() {
    this.last = this.now()
  }
  idleFor() {
    return this.now() - this.last
  }
  idle() {
    return this.limitMs > 0 && this.idleFor() >= this.limitMs
  }
}

export function idleMinutes(value: string | undefined, fallback = 20): number {
  const n = Number(value)
  return Number.isFinite(n) && n >= 1 && n <= 24 * 60 ? Math.floor(n) : fallback
}
