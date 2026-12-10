"use client"

// Table of tracked applications with status/sector/text filters, and block actions on the
// selected rows (prepare many pending rows, apply to many drafted rows, discard).
// Docs: docs/applications-table.md

import { useState, type ReactNode } from "react"
import type { Application, JobAIClient } from "./api.js"
import { ApplicationDrawer } from "./ApplicationDrawer.js"
import { askNotificationPermission } from "./PrepareProgress.js"
import { Scope, useApplications, useJobAIClient } from "./context.js"
import { STATUS_COLORS } from "./styles.js"

export type ApplicationColumn = "date" | "company" | "role" | "sector" | "status" | "fit" | "docs" | "notes"
export const APPLICATION_COLUMNS: ApplicationColumn[] = ["date", "company", "role", "sector", "status", "fit", "docs", "notes"]

const HEADERS: Record<ApplicationColumn, string> = {
  date: "Fecha", company: "Empresa", role: "Rol", sector: "Sector", status: "Estado", fit: "Fit", docs: "Docs", notes: "Notas",
}

function cell(a: Application, col: ApplicationColumn): ReactNode {
  switch (col) {
    case "date": return a.date || "—"
    case "company": return <b>{a.company}</b>
    case "role": return a.role
    case "sector": return a.sector || "—"
    case "status": return <span className="jobai-pill" style={{ background: STATUS_COLORS[a.bucket] }}>{a.status}</span>
    case "fit": return a.fit ?? "—"
    case "docs": return `${a.documents.filter((d) => d.pdf).length}/2`
    case "notes": return a.notes.length > 80 ? a.notes.slice(0, 80) + "…" : a.notes || "—"
  }
}

export interface ApplicationsTableProps {
  /** Rows to show. Omit to load them (from the JobAIProvider, or with `client`). */
  apps?: Application[]
  /** Called when a row is opened. Omit to open the built-in ApplicationDrawer. */
  onOpen?: (app: Application) => void
  /** Columns and their order. Default: all of APPLICATION_COLUMNS. */
  columns?: ApplicationColumn[]
  /** Show the status/sector/search filters (default true). */
  filters?: boolean
  /**
   * Checkboxes and block actions (Preparar / Aplicar con Claude / Descartar on many rows).
   * Default: on when the table loads its own rows; needs a provider or `client`.
   */
  bulk?: boolean
  client?: JobAIClient
  className?: string
}

/** Rows moved in from the Vacantes nuevas view (their notes start with that marker), optionally only today's. */
function fromPipeline(a: Application, today: boolean): boolean {
  const m = a.notes.match(/Vacantes nuevas (\d{4}-\d{2}-\d{2})/)
  if (!m) return false
  if (!today) return true
  const d = new Date()
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  return m[1] === local || m[1] === d.toISOString().slice(0, 10)
}

/** Most drafted rows one "Aplicar con Claude" block opens in the browser (the server enforces it). Preparing has no limit: it runs as a queue. */
export const BATCH_MAX = 15

