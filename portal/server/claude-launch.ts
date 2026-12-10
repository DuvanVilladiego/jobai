// Opens Claude Code in a new terminal window:
// - "apply" fills an application form with the browser extension (claude --chrome, Haiku by default);
// - "draft" runs /apply on a pending posting to write the CV and letter (Sonnet by default).
// A list of prompts runs as a queue: one fresh, non-interactive Claude session per prompt
// (claude -p), one after another in the same window, so a long batch never runs out of
// context halfway.
//
// Every prompt is written to portal/.launcher/ (git-ignored) and Claude is told to read
// that file, so the prompt itself never passes through cmd or PowerShell quoting.

import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

type Task = "apply" | "draft"

const UNSAFE_FOR_CMD = /["&|<>^%!\r\n]/
// Overrides in portal/.env: JOBAI_APPLY_MODEL (form filling), JOBAI_DRAFT_MODEL (CV and letter),
// JOBAI_QUEUE_PERMISSION_MODE (permission mode of the unattended queue sessions, default auto).
const MODEL_RE = /^[A-Za-z0-9._\-\[\]]+$/
const MODES = ["auto", "acceptEdits", "dontAsk", "manual"]
const modelFor = (task: Task) => {
  const m = (process.env[task === "draft" ? "JOBAI_DRAFT_MODEL" : "JOBAI_APPLY_MODEL"] ?? "").trim()
  return m && MODEL_RE.test(m) ? m : task === "draft" ? "sonnet" : "haiku"
}
const queueMode = () => {
  const m = (process.env.JOBAI_QUEUE_PERMISSION_MODE ?? "").trim()
  return MODES.includes(m) ? m : "auto"
}
const q = (s: string) => `'${s.replace(/'/g, "''")}'`

function openWindow(cwd: string, args: string[]): Promise<void> {
  const child = spawn("cmd.exe", ["/c", "start", "JobAI - Claude", "powershell.exe", "-NoExit", ...args], {
    cwd,
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  })
  return new Promise<void>((resolve, reject) => {
    child.once("error", reject)
    child.once("spawn", () => {
      child.unref()
      resolve()
    })
  })
}

/** PowerShell script that runs one unattended Claude session per prompt file, in order. */
export function queueScript(cwd: string, files: string[], model: string, mode: string): string {
  return [
    "$ErrorActionPreference = 'Continue'",
    `Set-Location -LiteralPath ${q(cwd)}`,
    `$files = @(${files.map(q).join(", ")})`,
    "$n = $files.Count; $i = 0",
    "foreach ($f in $files) {",
    "  $i++",
    '  Write-Host ""',
    '  Write-Host ("=== Vacante {0} de {1} ===" -f $i, $n) -ForegroundColor Cyan',
    `  claude -p --model ${q(model)} --permission-mode ${q(mode)} ("Lee el archivo " + $f + " y sigue la instruccion que contiene.")`,
    '  if ($LASTEXITCODE -ne 0) { Write-Host ("Claude termino con error ({0}); sigo con la siguiente." -f $LASTEXITCODE) -ForegroundColor Yellow }',
    "}",
    'Write-Host ""',
    'Write-Host ("Listo: {0} vacantes procesadas. Actualiza el portal para ver los estados." -f $n) -ForegroundColor Green',
  ].join("\r\n") + "\r\n"
}

export function createClaudeLauncher(launcherDir: string): ((prompt: string | string[], cwd: string, task?: Task) => Promise<void>) | undefined {
  if (process.platform !== "win32") return undefined
  return async (prompt, cwd, task = "apply") => {
    await mkdir(launcherDir, { recursive: true })
    const stamp = `${task}-${Date.now()}-${randomBytes(4).toString("hex")}`
    const queue = Array.isArray(prompt)
    const prompts = queue ? prompt : [prompt]
    const files = prompts.map((_, i) => join(launcherDir, queue ? `${stamp}-${i + 1}.md` : `${stamp}.md`))
    const script = join(launcherDir, `${stamp}.ps1`)
    if ([cwd, script, ...files].some((f) => UNSAFE_FOR_CMD.test(f))) {
      throw new Error("the workspace path has characters the launcher cannot pass safely; copy the instruction instead")
    }
    for (const [i, p] of prompts.entries()) await writeFile(files[i], p, { encoding: "utf-8", mode: 0o600 })

    if (!queue) {
      const ask = `Lee el archivo ${files[0]} y sigue la instruccion que contiene.`
      return openWindow(cwd, ["-Command", `Set-Location -LiteralPath ${q(cwd)}; claude --chrome --model ${q(modelFor(task))} ${q(ask)}`])
    }
    // BOM so Windows PowerShell 5 reads the script as UTF-8.
    await writeFile(script, "﻿" + queueScript(cwd, files, modelFor(task), queueMode()), { encoding: "utf-8", mode: 0o600 })
    return openWindow(cwd, ["-ExecutionPolicy", "Bypass", "-File", script])
  }
}
