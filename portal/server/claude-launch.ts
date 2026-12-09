// Opens Claude Code with the browser extension (claude --chrome) in a new terminal window:
// "apply" fills an application form (Haiku by default), "draft" runs /apply on a pending
// posting to write the CV and letter (Sonnet by default).
//
// The prompt is written to portal/.launcher/ (git-ignored) and Claude is told to read
// that file, so the prompt itself never passes through cmd or PowerShell quoting.

import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

const UNSAFE_FOR_CMD = /["&|<>^%!\r\n]/
// Overrides in portal/.env: JOBAI_APPLY_MODEL (form filling), JOBAI_DRAFT_MODEL (CV and letter).
const MODEL_RE = /^[A-Za-z0-9._\-\[\]]+$/
const modelFor = (task: "apply" | "draft") => {
  const m = (process.env[task === "draft" ? "JOBAI_DRAFT_MODEL" : "JOBAI_APPLY_MODEL"] ?? "").trim()
  return m && MODEL_RE.test(m) ? m : task === "draft" ? "sonnet" : "haiku"
}

export function createClaudeLauncher(launcherDir: string): ((prompt: string, cwd: string, task?: "apply" | "draft") => Promise<void>) | undefined {
  if (process.platform !== "win32") return undefined
  return async (prompt, cwd, task = "apply") => {
    await mkdir(launcherDir, { recursive: true })
    const file = join(launcherDir, `${task}-${Date.now()}-${randomBytes(4).toString("hex")}.md`)
    await writeFile(file, prompt, { encoding: "utf-8", mode: 0o600 })
    if (UNSAFE_FOR_CMD.test(file) || UNSAFE_FOR_CMD.test(cwd)) throw new Error("the workspace path has characters the launcher cannot pass safely; copy the instruction instead")
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`
    const ask = `Lee el archivo ${file} y sigue la instruccion que contiene.`
    const command = `Set-Location -LiteralPath ${q(cwd)}; claude --chrome --model ${q(modelFor(task))} ${q(ask)}`
    const child = spawn("cmd.exe", ["/c", "start", "JobAI - Claude", "powershell.exe", "-NoExit", "-Command", command], {
      cwd,
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    })
    await new Promise<void>((resolve, reject) => {
      child.once("error", reject)
      child.once("spawn", () => resolve())
    })
    child.unref()
  }
}
