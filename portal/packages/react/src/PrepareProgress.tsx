"use client"

// Progress of the running "Preparar" queue (CV and letter drafted by parallel Claude sessions),
// with a sound and a desktop notification when it finishes. Docs: docs/prepare-progress.md

import { useEffect, useRef, useState } from "react"
import type { JobAIClient, PrepareStatus } from "./api.js"
import { Scope, useJobAIClient, useJobAIContext } from "./context.js"

export interface PrepareProgressProps {
  client?: JobAIClient
  className?: string
  /** Play a short chime when the queue finishes (default true). */
  sound?: boolean
  /** Poll interval while a queue runs, in ms (default 3000). */
  interval?: number
}

/** Ask once for permission to show a desktop notification when a queue finishes. Call it from a click. */
export function askNotificationPermission() {
  if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {})
}

function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    ;[660, 880, 1320].forEach((freq, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = "sine"
      o.frequency.value = freq
      const t = ctx.currentTime + i * 0.18
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.4)
    })
    setTimeout(() => ctx.close().catch(() => {}), 1500)
  } catch {
    // audio blocked by the browser: the on-page notice still shows
  }
}

function notify(s: PrepareStatus) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return
  try {
    new Notification("JobAI: preparación terminada", { body: `${s.done} de ${s.total} vacantes listas o descartadas.` })
  } catch {
    // some browsers only allow notifications from a service worker
  }
}

export function PrepareProgress({ client, className, sound = true, interval = 3000 }: PrepareProgressProps) {
  const c = useJobAIClient(client)
  const version = useJobAIContext()?.version ?? 0
  const [s, setS] = useState<PrepareStatus | null>(null)
  const [closed, setClosed] = useState<string | null>(null)
  const wasRunning = useRef(false)

  useEffect(() => {
    let stop = false
    const load = () =>
      c.prepareStatus()
        .then((r) => {
          if (stop) return
          const p = r.prepare
          if (p && p.finished && wasRunning.current) {
            if (sound) chime()
            notify(p)
          }
          wasRunning.current = Boolean(p && !p.finished)
          setS(p)
        })
        .catch(() => {})
    load()
    const t = setInterval(() => {
      if (wasRunning.current) load()
    }, Math.max(1000, interval))
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [c, version, interval, sound])

  if (!s || closed === s.startedAt) return null
  return (
    <Scope className={className}>
      <div className={s.finished ? "jobai-ok" : "jobai-bulk"} role="status" aria-live="polite" style={{ padding: "8px 12px" }}>
        <div className="jobai-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <b>
            {s.finished
              ? `Preparación terminada: ${s.done} de ${s.total} vacantes (${s.percent}%).`
              : `Preparando ${s.total} vacante${s.total === 1 ? "" : "s"} con ${s.workers} sesi${s.workers === 1 ? "ón" : "ones"} de Claude: ${s.done} de ${s.total} (${s.percent}%)`}
          </b>
          {s.finished && (
            <button className="jobai-btn" onClick={() => setClosed(s.startedAt)}>Cerrar</button>
          )}
        </div>
        <div style={{ height: 8, background: "var(--line)", borderRadius: 4, marginTop: 6, overflow: "hidden" }}>
          <div style={{ width: `${s.percent}%`, height: "100%", background: "var(--accent)", transition: "width .4s" }} />
        </div>
        {s.finished && s.done < s.total && (
          <p className="jobai-muted" style={{ margin: "6px 0 0" }}>
            Las que faltan quedaron sin terminar (error o lectura fallida); revisa las ventanas minimizadas "JobAI - Preparar".
          </p>
        )}
      </div>
    </Scope>
  )
}
