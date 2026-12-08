// Serves application documents read-only, confined to an allow-list of folders.

import { readFile, realpath } from "node:fs/promises"
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path"

const ALLOWED_DIRS = ["cv", "cover_letters", join("documents", "applications")]
const TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".tex": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
}

export class FileDenied extends Error {}

/**
 * Resolve a repo-relative path and confirm it stays inside an allowed folder,
 * after following symlinks. Only the listed extensions are served.
 */
export async function readDocument(root: string, relPath: string): Promise<{ body: Buffer; type: string; name: string }> {
  if (!relPath || isAbsolute(relPath) || relPath.includes("\0")) throw new FileDenied("invalid path")
  const type = TYPES[extname(relPath).toLowerCase()]
  if (!type) throw new FileDenied("file type not served")
  const rootReal = await realpath(resolve(root))
  let target: string
  try {
    target = await realpath(resolve(rootReal, relPath))
  } catch {
    throw new FileDenied("not found")
  }
  const rel = relative(rootReal, target)
  const inside = ALLOWED_DIRS.some((d) => rel === d || rel.startsWith(d + sep))
  if (!inside || rel.startsWith("..")) throw new FileDenied("path outside the document folders")
  return { body: await readFile(target), type, name: rel.split(sep).pop() ?? "file" }
}
