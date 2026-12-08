// CORS for hosts that embed <jobai-portal> from another origin (for example an
// admin panel at https://example.dev loading the element from 127.0.0.1).
// Only origins listed in JOBAI_ALLOWED_ORIGINS get CORS headers: every other
// site still cannot read the API from a browser, and writes keep the handler's
// own guards (allowed Origin plus X-JobAI-Token when a token is set).

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter((s) => {
      try {
        const u = new URL(s)
        return (u.protocol === "https:" || u.protocol === "http:") && u.origin === s
      } catch {
        return false
      }
    })
}

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> | null {
  if (!origin || !allowed.includes(origin)) return null
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Accept, Content-Type, X-JobAI-Token",
    // Chrome's Private/Local Network Access: a public page reaching 127.0.0.1.
    "Access-Control-Allow-Private-Network": "true",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  }
}

/** Answer preflights and add CORS headers to responses for allowed cross-origin hosts. */
export function withCors(allowed: string[], next: (req: Request) => Response | Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const cors = corsHeaders(req.headers.get("origin"), allowed)
    if (req.method === "OPTIONS") return new Response(null, { status: cors ? 204 : 403, headers: cors ?? {} })
    const res = await next(req)
    if (!cors) return res
    const out = new Response(res.body, res)
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v)
    return out
  }
}