function BulkBar({ selected, client, onDone }: { selected: Application[]; client?: JobAIClient; onDone: (clear: boolean) => void }) {
  const c = useJobAIClient(client)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const pending = selected.filter((a) => a.status === "pending")
  const drafted = selected.filter((a) => a.status === "drafted")

  const run = async (rows: Application[], task: "draft" | "apply") => {
    const limited = task === "apply" ? rows.slice(0, BATCH_MAX) : rows
    const ids = limited.map((a) => a.id)
    const extra = rows.length > limited.length ? ` Solo van las primeras ${BATCH_MAX}; lanza el resto en otro bloque.` : ""
    setBusy(true)
    setMsg(null)
    if (task === "draft") askNotificationPermission()
    try {
      const r = await c.batch(ids, task, true)
      setMsg({
        ok: true,
        text: task === "draft"
          ? `Preparando ${r.count} vacante${r.count === 1 ? "" : "s"} con sesiones de Claude en paralelo (ventanas minimizadas). Cada una pasa a drafted al quedar lista y el avance se ve arriba, en vivo.${r.skipped ? ` ${r.skipped} no necesitaban documentos y se omitieron.` : ""}${r.left ? ` Por el máximo configurado en Preferencias, ${r.left} quedan en pending (van primero las de mejor fit).` : ""}`
          : `Claude Code se abrió en una ventana nueva con ${r.count} vacante${r.count === 1 ? "" : "s"} para llenar los formularios sin enviarlos.${extra}`,
      })
      onDone(false)
    } catch (e) {
      const err = e as Error
      if (/LAUNCH|cannot start/i.test(err.message)) {
        const r = await c.batch(ids, task, false)
        await navigator.clipboard?.writeText(r.prompt)
        setMsg({ ok: true, text: `Este servidor no puede abrir Claude Code: copié la instrucción para ${r.count} vacantes. Pégala en Claude Code.${extra}` })
      } else setMsg({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const discard = async () => {
    if (!window.confirm(`¿Descartar ${pending.length} vacante${pending.length === 1 ? "" : "s"} pendiente${pending.length === 1 ? "" : "s"}?`)) return
    setBusy(true)
    setMsg(null)
    let done = 0
    const failed: string[] = []
    for (const a of pending) {
      try {
        await c.setStatus(a, "discarded", "descartada en bloque")
        done++
      } catch {
        failed.push(a.company)
      }
    }
    setBusy(false)
    setMsg({ ok: !failed.length, text: `${done} descartada${done === 1 ? "" : "s"}.${failed.length ? ` No se pudo con: ${failed.join(", ")} (recarga e inténtalo de nuevo).` : ""}` })
    onDone(false)
  }

  return (
    <div className="jobai-bulk">
      <div className="jobai-filters" style={{ alignItems: "center" }}>
        <b>{selected.length} seleccionada{selected.length === 1 ? "" : "s"}</b>
        <button className="jobai-btn primary" disabled={busy || !pending.length} onClick={() => run(pending, "draft")} title="Corre /apply en las que aún no tienen todos sus documentos, repartidas entre sesiones de Claude en paralelo; solo genera los documentos que faltan">
          Preparar postulaciones ({pending.length})
        </button>
        <button className="jobai-btn primary" disabled={busy || !drafted.length} onClick={() => run(drafted, "apply")} title="Una sola sesión de Claude Code con el navegador llena cada formulario, sin enviarlo">
          Aplicar con Claude ({drafted.length})
        </button>
        <button className="jobai-btn danger" disabled={busy || !pending.length} onClick={discard}>
          Descartar ({pending.length})
        </button>
        <button className="jobai-btn" disabled={busy} onClick={() => onDone(true)}>Quitar selección</button>
      </div>
      {msg && <div className={msg.ok ? "jobai-ok" : "jobai-err"}>{msg.text}</div>}
    </div>
  )
}

/** Deletes extra pending copies of postings tracked twice (same posting link id, or same company and role). */
function DedupeButton({ client, onDone }: { client?: JobAIClient; onDone: (text: string, ok: boolean) => void }) {
  const c = useJobAIClient(client)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      const r = await c.removeDuplicates()
      const list = r.removed.map((d) => `${d.company} (${d.role})`).join(", ")
      const left = r.conflicts.length
        ? ` Quedan ${r.conflicts.length} repetidas que ya avanzaron más allá de pending y no borré: ${r.conflicts.map((d) => d.company).join(", ")}.`
        : ""
      onDone(r.removed.length ? `Borré ${r.removed.length} duplicada${r.removed.length === 1 ? "" : "s"}: ${list}.${left}` : `No hay duplicadas.${left}`, true)
    } catch (e) {
      onDone((e as Error).message, false)
    } finally {
      setBusy(false)
    }
  }
  return (
    <button className="jobai-btn" disabled={busy} onClick={run} title="Borra las filas pending repetidas de una vacante que ya está en el seguimiento">
      Quitar duplicadas
    </button>
  )
}

export function ApplicationsTable({ apps, onOpen, columns = APPLICATION_COLUMNS, filters = true, bulk, client, className }: ApplicationsTableProps) {
  const loaded = useApplications(client, { enabled: !apps })
  const list = apps ?? loaded.applications
  const [bucket, setBucket] = useState("")
  const [sector, setSector] = useState("")
  const [q, setQ] = useState("")
  const [origin, setOrigin] = useState("")
  const [open, setOpen] = useState<Application | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const withBulk = bulk ?? !apps
  const current = open ? list.find((a) => a.id === open.id) ?? open : null

  const sectors = [...new Set(list.map((a) => a.sector || "Sin sector"))].sort()
  const rows = list
    .filter((a) => !bucket || a.bucket === bucket)
    .filter((a) => !sector || (a.sector || "Sin sector") === sector)
    .filter((a) => !origin || fromPipeline(a, origin === "today"))
    .filter((a) => !q || `${a.company} ${a.role} ${a.sector}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1) || b.date.localeCompare(a.date) || a.company.localeCompare(b.company))
  const openRow = onOpen ?? setOpen
  const selected = list.filter((a) => sel.has(a.id))
  const allSel = rows.length > 0 && rows.every((a) => sel.has(a.id))
  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })

  return (
    <Scope className={className}>
      {!apps && loaded.error && <div className="jobai-err">No se pudo cargar: {loaded.error}</div>}
      {filters && (
        <div className="jobai-filters">
          <select value={bucket} onChange={(e) => setBucket(e.target.value)} aria-label="Estado">
            <option value="">Todos los estados</option>
            {Object.keys(STATUS_COLORS).map((b) => <option key={b}>{b}</option>)}
          </select>
          <select value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
            <option value="">Todos los sectores</option>
            {sectors.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select value={origin} onChange={(e) => setOrigin(e.target.value)} aria-label="Origen">
            <option value="">Todos los orígenes</option>
            <option value="pipeline">Desde Vacantes nuevas</option>
            <option value="today">Desde Vacantes nuevas, hoy</option>
          </select>
          <input type="search" placeholder="Empresa, rol o sector" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
          {withBulk && (
            <DedupeButton
              client={client}
              onDone={(text, ok) => {
                setNote({ ok, text })
                setSel(new Set()) // row ids shift after a deletion
                if (!apps) loaded.reload()
              }}
            />
          )}
        </div>
      )}
      {note && <div className={note.ok ? "jobai-ok" : "jobai-err"}>{note.text}</div>}
      {withBulk && selected.length > 0 && (
        <BulkBar
          selected={selected}
          client={client}
          onDone={(clear) => {
            if (clear) setSel(new Set())
            if (!apps) loaded.reload()
          }}
        />
      )}
      <div className="jobai-tablewrap">
        <table>
          <thead>
            <tr>
              {withBulk && (
                <th><input type="checkbox" aria-label="Seleccionar las filas visibles" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((a) => a.id)))} /></th>
              )}
              {columns.map((c) => <th key={c}>{HEADERS[c]}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="jobai-click" onClick={() => openRow(a)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openRow(a)}>
                {withBulk && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`Seleccionar ${a.company}`} checked={sel.has(a.id)} onChange={() => toggle(a.id)} onKeyDown={(e) => e.stopPropagation()} />
                  </td>
                )}
                {columns.map((c) => (
                  <td key={c} className={c === "notes" ? "jobai-muted" : undefined} title={c === "notes" ? a.notes : undefined}>{cell(a, c)}</td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={columns.length + (withBulk ? 1 : 0)} className="jobai-muted">{!apps && loaded.loading ? "Cargando…" : "Sin resultados."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {!onOpen && current && (
        <ApplicationDrawer key={current.id} client={client} app={current} onClose={() => setOpen(null)} onChanged={apps ? undefined : loaded.reload} />
      )}
    </Scope>
  )
}
