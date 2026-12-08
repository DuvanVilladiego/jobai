import { describe, expect, test } from "bun:test"
import { corsHeaders, parseOrigins, withCors } from "./cors.ts"

describe("parseOrigins", () => {
  test("keeps exact origins and drops paths, junk and other schemes", () => {
    expect(parseOrigins(" https://example.dev/ , http://localhost:3000,https://x.dev/admin, javascript:alert(1), ,ftp://a.b")).toEqual([
      "https://example.dev",
      "http://localhost:3000",
    ])
    expect(parseOrigins(undefined)).toEqual([])
  })
})

describe("corsHeaders", () => {
  test("only for listed origins", () => {
    expect(corsHeaders("https://example.dev", ["https://example.dev"])?.["Access-Control-Allow-Origin"]).toBe("https://example.dev")
    expect(corsHeaders("https://evil.dev", ["https://example.dev"])).toBeNull()
    expect(corsHeaders(null, ["https://example.dev"])).toBeNull()
  })
})

describe("withCors", () => {
  const app = withCors(["https://example.dev"], () => Response.json({ ok: true }))
  test("preflight from an allowed origin", async () => {
    const r = await app(new Request("http://127.0.0.1:4317/api/jobai/x", { method: "OPTIONS", headers: { Origin: "https://example.dev" } }))
    expect(r.status).toBe(204)
    expect(r.headers.get("access-control-allow-headers")).toContain("X-JobAI-Token")
    expect(r.headers.get("access-control-allow-private-network")).toBe("true")
  })
  test("preflight from another origin is refused", async () => {
    const r = await app(new Request("http://127.0.0.1:4317/api/jobai/x", { method: "OPTIONS", headers: { Origin: "https://evil.dev" } }))
    expect(r.status).toBe(403)
    expect(r.headers.get("access-control-allow-origin")).toBeNull()
  })
  test("responses carry headers only for allowed origins", async () => {
    const ok = await app(new Request("http://127.0.0.1:4317/x", { headers: { Origin: "https://example.dev" } }))
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://example.dev")
    expect(await ok.json()).toEqual({ ok: true })
    const other = await app(new Request("http://127.0.0.1:4317/x", { headers: { Origin: "https://evil.dev" } }))
    expect(other.headers.get("access-control-allow-origin")).toBeNull()
  })
})
