import { expect, test } from "bun:test"
import { queueScript } from "./claude-launch.js"

test("queue script runs one unattended session per file, quoting paths", () => {
  const s = queueScript("C:\Work\Job'AI", ["C:\l\a-1.md", "C:\l\a-2.md"], "sonnet", "auto")
  expect(s).toContain("Set-Location -LiteralPath 'C:\Work\Job''AI'")
  expect(s).toContain("$files = @('C:\l\a-1.md', 'C:\l\a-2.md')")
  expect(s).toContain("claude -p --model 'sonnet' --permission-mode 'auto'")
  expect(s.match(/claude -p/g)?.length).toBe(1) // inside the loop
})
