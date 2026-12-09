// Opens Claude Code with the browser extension (claude --chrome, Haiku by default) in a new terminal
// window, for the portal's "Aplicar con Claude" button.
//
// The prompt is written to portal/.launcher/ (git-ignored) and Claude is told to read
// that file, so the prompt itself never passes through cmd or PowerShell quoting.

import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

const UNSAFE_FOR_CMD = /["&|<>^%!\r\n]/
// Haiku keeps form filling cheap; JOBAI_APPLY_MODEL (portal/.env) overrides it, e.g. sonnet.
const MODEL_RE = /^[A-Za-z0-9._\-\[\]]+$/
const applyModel = () => {
  const m = (process.env.JOBAI_APPLY_MODEL ?? "").trim()
  return m && MODEL_RE.test(m) ? m : "haiku"
}

export function createClaudeLauncher(launcherDir: string): ((prompt: string, cwd: string) => Promise<void>) | undefined {
  if (process.platform !== "win32") return undefined
  return async (prompt, cwd) => {
    await mkdir(launcherDir, { recursive: true })
    const file = join(launcherDir, `apply-${Date.now()}-${randomBytes(4).toString("hex")}.md`)
    await writeFile(file, prompt, { encoding: "utf-8", mode: 0o600 })
    if (UNSAFE_FOR_CMD.test(file) || UNSAFE_FOR_CMD.test(cwd)) throw new Error("the workspace path has characters the launcher cannot pass safely; copy the instruction instead")
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`
    const ask = `Lee el archivo ${file} y sigue la instruccion que contiene.`
    const command = `Set-Location -LiteralPath ${q(cwd)}; claude --chrome --model ${q(applyModel())} ${q(ask)}`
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
