"use client"

// Small action buttons for a custom header. Docs: docs/toolbar.md

import { useEffect, useState } from "react"
import type { JobAIClient } from "./api.js"
import { Scope, useJobAIClient, useNotifyChanged } from "./context.js"

export interface ButtonProps {
  client?: JobAIClient
  className?: string
  label?: string
}

/** Refetches every connected component (inside a JobAIProvider). */
export function RefreshButton({ className, label = "Actualizar" }: Omit<ButtonProps, "client">) {
  const notify = useNotifyChanged()
  return (
    <Scope className={className}>
      <button className="jobai-btn" onClick={notify}>{label}</button>
    </Scope>
  )
}

/** Pushes the files to the optional database mirror. Renders nothing when no database is configured. */
export function SyncButton({ client, className, label = "Sincronizar BD" }: ButtonProps) {
  const c = useJobAIClient(client)
  const [enabled, setEnabled] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    c.syncStatus().then((r) => setEnabled(r.enabled)).catch(() => setEnabled(false))
  }, [c])
  if (!enabled) return null

  async function sync() {
    setMsg("Sincronizando…")
    try {
      const r = (await c.sync()) as { applications?: { inserted: number; updated: number }; jobs?: { inserted: number; updated: number } }
      const a = r.applications, j = r.jobs
      setMsg(`BD al día: ${(a?.inserted ?? 0) + (a?.updated ?? 0)} postulaciones y ${(j?.inserted ?? 0) + (j?.updated ?? 0)} vacantes actualizadas.`)
    } catch (e) {
      setMsg(`No se pudo sincronizar: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return (
    <Scope className={className ? `jobai-row ${className}` : "jobai-row"}>
      {msg && <span className="jobai-muted">{msg}</span>}
      <button className="jobai-btn" onClick={sync}>{label}</button>
    </Scope>
  )
}
