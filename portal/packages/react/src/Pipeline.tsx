"use client"

// Jobs found by /scrape that are not in the tracker yet. Select some (or all) and move
// them to follow-up as pending rows. Docs: docs/pipeline.md

import { useCallback, useEffect, useState } from "react"
import type { JobAIClient, PipelineJob } from "./api.js"
import { Scope, useJobAIClient, useJobAIContext, useNotifyChanged } from "./context.js"
import { askNotificationPermission } from "./PrepareProgress.js"

export interface PipelineProps {
  client?: JobAIClient
  className?: string
  /** Show the explanatory sentence above the table (default true). */
  intro?: boolean
  /** Show at most this many jobs (default: all). */
  limit?: number
  /** Show the checkboxes and the "move to follow-up" buttons (default true). */
  actions?: boolean
}

const alertOf = (j: PipelineJob): string | null => {
  const a: string[] = []
  if (j.locationVerdict && j.locationVerdict !== "PASS") a.push(`Ubicación ${j.locationVerdict}`)
  if (j.languageGate && j.languageGate !== "PASS") a.push(`Idioma ${j.languageGate}`)
  return a.length ? a.join(" · ") : null
}

export function Pipeline({ client, className, intro = true, limit, actions = true }: PipelineProps) {
  const c = useJobAIClient(client)
  const changed = useNotifyChanged()
  const version = useJobAIContext()?.version ?? 0 // bumps on every change, including live ones
  const [jobs, setJobs] = useState<PipelineJob[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [moved, setMoved] = useState<{ company: string; role: string }[]>([])
  const [prepare, setPrepare] = useState(true)
  const load = useCallback(() => {
    c.pipeline().then((r) => setJobs(r.jobs)).catch((e) => setErr(String(e.message ?? e)))
  }, [c])
  useEffect(load, [load, version])

  const track = async (keys: string[] | "all") => {
    setBusy(true)
    setMsg(null)
    setErr(null)
    try {
      if (prepare) askNotificationPermission()
      const r = await c.trackPipeline(keys, prepare)
      let text = `${r.added} vacante${r.added === 1 ? "" : "s"} pasada${r.added === 1 ? "" : "s"} a Postulaciones.${r.skipped ? ` ${r.skipped} ya estaban.` : ""}${r.duplicatesRemoved ? ` Borré ${r.duplicatesRemoved} duplicada${r.duplicatesRemoved === 1 ? "" : "s"}.` : ""}`
      if (r.prepared) {
        if (r.prepared.launched) text += ` Preparando CV y carta de ${r.prepared.count} con sesiones de Claude en paralelo; cada una pasa a drafted al quedar lista y el avance se ve arriba, en vivo.${r.prepared.left ? ` Por el máximo configurado en Preferencias, otras ${r.prepared.left} quedan en pending.` : ""}`
        else {
          await navigator.clipboard?.writeText(r.prepared.prompt)
          text += ` Este servidor no puede abrir Claude Code: copié la instrucción para preparar ${r.prepared.count}; pégala en Claude Code.`
        }
      } else text += ` Quedan en pending; en Postulaciones usa el filtro "Desde Vacantes nuevas" para verlas.`
      setMsg(text)
      setMoved(r.rows)
      setSel(new Set())
      load()
      changed()
    } catch (e) {
      setErr(String((e as Error).message ?? e))
    } finally {
      setBusy(false)
    }
  }

  if (err && !jobs) return <Scope className={className}><div className="jobai-err">{err}</div></Scope>
  if (!jobs) return <Scope className={className}><p className="jobai-muted">Cargando…</p></Scope>
  const shown = limit ? jobs.slice(0, limit) : jobs
  const allSel = shown.length > 0 && shown.every((j) => sel.has(j.key))
  const toggle = (k: string) => setSel((s) => {
    const n = new Set(s)
    if (n.has(k)) n.delete(k)
    else n.add(k)
    return n
  })
  return (
    <Scope className={className}>
      {intro && (
        <p className="jobai-muted" style={{ marginTop: 0 }}>
          Vacantes encontradas por /scrape que aún no están en el seguimiento. Pásalas a Postulaciones como <b>pending</b> y desde allí prepara o aplica varias a la vez.
        </p>
      )}
      {err && <div className="jobai-err">{err}</div>}
      {msg && (
        <div className="jobai-ok">
          {msg}
          {moved.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary>Ver las {moved.length} movidas</summary>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {moved.map((m, i) => <li key={i}><b>{m.company}</b>: {m.role}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
      {actions && jobs.length > 0 && (
        <div className="jobai-filters">
          <button className="jobai-btn primary" disabled={busy || !sel.size} onClick={() => track([...sel])}>
            Pasar a seguimiento ({sel.size})
          </button>
          <button className="jobai-btn" disabled={busy} onClick={() => track("all")}>
            Pasar todas ({jobs.length})
          </button>
          <label className="jobai-muted" style={{ display: "inline-flex", alignItems: "center", gap: 6 }} title="Corre /apply en las vacantes movidas, repartidas entre sesiones de Claude en paralelo; cada una pasa a drafted">
            <input type="checkbox" checked={prepare} onChange={(e) => setPrepare(e.target.checked)} />
            Preparar CV y carta al pasarlas
          </label>
        </div>
      )}
      <div className="jobai-tablewrap">
        <table>
          <thead>
            <tr>
              {actions && (
                <th><input type="checkbox" aria-label="Seleccionar todas" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(shown.map((j) => j.key)))} /></th>
              )}
              <th>Puntaje</th><th>Empresa</th><th>Vacante</th><th>Ubicación</th><th>Vista</th><th>Portal</th><th></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((j) => (
              <tr key={j.key}>
                {actions && <td><input type="checkbox" aria-label={`Seleccionar ${j.company}`} checked={sel.has(j.key)} onChange={() => toggle(j.key)} /></td>}
                <td>{j.rankScore ?? (j.fit ? `fit ${j.fit}` : "—")}</td>
                <td><b>{j.company}</b></td>
                <td>
                  {j.title}
                  {alertOf(j) && <div className="jobai-muted" title={j.languageNote ?? undefined}>⚠ {alertOf(j)}</div>}
                  {j.gaps.length ? <div className="jobai-muted" title={j.gaps.join("\n")}>Brechas: {j.gaps[0]}</div> : null}
                </td>
                <td>{j.location && !/^(PASS|FAIL|FLAG)$/.test(j.location) ? j.location : "—"}</td>
                <td>{j.firstSeen ?? "—"}</td>
                <td className="jobai-muted">{j.portal ?? "—"}</td>
                <td>{/^https?:\/\//.test(j.url) && <a className="jobai-btn" href={j.url} target="_blank" rel="noopener noreferrer">Ver</a>}</td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={actions ? 8 : 7} className="jobai-muted">No hay vacantes nuevas: todas están en el seguimiento. Corre /scrape para buscar más.</td></tr>}
          </tbody>
        </table>
      </div>
    </Scope>
  )
}
