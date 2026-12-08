import { describe, expect, test } from "bun:test"
import { IdleTimer, idleMinutes, parseLaunchUrl } from "./session.ts"

const T = "a".repeat(43)

describe("parseLaunchUrl", () => {
  test("accepts start with a well-formed token", () => {
    expect(parseLaunchUrl(`jobai://start?token=${T}`)).toBe(T)
    expect(parseLaunchUrl(`jobai://start/?token=${T}`)).toBe(T)
    expect(parseLaunchUrl(`jobai:start?token=${T}`)).toBe(T)
  })
  test("refuses anything else", () => {
    expect(parseLaunchUrl(undefined)).toBeNull()
    expect(parseLaunchUrl("not a url")).toBeNull()
    expect(parseLaunchUrl(`https://start?token=${T}`)).toBeNull()
    expect(parseLaunchUrl(`jobai://stop?token=${T}`)).toBeNull()
    expect(parseLaunchUrl("jobai://start?token=short")).toBeNull()
    expect(parseLaunchUrl(`jobai://start?token=${T}%22%20%26%20calc`)).toBeNull()
    expect(parseLaunchUrl(`jobai://start?token=${"a".repeat(129)}`)).toBeNull()
  })
})

describe("IdleTimer", () => {
  test("goes idle after the limit and resets on touch", () => {
    let now = 0
    const t = new IdleTimer(1000, () => now)
    now = 999
    expect(t.idle()).toBe(false)
    now = 1000
    expect(t.idle()).toBe(true)
    t.touch()
    expect(t.idle()).toBe(false)
  })
  test("a zero limit never goes idle", () => {
    let now = 0
    const t = new IdleTimer(0, () => now)
    now = 10 ** 9
    expect(t.idle()).toBe(false)
  })
})

describe("idleMinutes", () => {
  test("parses with bounds", () => {
    expect(idleMinutes(undefined)).toBe(20)
    expect(idleMinutes("5")).toBe(5)
    expect(idleMinutes("0")).toBe(20)
    expect(idleMinutes("abc")).toBe(20)
    expect(idleMinutes("99999")).toBe(20)
  })
})
