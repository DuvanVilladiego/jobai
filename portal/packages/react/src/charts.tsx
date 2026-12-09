"use client"

// Charts are hand-drawn SVG (no chart library). Docs: docs/dashboard.md, docs/charts.md

import type { ReactNode } from "react"
import type { JobAIClient, Stats } from "./api.js"
import { Scope, useApplications } from "./context.js"
import { STATUS_COLORS } from "./styles.js"

/** Ring chart coloured by application status bucket. `data` = [bucket, count] pairs. */
export function Doughnut({ data, colors = STATUS_COLORS }: { data: [string, number][]; colors?: Record<string, string> }) {
  const items = data.filter(([, v]) => v > 0)
  const total = items.reduce((s, [, v]) => s + v, 0)
  const cx = 100, cy = 100, R = 82, r = 50
  let a0 = -Math.PI / 2
  const arcs = items.map(([k, v]) => {
    if (v === total) return <circle key={k} cx={cx} cy={cy} r={(R + r) / 2} fill="none" stroke={colors[k]} strokeWidth={R - r}><title>{`${k}: ${v}`}</title></circle>
    const a1 = a0 + (2 * Math.PI * v) / total
    const large = a1 - a0 > Math.PI ? 1 : 0
    const p = (a: number, rad: number) => `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`
    const d = `M${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1, R)} L${p(a1, r)} A${r},${r} 0 ${large} 0 ${p(a0, r)} Z`
    a0 = a1
    return <path key={k} d={d} fill={colors[k]}><title>{`${k}: ${v}`}</title></path>
  })
  const label = "Estados: " + items.map(([k, v]) => `${v} ${k}`).join(", ")
  return (
    <svg viewBox="0 0 400 200" role="img" aria-label={label}>
      {arcs}
      <text x={cx} y={cy - 2} textAnchor="middle" style={{ fontSize: 26, fontWeight: 700 }}>{total}</text>
      <text x={cx} y={cy + 18} textAnchor="middle" fill="#64748b">filas</text>
      {items.map(([k, v], i) => (
        <g key={k} transform={`translate(220,${24 + i * 24})`}>
          <rect width={14} height={14} rx={3} fill={colors[k]} />
          <text x={22} y={12}>{`${k}: ${v}`}</text>
        </g>
      ))}
    </svg>
  )
}

/** Horizontal bars. `color` picks each bar's colour from its label. */
export function HBars({ data, color, label, labelWidth = 170 }: { data: [string, number][]; color: (k: string) => string; label: string; labelWidth?: number }) {
  if (!data.length) return <p className="jobai-muted">Sin datos todavía.</p>
  const max = Math.max(1, ...data.map(([, v]) => v))
  const W = 420, bw = W - labelWidth - 40
  return (
    <svg viewBox={`0 0 ${W} ${data.length * 30 + 10}`} role="img" aria-label={`${label}: ${data.map(([k, v]) => `${k} ${v}`).join(", ")}`}>
      {data.map(([k, v], i) => {
        const y = 8 + i * 30
        const w = v ? Math.max(2, (bw * v) / max) : 0
        return (
          <g key={k}>
            <text x={labelWidth - 8} y={y + 15} textAnchor="end">{k.length > 26 ? k.slice(0, 25) + "…" : k}</text>
            <rect x={labelWidth} y={y + 2} width={w} height={18} rx={4} fill={color(k)}><title>{`${k}: ${v}`}</title></rect>
            <text x={labelWidth + w + 6} y={y + 15}>{v}</text>
          </g>
        )
      })}
    </svg>
  )
}

const FUNNEL_COLORS: Record<string, string> = { Applied: "#3b82f6", Interview: "#f59e0b", Offer: "#8b5cf6", Hired: "#22c55e" }

/** Common props of the dashboard pieces: pass `stats`, or let them load it (provider or `client`). */
export interface StatsProps {
  stats?: Stats
  client?: JobAIClient
  className?: string
}

/** Uses the given stats, else loads them; renders nothing useful until they arrive. */
function useStats(stats?: Stats, client?: JobAIClient): { stats: Stats | null; fallback: ReactNode } {
  const loaded = useApplications(client, { enabled: !stats })
  const s = stats ?? loaded.stats
  const fallback = loaded.error ? <div className="jobai-err">{loaded.error}</div> : <p className="jobai-muted">Cargando…</p>
  return { stats: s, fallback }
}

/** Panel with a title, as used by every chart. */
export function ChartPanel({ title, children, className }: { title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={className ? `jobai-panel ${className}` : "jobai-panel"}>
      <h3>{title}</h3>
      {children}
    </div>
  )
}

