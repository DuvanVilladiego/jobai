// Personal profile files. They are git-ignored at their real paths; generic
// defaults are tracked under templates/defaults/<same path>. The portal lets the
// user upload their own copy, download the current one, or restore the default.
// Only the paths listed here can be read or written: no other file is reachable.

import { copyFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

export const PROFILE_FILES: { path: string; label: string; description: string; defaultPath?: string }[] = [
  { path: "CLAUDE.md", label: "Instrucciones y perfil (CLAUDE.md)", description: "Perfil, objetivos, deal-breakers y flujo de trabajo que Claude lee en cada sesión." },
  { path: ".claude/skills/job-application-assistant/01-candidate-profile.md", label: "Perfil del candidato", description: "Educación, experiencia, habilidades y certificaciones." },
  { path: ".claude/skills/job-application-assistant/02-behavioral-profile.md", label: "Perfil conductual", description: "Fortalezas, entornos ideales y factores que desgastan." },
  { path: ".claude/skills/job-application-assistant/04-job-evaluation.md", label: "Reglas de evaluación", description: "Cómo se puntúa el fit de una vacante." },
  { path: ".claude/skills/job-application-assistant/05-cv-templates.md", label: "Guía de CV", description: "Estructura y reglas para adaptar el CV." },
  { path: ".claude/skills/job-application-assistant/06-cover-letter-templates.md", label: "Guía de cartas", description: "Estructura y reglas de las cartas de presentación." },
  { path: ".claude/skills/job-application-assistant/07-interview-prep.md", label: "Preparación de entrevistas", description: "Historias STAR y preguntas difíciles." },
  { path: "cv/main_example.tex", label: "CV base (LaTeX)", description: "CV del que parten las versiones adaptadas." },
  { path: ".claude/skills/job-scraper/search-queries.md", label: "Consultas de búsqueda", description: "Roles, prioridades y consultas que usa /scrape." },
  {
    path: ".agents/skills/ats-boards-search/watchlist.json",
    label: "Empresas objetivo (watchlist)",
    description: "Empresas cuyos portales Greenhouse/Lever/Ashby revisa ats-boards-search.",
    defaultPath: ".agents/skills/ats-boards-search/watchlist.example.json",
  },
]

const MAX_BYTES = 512 * 1024
const DEFAULTS_DIR = join("templates", "defaults")
const BACKUP_DIR = ".profile-backups"

export class ProfileDenied extends Error {}

function entry(path: string) {
  const e = PROFILE_FILES.find((f) => f.path === path)
  if (!e) throw new ProfileDenied(`not a profile file: ${path}`)
  return e
}

const defaultFile = (root: string, f: { path: string; defaultPath?: string }) =>
  f.defaultPath ? join(root, f.defaultPath) : join(root, DEFAULTS_DIR, f.path)

const norm = (s: string) => s.replace(/\r\n/g, "\n").trimEnd()

async function readText(p: string): Promise<string | null> {
  try {
    return await readFile(p, "utf-8")
  } catch {
    return null
  }
}

export interface ProfileFileStatus {
  path: string
  label: string
  description: string
  state: "personal" | "default" | "missing"
  hasDefault: boolean
  size: number | null
  modified: string | null
}

export async function listProfile(root: string): Promise<ProfileFileStatus[]> {
  return Promise.all(
    PROFILE_FILES.map(async (f) => {
      const cur = await readText(join(root, f.path))
      const def = await readText(defaultFile(root, f))
      let size: number | null = null
      let modified: string | null = null
      if (cur !== null) {
        const st = await stat(join(root, f.path))
        size = st.size
        modified = st.mtime.toISOString()
      }
      const state = cur === null ? "missing" : def !== null && norm(cur) === norm(def) ? "default" : "personal"
      return { ...f, state, hasDefault: def !== null, size, modified }
    }),
  )
}

export async function readProfileFile(root: string, path: string): Promise<{ name: string; text: string }> {
  entry(path)
  const text = await readText(join(root, path))
  if (text === null) throw new ProfileDenied(`${path} does not exist yet`)
  return { name: path.split("/").pop()!, text }
}

async function backup(root: string, path: string): Promise<void> {
  const src = join(root, path)
  if ((await readText(src)) === null) return
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const dst = join(root, BACKUP_DIR, `${path.replace(/[\\/]/g, "__")}.${stamp}`)
  await mkdir(dirname(dst), { recursive: true })
  await copyFile(src, dst)
}

/** Replace a profile file with uploaded text. The previous version is kept in .profile-backups/. */
export async function writeProfileFile(root: string, path: string, text: string): Promise<void> {
  entry(path)
  if (typeof text !== "string") throw new ProfileDenied("content must be text")
  if (Buffer.byteLength(text, "utf-8") > MAX_BYTES) throw new ProfileDenied("file is larger than 512 KB")
  if (text.includes("\u0000")) throw new ProfileDenied("binary files are not accepted")
  if (path.endsWith(".json")) {
    try {
      JSON.parse(text)
    } catch {
      throw new ProfileDenied("the file is not valid JSON")
    }
  }
  await backup(root, path)
  const dst = join(root, path)
  await mkdir(dirname(dst), { recursive: true })
  const tmp = `${dst}.tmp`
  await writeFile(tmp, text, "utf-8")
  await rename(tmp, dst)
}

export async function restoreDefault(root: string, path: string): Promise<void> {
  const def = await readText(defaultFile(root, entry(path)))
  if (def === null) throw new ProfileDenied(`no default for ${path}`)
  await writeProfileFile(root, path, def)
}
