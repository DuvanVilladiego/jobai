"use client"

// Gmail: connect (read-only), scan, and approve or discard proposed status changes. Docs: docs/mail.md

import { useCallback, useEffect, useState } from "react"
import type { JobAIClient, Proposal } from "./api.js"
import { Scope, useJobAIClient, useNotifyChanged } from "./context.js"

export interface MailProps {
  client?: JobAIClient
  /** Called after an approved proposal changed the tracker. Inside a JobAIProvider, connected components refresh on their own. */
  onChanged?: () => void
  className?: string
}

export function Mail({ client, onChanged, className }: MailProps) {
  const c = useJobAIClient(client)
  const notify = useNotifyChanged()
  const [status, setStatus] = useState<{ connected: boolean; pending: number } | null>(null)
  const [props, setProps] = useState<Proposal[]>([])
  const [info, setInfo] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setStatus(await c.gmailStatus())
      setProps((await c.gmailProposals()).proposals)
    } catch (e) {
      setInfo({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }, [c])
  useEffect(() => {
    refresh()
  }, [refresh])

  async function scan() {
    setBusy(true)
    setInfo(null)
    try {
      const r = await c.gmailScan()
      setProps(r.proposals)
      setInfo({ ok: true, text: `Revisé ${r.scanned} correos nuevos; ${r.unmatched} no eran sobre tus postulaciones.` })
    } catch (e) {
      setInfo({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }
  async function resolve(p: Proposal, approve: boolean) {
    setBusy(true)
    try {
      const r = await c.resolveProposal(p.messageId, approve)
      setProps((cur) => cur.filter((x) => x.messageId !== p.messageId))
      if (r.applied) {
        notify()
        onChanged?.()
      }
    } catch (e) {
      setInfo({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  if (!status) return <Scope className={className}>{info ? <div className="jobai-err">{info.text}</div> : <p className="jobai-muted">Cargando…</p>}</Scope>
  return (
    <Scope className={className}>
      <div className="jobai-row" style={{ marginBottom: 12 }}>
        {status.connected ? (
          <button className="jobai-btn primary" disabled={busy} onClick={scan}>{busy ? "Revisando…" : "Revisar correo"}</button>
        ) : (
          <a className="jobai-btn primary" href={c.gmailConnectUrl()} target="_blank" rel="noopener noreferrer" onClick={() => setTimeout(refresh, 15000)}>Conectar Gmail (solo lectura)</a>
        )}
        <span className="jobai-muted">Los cambios propuestos no se escriben hasta que los apruebes.</span>
      </div>
      {info && <div className={info.ok ? "jobai-ok" : "jobai-err"}>{info.text}</div>}
      <div className="jobai-tablewrap">
        <table>
          <thead><tr><th>Correo</th><th>Postulación</th><th>Cambio propuesto</th><th>Evidencia</th><th></th></tr></thead>
          <tbody>
            {props.map((p) => (
              <tr key={p.messageId}>
                <td><div>{p.subject}</div><div className="jobai-muted">{p.from} · {p.date}</div></td>
                <td><b>{p.company}</b><div className="jobai-muted">{p.role}</div></td>
                <td>
                  {p.kind === "change" ? <b>{p.fromStatus} → {p.toStatus}</b> : p.kind === "conflict" ? <span style={{ color: "#b91c1c" }}>Conflicto</span> : <span className="jobai-muted">Sin cambio</span>}
                  <div className="jobai-muted">{p.reason}</div>
                </td>
                <td className="jobai-muted" style={{ maxWidth: 320 }}>“{p.evidence}”</td>
                <td>
                  <div className="jobai-row">
                    {p.kind === "change" && <button className="jobai-btn primary" disabled={busy} onClick={() => resolve(p, true)}>Aprobar</button>}
                    <button className="jobai-btn" disabled={busy} onClick={() => resolve(p, false)}>Descartar</button>
                  </div>
                </td>
              </tr>
            ))}
            {!props.length && <tr><td colSpan={5} className="jobai-muted">No hay propuestas pendientes.</td></tr>}
          </tbody>
        </table>
      </div>
    </Scope>
  )
}