/** The row of counter cards: sent, drafted and one per status bucket. */
export function StatCards({ stats, client, className }: StatsProps) {
  const { stats: s, fallback } = useStats(stats, client)
  if (!s) return <Scope className={className}>{fallback}</Scope>
  const cards: [string, number, string][] = [
    ["Enviadas", s.sent, "var(--ink)"],
    ["Pendientes", s.pending ?? 0, STATUS_COLORS.Pending],
    ["Borradores", s.drafted, STATUS_COLORS.Drafted],
    ["Activas", s.byBucket.Active, STATUS_COLORS.Active],
    ["Entrevista", s.byBucket.Interview, STATUS_COLORS.Interview],
    ["Oferta", s.byBucket.Offer, STATUS_COLORS.Offer],
    ["Contratado", s.byBucket.Hired, STATUS_COLORS.Hired],
    ["Cerradas", s.byBucket["Rejected/Closed"], STATUS_COLORS["Rejected/Closed"]],
  ]
  return (
    <Scope className={className}>
      <div className="jobai-cards">
        {cards.map(([k, v, c]) => (
          <div key={k} className="jobai-card" style={{ borderLeftColor: c }}>
            <div className="jobai-num">{v}</div>
            <div className="jobai-lbl">{k}</div>
          </div>
        ))}
      </div>
    </Scope>
  )
}

/** Doughnut of every application by status bucket. */
export function StatusChart({ stats, client, className, title = "Estados" }: StatsProps & { title?: ReactNode }) {
  const { stats: s, fallback } = useStats(stats, client)
  return (
    <Scope className={className}>
      <ChartPanel title={title}>{s ? <Doughnut data={Object.entries(s.byBucket) as [string, number][]} /> : fallback}</ChartPanel>
    </Scope>
  )
}

/** Sent applications per sector, largest first. */
export function SectorChart({ stats, client, className, title = "Enviadas por sector" }: StatsProps & { title?: ReactNode }) {
  const { stats: s, fallback } = useStats(stats, client)
  const data = s ? Object.entries(s.bySector).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) : []
  return (
    <Scope className={className}>
      <ChartPanel title={title}>{s ? <HBars data={data} color={() => "#3b82f6"} label="Por sector" /> : fallback}</ChartPanel>
    </Scope>
  )
}

/** Sent applications per channel: portal, online, referral, other. */
export function ChannelChart({ stats, client, className, title = "Enviadas por canal" }: StatsProps & { title?: ReactNode }) {
  const { stats: s, fallback } = useStats(stats, client)
  const data = s ? (["portal", "online", "referral", "other"] as const).map((k) => [k, s.byChannel[k] ?? 0] as [string, number]) : []
  return (
    <Scope className={className}>
      <ChartPanel title={title}>{s ? <HBars data={data} color={() => "#0ea5e9"} label="Por canal" labelWidth={110} /> : fallback}</ChartPanel>
    </Scope>
  )
}

/** Applied → Interview → Offer → Hired, with the screen-pass and rejection rates. */
export function FunnelChart({ stats, client, className, title = "Embudo" }: StatsProps & { title?: ReactNode }) {
  const { stats: s, fallback } = useStats(stats, client)
  return (
    <Scope className={className}>
      <ChartPanel title={title}>
        {s ? (
          <>
            <HBars data={s.funnel.map((f) => [f.stage, f.count] as [string, number])} color={(k) => FUNNEL_COLORS[k] ?? "#3b82f6"} label="Embudo" labelWidth={110} />
            <p className="jobai-muted" style={{ margin: "6px 0 0" }}>
              Pasaron el filtro de CV: {s.pastScreenPct}% · Tasa de rechazo: {s.rejectionRate === null ? "sin resultados finales aún" : `${s.rejectionRate}%`}
            </p>
          </>
        ) : (
          fallback
        )}
      </ChartPanel>
    </Scope>
  )
}

/** The default dashboard: StatCards on top, the four charts in a 2-column grid. */
export function Dashboard({ stats, client, className }: StatsProps) {
  const { stats: s, fallback } = useStats(stats, client)
  if (!s) return <Scope className={className}>{fallback}</Scope>
  return (
    <Scope className={className}>
      <StatCards stats={s} />
      <div className="jobai-grid">
        <StatusChart stats={s} />
        <SectorChart stats={s} />
        <ChannelChart stats={s} />
        <FunnelChart stats={s} />
      </div>
    </Scope>
  )
}
