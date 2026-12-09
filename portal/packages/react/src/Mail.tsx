"use client"

// Gmail: connect (read-only), scan, and approve or discard proposed status changes. Docs: docs/mail.md

import { useCallback, useEffect, useRef, useState } from "react"
import type { GmailScanJob, JobAIClient, Proposal } from "./api.js"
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
  const [status, setStatus] = useState<{ connected: boolean; accounts: string[]; pending: number } | null>(null)
  const [props, setProps] = useState<Proposal[]>([])
  const [info, setInfo] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  // The scan runs on the server; this view only shows it, so leaving and coming back keeps it.
  const [job, setJob] = useState<GmailScanJob | null>(null)
  const scanning = job?.running === true
  const lastProgress = useRef(-1)

  const refresh = useCallback(async () => {
    try {
      const st = await c.gmailStatus()
      setStatus(st)
      setJob(st.scan)
      setProps((await c.gmailProposals()).proposals)
    } catch (e) {
      setInfo({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }, [c])
  useEffect(() => {
    refresh()
  }, [refresh])

  // Poll while a scan runs; proposals are saved as it goes, so reload them when they grow.
  useEffect(() => {
    if (!scanning) return
    let alive = true
    const t = setInterval(async () => {
      try {
        const { scan } = await c.gmailScanStatus()
        if (!alive) return
        setJob(scan)
        const n = scan?.progress?.proposals ?? 0
        if (!scan?.running || n !== lastProgress.current) {
          lastProgress.current = n
          setProps((await c.gmailProposals()).proposals)
        }
      } catch {
        /* keep polling: a transient error should not stop the view */
      }
    }, 2000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [c, scanning])

  async function scan() {
    setInfo(null)
    lastProgress.current = -1
    try {
      setJob((await c.gmailScan()).scan)
    } catch (e) {
      setInfo({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }

  const when = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "")
  const jobText = (j: GmailScanJob): { ok: boolean; text: string } | null => {
    if (j.running) {
      const p = j.progress
      if (!p) return { ok: true, text: "Revisando correo en segundo plano…" }
      const acct = p.accounts > 1 ? ` (cuenta ${p.accountIndex} de ${p.accounts})` : ""
      const count = p.total ? `: ${p.done} de ${p.total} correos` : ": buscando correos nuevos"
      return { ok: true, text: `Revisando ${p.account}${acct}${count}. Puedes ir a otro módulo; la revisión sigue.` }
    }
    if (j.error) return { ok: false, text: `La revisión de las ${when(j.finishedAt)} falló: ${j.error}` }
    const r = j.result
    if (!r) return null
    const failed = r.errors.length ? ` No pude revisar: ${r.errors.map((x) => `${x.account} (${x.error})`).join("; ")}.` : ""
    return {
      ok: !r.errors.length,
      text: `Revisión de las ${when(j.finishedAt)}: ${r.scanned} correos nuevos en ${r.accounts.length} ${r.accounts.length === 1 ? "cuenta" : "cuentas"}; ${r.unmatched} no eran sobre tus postulaciones.${failed}`,
    }
  }
  const progress = job ? jobText(job) : null
  async function disconnect(account: string) {
    setBusy(true)
    setInfo(null)
    try {
      const r = await c.gmailDisconnect(account)
      setStatus((cur) => (cur ? { ...cur, connected: r.connected, accounts: r.accounts } : cur))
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
        {status.connected && <button className="jobai-btn primary" disabled={scanning} onClick={scan}>{scanning ? "Revisando…" : "Revisar correo"}</button>}
        <a
          className={status.connected ? "jobai-btn" : "jobai-btn primary"}
          href={c.gmailConnectUrl()}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setTimeout(refresh, 15000)}
        >
          {status.connected ? "Agregar otra cuenta" : "Conectar Gmail (solo lectura)"}
        </a>
        {status.connected && <button className="jobai-btn" disabled={busy} onClick={refresh}>Actualizar</button>}
        <span className="jobai-muted">Los cambios propuestos no se escriben hasta que los apruebes.</span>
      </div>
      {status.accounts.length > 0 && (
        <div className="jobai-row" style={{ marginBottom: 12, flexWrap: "wrap" }}>
          <span className="jobai-muted">Cuentas conectadas:</span>
          {status.accounts.map((a) => (
            <span key={a} className="jobai-row" style={{ gap: 4 }}>
              <b>{a}</b>
              <button className="jobai-btn" disabled={busy || scanning} title={`Desconectar ${a}`} onClick={() => disconnect(a)}>Quitar</button>
            </span>
          ))}
        </div>
      )}
      {progress && <div className={progress.ok ? "jobai-ok" : "jobai-err"}>{progress.text}</div>}
      {info && <div className={info.ok ? "jobai-ok" : "jobai-err"}>{info.text}</div>}
      <div className="jobai-tablewrap">
        <table>
          <thead><tr><th>Correo</th><th>Postulación</th><th>Cambio propuesto</th><th>Evidencia</th><th></th></tr></thead>
          <tbody>
            {props.map((p) => (
              <tr key={p.messageId}>
                <td><div>{p.subject}</div><div className="jobai-muted">{p.from} · {p.date}{p.account && status.accounts.length > 1 ? ` · ${p.account}` : ""}</div></td>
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
