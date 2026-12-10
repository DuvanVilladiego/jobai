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

function openWindow(cwd: string, args: string[], title = "JobAI - Claude", minimized = false): Promise<void> {
  const child = spawn("cmd.exe", ["/c", "start", title, ...(minimized ? ["/min"] : []), "powershell.exe", "-NoExit", ...args], {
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

/** Deal prompts round-robin to `workers` runners, so each gets a share of the best-fit rows. */
export function split<T>(items: T[], workers: number): T[][] {
  const n = Math.max(1, Math.min(workers, items.length))
  const out: T[][] = Array.from({ length: n }, () => [])
  items.forEach((it, i) => out[i % n].push(it))
  return out
}

/**
 * PowerShell script for one runner: one unattended Claude session per prompt file, in order,
 * then it writes `doneFile` so the portal knows this runner finished.
 */
export function queueScript(cwd: string, files: string[], model: string, mode: string, doneFile: string, label = ""): string {
  return [
    "$ErrorActionPreference = 'Continue'",
    `Set-Location -LiteralPath ${q(cwd)}`,
    `$files = @(${files.map(q).join(", ")})`,
    "$n = $files.Count; $i = 0",
    "try {",
    "  foreach ($f in $files) {",
    "    $i++",
    '    Write-Host ""',
    `    Write-Host ("=== ${label}Vacante {0} de {1} ===" -f $i, $n) -ForegroundColor Cyan`,
    `    claude -p --model ${q(model)} --permission-mode ${q(mode)} ("Lee el archivo " + $f + " y sigue la instruccion que contiene.")`,
    '    if ($LASTEXITCODE -ne 0) { Write-Host ("Claude termino con error ({0}); sigo con la siguiente." -f $LASTEXITCODE) -ForegroundColor Yellow }',
    "  }",
    "} finally {",
    `  Set-Content -LiteralPath ${q(doneFile)} -Value (Get-Date -Format o)`,
    "}",
    'Write-Host ""',
    'Write-Host ("Listo: {0} vacantes procesadas." -f $n) -ForegroundColor Green',
  ].join("\r\n") + "\r\n"
}

type Launch = (prompt: string | string[], cwd: string, task?: Task, options?: { workers?: number }) => Promise<void | { doneFiles: string[] }>

export function createClaudeLauncher(launcherDir: string): Launch | undefined {
  if (process.platform !== "win32") return undefined
  return async (prompt, cwd, task = "apply", options = {}) => {
    await mkdir(launcherDir, { recursive: true })
    const stamp = `${task}-${Date.now()}-${randomBytes(4).toString("hex")}`
    const queue = Array.isArray(prompt)
    const prompts = queue ? prompt : [prompt]
    const files = prompts.map((_, i) => join(launcherDir, queue ? `${stamp}-${i + 1}.md` : `${stamp}.md`))
    const groups = queue ? split(files, Math.min(5, Math.max(1, options.workers ?? 1))) : []
    const scripts = groups.map((_, w) => join(launcherDir, `${stamp}-w${w + 1}.ps1`))
    const doneFiles = groups.map((_, w) => join(launcherDir, `${stamp}-w${w + 1}.done`))
    if ([cwd, ...files, ...scripts, ...doneFiles].some((f) => UNSAFE_FOR_CMD.test(f))) {
      throw new Error("the workspace path has characters the launcher cannot pass safely; copy the instruction instead")
    }
    for (const [i, p] of prompts.entries()) await writeFile(files[i], p, { encoding: "utf-8", mode: 0o600 })

    if (!queue) {
      const ask = `Lee el archivo ${files[0]} y sigue la instruccion que contiene.`
      return openWindow(cwd, ["-Command", `Set-Location -LiteralPath ${q(cwd)}; claude --chrome --model ${q(modelFor(task))} ${q(ask)}`])
    }
    // One minimized window per runner; the portal shows the overall progress.
    for (const [w, group] of groups.entries()) {
      const label = groups.length > 1 ? `Sesion ${w + 1}/${groups.length} - ` : ""
      // BOM so Windows PowerShell 5 reads the script as UTF-8.
      await writeFile(scripts[w], "﻿" + queueScript(cwd, group, modelFor(task), queueMode(), doneFiles[w], label), { encoding: "utf-8", mode: 0o600 })
      await openWindow(cwd, ["-ExecutionPolicy", "Bypass", "-File", scripts[w]], `JobAI - Preparar ${w + 1}/${groups.length}`, true)
    }
    return { doneFiles }
  }
}
