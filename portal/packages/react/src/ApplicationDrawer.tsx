"use client"

// Side panel for one application: summary, CV/cover-letter PDFs, posting, assisted
// apply kit and status change. Docs: docs/application-drawer.md

import { useEffect, useState } from "react"
import { STATUSES, type Application, type ApplyKit, type JobAIClient } from "./api.js"
import { JobAIStyles, useHasStyles, useJobAIClient, useNotifyChanged } from "./context.js"
import { STATUS_COLORS } from "./styles.js"

type View = "summary" | "cv" | "cover_letter" | "posting" | "apply"

export interface ApplicationDrawerProps {
  app: Application
  onClose: () => void
  /** Called after the status changed. Inside a JobAIProvider, connected components refresh on their own. */
  onChanged?: () => void
  client?: JobAIClient
  className?: string
}

export function ApplicationDrawer({ client: clientProp, app, onClose, onChanged, className }: ApplicationDrawerProps) {
  const client = useJobAIClient(clientProp)
  const notify = useNotifyChanged()
  const styled = useHasStyles()
  const [view, setView] = useState<View>("summary")
  const [posting, setPosting] = useState<string | null>(null)
  const [kit, setKit] = useState<ApplyKit | null>(null)
  const [status, setStatus] = useState(app.status)
  const [note, setNote] = useState("")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const pending = app.status === "pending"
  const [draft, setDraft] = useState<{ prompt: string; canLaunch: boolean } | null>(null)
  useEffect(() => {
    if (pending) client.draftPrompt(app.id).then(setDraft).catch(() => setDraft(null))
  }, [client, app.id, pending])

  useEffect(() => {
    client.application(app.id).then((r) => setPosting(r.posting)).catch(() => setPosting(null))
  }, [client, app.id])
  useEffect(() => {
    if (view === "apply" && !kit) client.applyKit(app.id).then(setKit).catch((e) => setMsg({ ok: false, text: String(e.message ?? e) }))
  }, [view, kit, client, app.id])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const cv = app.documents.find((d) => d.kind === "cv")
  const cl = app.documents.find((d) => d.kind === "cover_letter")

  async function save(to: string, n?: string) {
    setBusy(true)
    setMsg(null)
    try {
      await client.setStatus(app, to, n)
      setMsg({ ok: true, text: `Estado actualizado a "${to}".` })
      notify()
      onChanged?.()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const tab = (v: View, label: string, disabled = false) => (
    <button className="jobai-tab" aria-selected={view === v} disabled={disabled} onClick={() => setView(v)}>{label}</button>
  )

  return (
    <div className={className ? `jobai jobai-drawer ${className}` : "jobai jobai-drawer"} onClick={onClose} role="dialog" aria-modal="true" aria-label={`${app.company}: ${app.role}`}>
      {!styled && <JobAIStyles />}
      <div className="jobai-drawer-in" onClick={(e) => e.stopPropagation()}>
        <div className="jobai-row" style={{ justifyContent: "space-between" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>{app.company}</h2>
            <div className="jobai-muted">{app.role}{app.role_type ? ` · ${app.role_type}` : ""}</div>
          </div>
          <div className="jobai-row">
            <span className="jobai-pill" style={{ background: STATUS_COLORS[app.bucket] }}>{app.status}</span>
            <button className="jobai-btn" onClick={onClose} aria-label="Cerrar">✕</button>
          </div>
        </div>

        <div className="jobai-tabs" style={{ padding: "12px 0 0" }}>
          {tab("summary", "Resumen")}
          {tab("cv", "CV", !cv?.pdf)}
          {tab("cover_letter", "Carta", !cl?.pdf)}
          {tab("posting", "Vacante", !posting)}
          {tab("apply", "Aplicar", pending)}
        </div>

        <div style={{ paddingTop: 14 }}>
          {msg && <div className={msg.ok ? "jobai-ok" : "jobai-err"}>{msg.text}</div>}

          {view === "summary" && pending && (
            <div className="jobai-panel" style={{ marginBottom: 12 }}>
              <h3>Pendiente de decidir</h3>
              <p className="jobai-muted" style={{ marginTop: 0 }}>
                La rutina la dejó en la lista corta pero no es seguro que apliques (tiene alertas o no quedó entre las mejores). Aún no tiene CV ni carta.
              </p>
              <div className="jobai-row">
                {draft?.canLaunch && (
                  <button
                    className="jobai-btn primary"
                    disabled={busy}
                    onClick={() =>
                      client
                        .launchDraft(app.id)
                        .then(() => setMsg({ ok: true, text: "Abrí Claude Code con /apply en una ventana nueva. Al terminar, la fila pasa a drafted." }))
                        .catch((e) => setMsg({ ok: false, text: String(e?.message ?? e) }))
                    }
                  >
                    Preparar postulación
                  </button>
                )}
                {draft && (
                  <button className="jobai-btn" onClick={() => navigator.clipboard?.writeText(draft.prompt).then(() => setMsg({ ok: true, text: "Instrucción copiada: pégala en Claude Code." }))}>
                    Copiar instrucción
                  </button>
                )}
                <button className="jobai-btn" disabled={busy} onClick={() => save("discarded", note || "descartada desde el portal")}>Descartar</button>
              </div>
            </div>
          )}

          {view === "summary" && (
            <div className="jobai-grid">
              <div className="jobai-panel">
                <h3>Datos</h3>
                <table>
                  <tbody>
                    {([
                      ["Fecha", app.date], ["Fit", app.fit_rating], ["Sector", app.sector], ["Canal", app.channel],
                      ["Contacto", app.contact_person], ["Fecha límite", app.deadline],
                    ] as [string, string][]).map(([k, v]) => (
                      <tr key={k} style={{ cursor: "default" }}><th>{k}</th><td>{v || "—"}</td></tr>
                    ))}
                    <tr style={{ cursor: "default" }}>
                      <th>Fuente</th>
                      <td>{/^https?:\/\//.test(app.source) ? <a href={app.source} target="_blank" rel="noopener noreferrer">{app.source}</a> : "—"}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="jobai-panel">
                <h3>Cambiar estado</h3>
                <div className="jobai-row" style={{ marginBottom: 8 }}>
                  <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Nuevo estado">
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button className="jobai-btn primary" disabled={busy || status === app.status} onClick={() => save(status, note || undefined)}>Guardar</button>
                </div>
                <textarea rows={2} style={{ width: "100%" }} placeholder="Nota opcional (queda con fecha en el tracker)" value={note} onChange={(e) => setNote(e.target.value)} />
                <h3 style={{ marginTop: 14 }}>Notas</h3>
                <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{app.notes || "—"}</p>
              </div>
            </div>
          )}

          {(view === "cv" || view === "cover_letter") && (() => {
            const d = view === "cv" ? cv : cl
            if (!d?.pdf) return <p className="jobai-muted">No hay PDF compilado.</p>
            return (
              <>
                <div className="jobai-row" style={{ marginBottom: 8 }}>
                  <a className="jobai-btn" href={client.fileUrl(d.pdf, true)}>Descargar PDF</a>
                  <a className="jobai-btn" href={client.fileUrl(d.pdf)} target="_blank" rel="noopener noreferrer">Abrir en pestaña</a>
                  {d.tex && <a className="jobai-btn" href={client.fileUrl(d.tex)} target="_blank" rel="noopener noreferrer">Ver .tex</a>}
                </div>
                <iframe className="jobai-doc" src={client.fileUrl(d.pdf)} title={view === "cv" ? "CV" : "Carta de presentación"} />
              </>
            )
          })()}

          {view === "posting" && <pre className="jobai-pre">{posting ?? "Sin anuncio archivado."}</pre>}

          {view === "apply" && (
            <div className="jobai-panel">
              <h3>Aplicación asistida</h3>
              <ol style={{ margin: "0 0 12px", paddingLeft: 18 }}>
                <li>Pulsa <b>Aplicar con Claude</b>: se abre Claude Code con Claude in Chrome y esta instrucción, abre el formulario, adjunta los PDF y deja todo listo <b>sin enviar</b>. (O copia la instrucción y pégala tú en Claude Code.)</li>
                <li>Revisa el formulario y da tú el clic de enviar.</li>
                <li>Marca aquí la postulación como enviada.</li>
              </ol>
              {!kit ? <p className="jobai-muted">Preparando…</p> : (
                <>
                  <pre className="jobai-pre" style={{ maxHeight: 180 }}>{kit.claudePrompt}</pre>
                  <div className="jobai-row" style={{ marginTop: 10 }}>
                    {kit.canLaunch && (
                      <button
                        className="jobai-btn primary"
                        disabled={busy}
                        onClick={() =>
                          client
                            .launchApply(app.id)
                            .then(() => setMsg({ ok: true, text: "Abrí Claude Code con Claude in Chrome en una ventana nueva. Revisa el formulario antes de enviarlo." }))
                            .catch((e) => setMsg({ ok: false, text: String(e?.message ?? e) }))
                        }
                      >
                        Aplicar con Claude
                      </button>
                    )}
                    <button className="jobai-btn" onClick={() => navigator.clipboard?.writeText(kit.claudePrompt).then(() => setMsg({ ok: true, text: "Instrucción copiada." }))}>Copiar instrucción para Claude</button>
                    {kit.applyUrl && <a className="jobai-btn" href={kit.applyUrl} target="_blank" rel="noopener noreferrer">Abrir vacante</a>}
                    {kit.documents.cv && <a className="jobai-btn" href={client.fileUrl(kit.documents.cv, true)}>CV PDF</a>}
                    {kit.documents.coverLetter && <a className="jobai-btn" href={client.fileUrl(kit.documents.coverLetter, true)}>Carta PDF</a>}
                    <button className="jobai-btn primary" disabled={busy || app.status !== "drafted"} onClick={() => save("applied", "enviada desde el portal")}>
                      {app.status === "drafted" ? "Marcar como enviada" : "Ya está enviada"}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
