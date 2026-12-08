import { describe, expect, test } from "bun:test"
import { runCLI, parseJSON } from "./helpers"
import { locationMatches, parseRef, queryMatches, type Job } from "../src/helpers"

const job = (title: string, department: string | null = null): Job => ({
  id: "x", title, company: "C", location: null, date: null, url: "u", ats: "lever", sector: "infra", department,
})

describe("location filter (latam mode)", () => {
  test.each([
    ["Remote - Colombia", true],
    ["Remote - Brazil; Remote - Colombia", true],
    ["Home Based - Americas", true],
    ["NAMER and LatAm", true],
    ["Home based - Worldwide", true],
    ["Remote", true],
    ["Remote - US", false],
    ["Remote - United Kingdom", false],
    ["Germany (remote)", false],
    [null, false],
  ])("%p -> %p", (loc, ok) => expect(locationMatches(loc as string | null, "latam")).toBe(ok as boolean))
  test("any keeps everything", () => expect(locationMatches("Remote - US", "any")).toBe(true))
  test("free text is a substring match", () => expect(locationMatches("Remote - Mexico", "mexico")).toBe(true))
})

describe("query filter", () => {
  test("OR alternatives, AND words", () => {
    expect(queryMatches(job("Senior Software Engineer, Payments"), "java|software engineer")).toBe(true)
    expect(queryMatches(job("Account Executive"), "java|software engineer")).toBe(false)
    expect(queryMatches(job("Engineer", "Backend Platform"), "backend")).toBe(true)
  })
})

describe("detail reference parsing", () => {
  test("ids and URLs", () => {
    expect(parseRef("greenhouse:acme:1234567")).toEqual({ ats: "greenhouse", slug: "acme", jobId: "1234567" })
    expect(parseRef("https://job-boards.greenhouse.io/acme/jobs/1234567?gh_src=x")).toEqual({ ats: "greenhouse", slug: "acme", jobId: "1234567" })
    expect(parseRef("https://jobs.lever.co/acme/00000000-0000-4000-8000-000000000000")?.ats).toBe("lever")
    expect(parseRef("https://jobs.ashbyhq.com/clickhouse/2d3f9ad1-4471-4bf6-a13f-8a5636cacbc2")?.slug).toBe("clickhouse")
    expect(parseRef("https://evil-greenhouse.io/x/jobs/1")).toBeNull()
    expect(parseRef("not a ref")).toBeNull()
  })
})

describe("CLI contract", () => {
  test("live search on a Lever board returns results", async () => {
    const r = await runCLI(["search", "--company", "yuno", "-l", "any", "--limit", "3"])
    const out = parseJSON<{ meta: { count: number }; results: Job[] }>(r)
    expect(out.results.length).toBeGreaterThan(0)
    for (const j of out.results) {
      expect(j.id).toBeTruthy()
      expect(j.title).toBeTruthy()
      expect(j.url).toStartWith("https://")
    }
  })
  test("unknown flag exits 1 with JSON error", async () => {
    const r = await runCLI(["search", "--bogus", "1"])
    expect(r.exitCode).toBe(1)
    expect(JSON.parse(r.stderr).code).toBe("UNKNOWN_FLAG")
  })
  test("detail without id exits 1", async () => {
    const r = await runCLI(["detail"])
    expect(r.exitCode).toBe(1)
    expect(JSON.parse(r.stderr).code).toBe("NO_ID")
  })
})
