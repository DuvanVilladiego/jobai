import { describe, expect, test } from "bun:test"
import { runCLI, parseJSON } from "./helpers"
import { idFromRef, locationMatches, normalizeType, parseJob, toUsdMonth } from "../src/helpers"

describe("location filter", () => {
  test("worldwide passes", () => expect(locationMatches({ countries: [] }, "colombia")).toBe(true))
  test("list with Colombia passes", () => expect(locationMatches({ countries: ["Brazil", "Colombia"] }, "colombia")).toBe(true))
  test("list without Colombia fails", () => expect(locationMatches({ countries: ["Mexico", "Brazil"] }, "colombia")).toBe(false))
  test("any keeps everything", () => expect(locationMatches({ countries: ["Germany"] }, "any")).toBe(true))
  test("country text", () => expect(locationMatches({ countries: ["Mexico"] }, "mexico")).toBe(true))
})

describe("references", () => {
  test("id and URLs", () => {
    expect(idFromRef("acme/java-staff-software-developer")).toBe("acme/java-staff-software-developer")
    expect(idFromRef("https://himalayas.app/companies/acme/jobs/java-staff-software-developer?utm=x")).toBe("acme/java-staff-software-developer")
    expect(idFromRef("https://himalayas.app/es-419/companies/acme/jobs/java-dev")).toBe("acme/java-dev")
    expect(idFromRef("https://evil.example/companies/a/jobs/b")).toBeNull()
    expect(idFromRef("not an id")).toBeNull()
  })
})

describe("salary and type", () => {
  test("USD annual to monthly", () => expect(toUsdMonth(60000, "USD", "annual")).toBe(5000))
  test("USD hourly to monthly", () => expect(toUsdMonth(35, "USD", "hourly")).toBe(5600))
  test("non-USD is not converted", () => expect(toUsdMonth(7200000, "COP", "monthly")).toBeNull())
  test("type aliases", () => {
    expect(normalizeType("full-time")).toBe("full time")
    expect(normalizeType("contract")).toBe("contractor")
    expect(normalizeType("weekly")).toBeNull()
  })
  test("parseJob maps a record", () => {
    const j = parseJob({
      title: " Java Developer ", companyName: "Acme", guid: "https://himalayas.app/companies/acme/jobs/java-developer",
      employmentType: "Contractor", seniority: ["Senior"], locationRestrictions: ["Colombia"], timezoneRestrictions: [-5],
      minSalary: 48000, maxSalary: 60000, currency: "USD", salaryPeriod: "annual", pubDate: 1796662095, description: "<p>Hello <b>there</b></p>",
    })!
    expect(j.id).toBe("acme/java-developer")
    expect(j.title).toBe("Java Developer")
    expect(j.location).toBe("Remote (Colombia)")
    expect(j.salaryUsdMonth).toEqual({ min: 4000, max: 5000 })
    expect(j.description).toContain("Hello there")
  })
})

describe("cli arguments", () => {
  test("query is required", async () => {
    const r = await runCLI(["search"])
    expect(r.exitCode).toBe(1)
    expect(JSON.parse(r.stderr).code).toBe("NO_QUERY")
  })
  test("unknown flags are rejected", async () => {
    const r = await runCLI(["search", "-q", "java", "--remote"])
    expect(JSON.parse(r.stderr).code).toBe("UNKNOWN_FLAG")
  })
  test("bad type is rejected", async () => {
    const r = await runCLI(["search", "-q", "java", "--type", "weekly"])
    expect(r.exitCode).toBe(1)
  })
  test("bad detail id", async () => {
    const r = await runCLI(["detail", "https://evil.example/x"])
    expect(JSON.parse(r.stderr).code).toBe("BAD_ID")
  })
})

describe.skipIf(!process.env.LIVE)("live", () => {
  test("search returns Colombia-eligible jobs", async () => {
    const d = parseJSON<{ results: { countries: string[]; url: string }[] }>(await runCLI(["search", "-q", "java", "-n", "5"]))
    expect(d.results.length).toBeGreaterThan(0)
    for (const j of d.results) expect(j.countries.length === 0 || j.countries.includes("Colombia")).toBe(true)
  })
})
