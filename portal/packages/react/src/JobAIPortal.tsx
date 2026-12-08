"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { JobAIClient, type Application, type PipelineJob, type Proposal, type Stats } from "./api.js"
import { ApplicationDrawer } from "./ApplicationDrawer.js"
import { Dashboard } from "./charts.js"
import { PreferencesForm } from "./Preferences.js"
import { ProfileFiles } from "./Profile.js"
import { CSS, STATUS_COLORS } from "./styles.js"

export interface JobAIPortalProps {
  /** Where @jobai/portal-core is mounted, e.g. "/api/jobai". */
  apiBase: string
  /** Sent as X-JobAI-Token on writes when the handler was created with a token. */
  token?: string
  title?: string
  /** Show the built-in header (turn off when your panel already has one). */
  showHeader?: boolean
  /** Which tabs to show and in what order. Default: all. Each tab is also exported as its own component. */
  tabs?: JobAITab[]
  /** Override tab labels, e.g. { pipeline: "Jobs" }. */
  labels?: Partial<Record<JobAITab, string>>
}

export type JobAITab = "dashboard" | "applications" | "pipeline" | "mail" | "preferences" | "profile"
type Tab = JobAITab
const ALL_TABS: Tab[] = ["dashboard", "applications", "pipeline", "mail", "preferences", "profile"]
const DEFAULT_LABELS: Record<Tab, string> = {
  dashboard: "Tablero", applications: "Postulaciones", pipeline: "Vacantes nuevas", mail: "Correo", preferences: "Preferencias", profile: "Perfil",
}

