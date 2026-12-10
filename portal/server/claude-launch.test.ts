import { expect, test } from "bun:test"
import { queueScript, split } from "./claude-launch.js"

test("queue script runs one unattended session per file and marks the runner done", () => {
  const s = queueScript("C:\Work\Job'AI", ["C:\l\a-1.md", "C:\l\a-2.md"], "sonnet", "auto", "C:\l\w1.done")
  expect(s).toContain("Set-Location -LiteralPath 'C:\Work\Job''AI'")
  expect(s).toContain("$files = @('C:\l\a-1.md', 'C:\l\a-2.md')")
  expect(s).toContain("claude -p --model 'sonnet' --permission-mode 'auto'")
  expect(s).toContain("finally {")
  expect(s).toContain("Set-Content -LiteralPath 'C:\l\w1.done'")
})

test("split deals rows round-robin and never makes empty runners", () => {
  expect(split([1, 2, 3, 4, 5, 6, 7], 5)).toEqual([[1, 6], [2, 7], [3], [4], [5]])
  expect(split([1, 2], 5)).toEqual([[1], [2]])
})
