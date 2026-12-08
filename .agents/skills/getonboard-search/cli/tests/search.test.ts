import { describe, expect, test } from "bun:test"
import { runCLI, parseJSON } from "./helpers"
import { companySlugFromPage, idFromRef, locationMatches, type Job } from "../src/helpers"

const job = (remoteModality: string, countries: string[] = [], regions: string[] = []): Job => ({
  id: "x", title: "t", company: "c", location: null, date: null, url: "u",
  remoteModality, salaryUsdMonth: null, countries, regions, lang: "en",
})

describe("location filter (colombia mode)", () => {
  test("remote from anywhere passes", () => expect(locationMatches(job("fully_remote"), "colombia")).toBe(true))
  test("remote limited to a list with Colombia passes", () =>
    expect(locationMatches(job("remote_local", ["Chile", "Colombia"]), "colombia")).toBe(true))
  test("remote limited to South America passes", () =>
    expect(locationMatches(job("remote_local", ["Chile"], ["Sudamérica"]), "colombia")).toBe(true))
  test("remote limited to Chile fails", () => expect(locationMatches(job("remote_local", ["Chile"]), "colombia")).toBe(false))
  test("remote limited to Central America fails", () =>
    expect(locationMatches(job("remote_local", ["México"], ["Centroamérica"]), "colombia")).toBe(false))
  test("hybrid in Colombia passes, hybrid in Chile fails", () => {
    expect(locationMatches(job("hybrid", ["Colombia"]), "colombia")).toBe(true)
    expect(locationMatches(job("hybrid", ["Chile"]), "colombia")).toBe(false)
  })
  test("any keeps everything", () => expect(locationMatches(job("no_remote", ["Chile"]), "any")).toBe(true))
})

describe("references", () => {
  test("id and URL", () => {
    expect(idFromRef("backend-engineer-acme-remote")).toBe("backend-engineer-acme-remote")
    expect(idFromRef("https://www.getonbrd.com/jobs/programming/backend-engineer-acme-remote")).toBe("backend-engineer-acme-remote")
    expect(idFromRef("https://evil.example/jobs/x")).toBeNull()
  })
  test("company slug from page", () => {
    const html = '<div itemprop="hiringOrganization" itemscope><a href="/companies/acme-inc"><img></a></div>'
    expect(companySlugFromPage(html)).toBe("acme-inc")
  })
})

describe("CLI contract", () => {
  test("live search returns results", async () => {
    const r = await runCLI(["search", "-q", "java", "-l", "any", "--limit", "3"])
    const out = parseJSON<{ results: Job[] }>(r)
    expect(out.results.length).toBeGreaterThan(0)
    for (const j of out.results) {
      expect(j.id).toBeTruthy()
      expect(j.title).toBeTruthy()
      expect(j.url).toStartWith("https://www.getonbrd.com/")
    }
  })
  test("missing query exits 1", async () => {
    const r = await runCLI(["search"])
    expect(r.exitCode).toBe(1)
    expect(JSON.parse(r.stderr).code).toBe("NO_QUERY")
  })
  test("unknown flag exits 1", async () => {
    const r = await runCLI(["search", "-q", "java", "--bogus", "1"])
    expect(r.exitCode).toBe(1)
    expect(JSON.parse(r.stderr).code).toBe("UNKNOWN_FLAG")
  })
})
