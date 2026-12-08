"use client"

// Table of tracked applications with status/sector/text filters. Docs: docs/applications-table.md

import { useState, type ReactNode } from "react"
import type { Application, JobAIClient } from "./api.js"
import { ApplicationDrawer } from "./ApplicationDrawer.js"
import { Scope, useApplications } from "./context.js"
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
  client?: JobAIClient
  className?: string
}

export function ApplicationsTable({ apps, onOpen, columns = APPLICATION_COLUMNS, filters = true, client, className }: ApplicationsTableProps) {
  const loaded = useApplications(client, { enabled: !apps })
  const list = apps ?? loaded.applications
  const [bucket, setBucket] = useState("")
  const [sector, setSector] = useState("")
  const [q, setQ] = useState("")
  const [open, setOpen] = useState<Application | null>(null)
  const current = open ? list.find((a) => a.id === open.id) ?? open : null

  const sectors = [...new Set(list.map((a) => a.sector || "Sin sector"))].sort()
  const rows = list
    .filter((a) => !bucket || a.bucket === bucket)
    .filter((a) => !sector || (a.sector || "Sin sector") === sector)
    .filter((a) => !q || `${a.company} ${a.role} ${a.sector}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || a.company.localeCompare(b.company))
  const openRow = onOpen ?? setOpen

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
          <input type="search" placeholder="Empresa, rol o sector" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
        </div>
      )}
      <div className="jobai-tablewrap">
        <table>
          <thead>
            <tr>{columns.map((c) => <th key={c}>{HEADERS[c]}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="jobai-click" onClick={() => openRow(a)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openRow(a)}>
                {columns.map((c) => (
                  <td key={c} className={c === "notes" ? "jobai-muted" : undefined} title={c === "notes" ? a.notes : undefined}>{cell(a, c)}</td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={columns.length} className="jobai-muted">{!apps && loaded.loading ? "Cargando…" : "Sin resultados."}</td></tr>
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
