"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { JobAIClient, ProfileFileStatus } from "./api.js"
import { Scope, useJobAIClient } from "./context.js"

const STATE_LABEL: Record<ProfileFileStatus["state"], [string, string]> = {
  personal: ["Tu versión", "#22c55e"],
  default: ["Por defecto", "#64748b"],
  missing: ["Falta", "#ef4444"],
}

export interface ProfileFilesProps {
  client?: JobAIClient
  className?: string
}

/** The candidate profile files: state (yours, default, missing), view, upload, restore default. Docs: docs/profile-files.md */
export function ProfileFiles({ client: clientProp, className }: ProfileFilesProps) {
  const client = useJobAIClient(clientProp)
  const [files, setFiles] = useState<ProfileFileStatus[] | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string>("")

  const load = useCallback(() => client.profile().then((r) => setFiles(r.files)).catch((e) => setMsg({ ok: false, text: String(e.message ?? e) })), [client])
  useEffect(() => {
    load()
  }, [load])

  async function run(path: string, fn: () => Promise<{ files: ProfileFileStatus[] }>, done: string) {
    setBusy(path)
    setMsg(null)
    try {
      setFiles((await fn()).files)
      setMsg({ ok: true, text: done })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(null)
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ""
    if (!f) return
    const path = target.current
    if (f.size > 512 * 1024) return setMsg({ ok: false, text: "El archivo supera 512 KB." })
    const text = await f.text()
    await run(path, () => client.uploadProfileFile(path, text), `${path} reemplazado. La versión anterior quedó en .profile-backups/.`)
  }

  if (!files) return <Scope className={className}>{msg ? <div className="jobai-err">{msg.text}</div> : <p className="jobai-muted">Cargando…</p>}</Scope>
  return (
    <Scope className={className}>
      <p className="jobai-muted" style={{ marginTop: 0 }}>
        Estos archivos contienen tus datos personales: están en el <code>.gitignore</code> y nunca se suben al repositorio. Aquí puedes subir tu versión,
        descargar la actual o volver a la plantilla genérica. Cada reemplazo guarda una copia de la versión anterior en <code>.profile-backups/</code>.
      </p>
      {msg && <div className={msg.ok ? "jobai-ok" : "jobai-err"}>{msg.text}</div>}
      <input ref={input} type="file" accept=".md,.tex,.txt,.json,text/plain,text/markdown,application/json" style={{ display: "none" }} onChange={onFile} />
      <div className="jobai-tablewrap">
        <table>
          <thead><tr><th>Archivo</th><th>Estado</th><th>Modificado</th><th></th></tr></thead>
          <tbody>
            {files.map((f) => {
              const [label, color] = STATE_LABEL[f.state]
              return (
                <tr key={f.path} style={{ cursor: "default" }}>
                  <td><b>{f.label}</b><div className="jobai-muted">{f.description}</div><code className="jobai-muted" style={{ fontSize: 11 }}>{f.path}</code></td>
                  <td><span className="jobai-pill" style={{ background: color }}>{label}</span></td>
                  <td className="jobai-muted">{f.modified ? new Date(f.modified).toLocaleString("es-CO") : "—"}</td>
                  <td>
                    <div className="jobai-row">
                      <button className="jobai-btn primary" disabled={busy !== null} onClick={() => { target.current = f.path; input.current?.click() }}>Subir</button>
                      {f.state !== "missing" && <a className="jobai-btn" href={client.profileFileUrl(f.path)}>Descargar</a>}
                      {f.hasDefault && f.state !== "default" && (
                        <button className="jobai-btn danger" disabled={busy !== null}
                          onClick={() => window.confirm(`¿Reemplazar ${f.path} por la plantilla genérica? Tu versión quedará en .profile-backups/.`) &&
                            run(f.path, () => client.restoreProfileFile(f.path), `${f.path} restaurado a la plantilla.`)}>
                          Restaurar por defecto
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Scope>
  )
}
