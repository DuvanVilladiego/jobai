"use client"

// Jobs found by /scrape that have no application yet. Docs: docs/pipeline.md

import { useEffect, useState } from "react"
import type { JobAIClient, PipelineJob } from "./api.js"
import { Scope, useJobAIClient } from "./context.js"

export interface PipelineProps {
  client?: JobAIClient
  className?: string
  /** Show the explanatory sentence above the table (default true). */
  intro?: boolean
  /** Show at most this many jobs (default: all). */
  limit?: number
}

export function Pipeline({ client, className, intro = true, limit }: PipelineProps) {
  const c = useJobAIClient(client)
  const [jobs, setJobs] = useState<PipelineJob[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    c.pipeline().then((r) => setJobs(r.jobs)).catch((e) => setErr(String(e.message ?? e)))
  }, [c])
  if (err) return <Scope className={className}><div className="jobai-err">{err}</div></Scope>
  if (!jobs) return <Scope className={className}><p className="jobai-muted">Cargando…</p></Scope>
  const shown = limit ? jobs.slice(0, limit) : jobs
  return (
    <Scope className={className}>
      {intro && (
        <p className="jobai-muted" style={{ marginTop: 0 }}>
          Vacantes encontradas por /scrape que aún no tienen postulación. Para preparar CV y carta de una, pídeselo a Claude Code con su enlace.
        </p>
      )}
      <div className="jobai-tablewrap">
        <table>
          <thead><tr><th>Puntaje</th><th>Empresa</th><th>Vacante</th><th>Ubicación</th><th>Vista</th><th>Portal</th><th></th></tr></thead>
          <tbody>
            {shown.map((j) => (
              <tr key={j.key}>
                <td>{j.rankScore ?? (j.fit ? `fit ${j.fit}` : "—")}</td>
                <td><b>{j.company}</b></td>
                <td>{j.title}{j.gaps.length ? <div className="jobai-muted" title={j.gaps.join("\n")}>Brechas: {j.gaps[0]}</div> : null}</td>
                <td>{j.location ?? "—"}</td>
                <td>{j.firstSeen ?? "—"}</td>
                <td className="jobai-muted">{j.portal ?? "—"}</td>
                <td>{/^https?:\/\//.test(j.url) && <a className="jobai-btn" href={j.url} target="_blank" rel="noopener noreferrer">Ver</a>}</td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={7} className="jobai-muted">No hay vacantes pendientes. Corre /scrape.</td></tr>}
          </tbody>
        </table>
      </div>
    </Scope>
  )
}