export function JobAIPortal({ apiBase, token, title = "JobAI · Postulaciones", showHeader = true, tabs = ALL_TABS, labels }: JobAIPortalProps) {
  const client = useMemo(() => new JobAIClient(apiBase.replace(/\/$/, ""), token), [apiBase, token])
  const [tab, setTab] = useState<Tab>(tabs[0] ?? "dashboard")
  const [dbEnabled, setDbEnabled] = useState(false)
  const [syncMsg, setSyncMsg] = useState<string | null>(null)
  useEffect(() => {
    client.syncStatus().then((r) => setDbEnabled(r.enabled)).catch(() => setDbEnabled(false))
  }, [client])
  async function syncNow() {
    setSyncMsg("Sincronizando…")
    try {
      const r = (await client.sync()) as { applications?: { inserted: number; updated: number }; jobs?: { inserted: number; updated: number } }
      const a = r.applications, j = r.jobs
      setSyncMsg(`BD al día: ${(a?.inserted ?? 0) + (a?.updated ?? 0)} postulaciones y ${(j?.inserted ?? 0) + (j?.updated ?? 0)} vacantes actualizadas.`)
    } catch (e) {
      setSyncMsg(`No se pudo sincronizar: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const [apps, setApps] = useState<Application[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Application | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await client.applications()
      setApps(r.applications)
      setStats(r.stats)
      setError(null)
      setOpen((cur) => (cur ? r.applications.find((a) => a.id === cur.id) ?? null : null))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [client])
  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="jobai">
      <style>{CSS}</style>
      {showHeader && (
        <div className="jobai-top">
          <h1>{title}</h1>
          <div className="jobai-row">
            {syncMsg && <span className="jobai-muted">{syncMsg}</span>}
            {dbEnabled && <button className="jobai-btn" onClick={syncNow}>Sincronizar BD</button>}
            <button className="jobai-btn" onClick={load}>Actualizar</button>
          </div>
        </div>
      )}
      <div className="jobai-tabs" role="tablist">
        {tabs.map((k) => (
          <button key={k} role="tab" className="jobai-tab" aria-selected={tab === k} onClick={() => setTab(k)}>{labels?.[k] ?? DEFAULT_LABELS[k]}</button>
        ))}
      </div>
      <div className="jobai-body">
        {error && <div className="jobai-err">No se pudo cargar: {error}</div>}
        {tab === "dashboard" && stats && <Dashboard stats={stats} />}
        {tab === "applications" && <ApplicationsTable apps={apps} onOpen={setOpen} />}
        {tab === "pipeline" && <Pipeline client={client} />}
        {tab === "mail" && <Mail client={client} onChanged={load} />}
        {tab === "preferences" && <PreferencesForm client={client} />}
        {tab === "profile" && <ProfileFiles client={client} />}
      </div>
      {open && <ApplicationDrawer key={open.id} client={client} app={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  )
}

export function ApplicationsTable({ apps, onOpen }: { apps: Application[]; onOpen: (a: Application) => void }) {
  const [bucket, setBucket] = useState("")
  const [sector, setSector] = useState("")
  const [q, setQ] = useState("")
  const sectors = [...new Set(apps.map((a) => a.sector || "Sin sector"))].sort()
  const rows = apps
    .filter((a) => !bucket || a.bucket === bucket)
    .filter((a) => !sector || (a.sector || "Sin sector") === sector)
    .filter((a) => !q || `${a.company} ${a.role} ${a.sector}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || a.company.localeCompare(b.company))
  return (
    <>
      <div className="jobai-filters">
        <select value={bucket} onChange={(e) => setBucket(e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {Object.keys(STATUS_COLORS).map((b) => <option key={b}>{b}</option>)}
        </select>
        <select value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
          <option value="">Todos los sectores</option>
          {sectors.map((s) => <option key={s}>{s}</option>)}
        </select>
        <input type="search" placeholder="Empresa, rol o sector" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
      </div>
      <div className="jobai-tablewrap">
        <table>
          <thead>
            <tr><th>Fecha</th><th>Empresa</th><th>Rol</th><th>Sector</th><th>Estado</th><th>Fit</th><th>Docs</th><th>Notas</th></tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} onClick={() => onOpen(a)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen(a)}>
                <td>{a.date || "—"}</td>
                <td><b>{a.company}</b></td>
                <td>{a.role}</td>
                <td>{a.sector || "—"}</td>
                <td><span className="jobai-pill" style={{ background: STATUS_COLORS[a.bucket] }}>{a.status}</span></td>
                <td>{a.fit ?? "—"}</td>
                <td>{a.documents.filter((d) => d.pdf).length}/2</td>
                <td title={a.notes} className="jobai-muted">{a.notes.length > 80 ? a.notes.slice(0, 80) + "…" : a.notes || "—"}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="jobai-muted">Sin resultados.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Pipeline({ client }: { client: JobAIClient }) {
  const [jobs, setJobs] = useState<PipelineJob[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    client.pipeline().then((r) => setJobs(r.jobs)).catch((e) => setErr(String(e.message ?? e)))
  }, [client])
  if (err) return <div className="jobai-err">{err}</div>
  if (!jobs) return <p className="jobai-muted">Cargando…</p>
  return (
    <>
      <p className="jobai-muted" style={{ marginTop: 0 }}>
        Vacantes encontradas por /scrape que aún no tienen postulación. Para preparar CV y carta de una, pídeselo a Claude Code con su enlace.
      </p>
      <div className="jobai-tablewrap">
        <table>
          <thead><tr><th>Puntaje</th><th>Empresa</th><th>Vacante</th><th>Ubicación</th><th>Vista</th><th>Portal</th><th></th></tr></thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.key} style={{ cursor: "default" }}>
                <td>{j.rankScore ?? (j.fit ? `fit ${j.fit}` : "—")}</td>
                <td><b>{j.company}</b></td>
                <td>{j.title}{j.gaps.length ? <div className="jobai-muted" title={j.gaps.join("\n")}>Brechas: {j.gaps[0]}</div> : null}</td>
                <td>{j.location ?? "—"}</td>
                <td>{j.firstSeen ?? "—"}</td>
                <td className="jobai-muted">{j.portal ?? "—"}</td>
                <td>{/^https?:\/\//.test(j.url) && <a className="jobai-btn" href={j.url} target="_blank" rel="noopener noreferrer">Ver</a>}</td>
              </tr>
            ))}
            {!jobs.length && <tr><td colSpan={7} className="jobai-muted">No hay vacantes pendientes. Corre /scrape.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Mail({ client, onChanged }: { client: JobAIClient; onChanged: () => void }) {
  const [status, setStatus] = useState<{ connected: boolean; pending: number } | null>(null)
  const [props, setProps] = useState<Proposal[]>([])
  const [info, setInfo] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setStatus(await client.gmailStatus())
      setProps((await client.gmailProposals()).proposals)
    } catch (e) {
      setInfo({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }, [client])
  useEffect(() => {
    refresh()
  }, [refresh])

  async function scan() {
    setBusy(true)
    setInfo(null)
    try {
      const r = await client.gmailScan()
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
      const r = await client.resolveProposal(p.messageId, approve)
      setProps((cur) => cur.filter((x) => x.messageId !== p.messageId))
      if (r.applied) onChanged()
    } catch (e) {
      setInfo({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  if (!status) return info ? <div className="jobai-err">{info.text}</div> : <p className="jobai-muted">Cargando…</p>
  return (
    <>
      <div className="jobai-row" style={{ marginBottom: 12 }}>
        {status.connected ? (
          <button className="jobai-btn primary" disabled={busy} onClick={scan}>{busy ? "Revisando…" : "Revisar correo"}</button>
        ) : (
          <a className="jobai-btn primary" href={client.gmailConnectUrl()} target="_blank" rel="noopener noreferrer" onClick={() => setTimeout(refresh, 15000)}>Conectar Gmail (solo lectura)</a>
        )}
        <span className="jobai-muted">Los cambios propuestos no se escriben hasta que los apruebes.</span>
      </div>
      {info && <div className={info.ok ? "jobai-ok" : "jobai-err"}>{info.text}</div>}
      <div className="jobai-tablewrap">
        <table>
          <thead><tr><th>Correo</th><th>Postulación</th><th>Cambio propuesto</th><th>Evidencia</th><th></th></tr></thead>
          <tbody>
            {props.map((p) => (
              <tr key={p.messageId} style={{ cursor: "default" }}>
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
    </>
  )
}
