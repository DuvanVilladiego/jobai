"use client"

import { STATUS_COLORS } from "./styles.js"
import type { Stats } from "./api.js"

export function Doughnut({ data }: { data: [string, number][] }) {
  const items = data.filter(([, v]) => v > 0)
  const total = items.reduce((s, [, v]) => s + v, 0)
  const cx = 100, cy = 100, R = 82, r = 50
  let a0 = -Math.PI / 2
  const arcs = items.map(([k, v]) => {
    if (v === total) return <circle key={k} cx={cx} cy={cy} r={(R + r) / 2} fill="none" stroke={STATUS_COLORS[k]} strokeWidth={R - r}><title>{`${k}: ${v}`}</title></circle>
    const a1 = a0 + (2 * Math.PI * v) / total
    const large = a1 - a0 > Math.PI ? 1 : 0
    const p = (a: number, rad: number) => `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`
    const d = `M${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1, R)} L${p(a1, r)} A${r},${r} 0 ${large} 0 ${p(a0, r)} Z`
    a0 = a1
    return <path key={k} d={d} fill={STATUS_COLORS[k]}><title>{`${k}: ${v}`}</title></path>
  })
  const label = "Estados: " + items.map(([k, v]) => `${v} ${k}`).join(", ")
  return (
    <svg viewBox="0 0 400 200" role="img" aria-label={label}>
      {arcs}
      <text x={cx} y={cy - 2} textAnchor="middle" style={{ fontSize: 26, fontWeight: 700 }}>{total}</text>
      <text x={cx} y={cy + 18} textAnchor="middle" fill="#64748b">filas</text>
      {items.map(([k, v], i) => (
        <g key={k} transform={`translate(220,${24 + i * 24})`}>
          <rect width={14} height={14} rx={3} fill={STATUS_COLORS[k]} />
          <text x={22} y={12}>{`${k}: ${v}`}</text>
        </g>
      ))}
    </svg>
  )
}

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

export function Dashboard({ stats }: { stats: Stats }) {
  const cards: [string, number, string][] = [
    ["Enviadas", stats.sent, "#0f172a"],
    ["Borradores", stats.drafted, STATUS_COLORS.Drafted],
    ["Activas", stats.byBucket.Active, STATUS_COLORS.Active],
    ["Entrevista", stats.byBucket.Interview, STATUS_COLORS.Interview],
    ["Oferta", stats.byBucket.Offer, STATUS_COLORS.Offer],
    ["Contratado", stats.byBucket.Hired, STATUS_COLORS.Hired],
    ["Cerradas", stats.byBucket["Rejected/Closed"], STATUS_COLORS["Rejected/Closed"]],
  ]
  const sectors = Object.entries(stats.bySector).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const channels = (["portal", "online", "referral", "other"] as const).map((k) => [k, stats.byChannel[k] ?? 0] as [string, number])
  return (
    <>
      <div className="jobai-cards">
        {cards.map(([k, v, c]) => (
          <div key={k} className="jobai-card" style={{ borderLeftColor: c }}>
            <div className="jobai-num">{v}</div>
            <div className="jobai-lbl">{k}</div>
          </div>
        ))}
      </div>
      <div className="jobai-grid">
        <div className="jobai-panel"><h3>Estados</h3><Doughnut data={Object.entries(stats.byBucket) as [string, number][]} /></div>
        <div className="jobai-panel"><h3>Enviadas por sector</h3><HBars data={sectors} color={() => "#3b82f6"} label="Por sector" /></div>
        <div className="jobai-panel"><h3>Enviadas por canal</h3><HBars data={channels} color={() => "#0ea5e9"} label="Por canal" labelWidth={110} /></div>
        <div className="jobai-panel">
          <h3>Embudo</h3>
          <HBars data={stats.funnel.map((f) => [f.stage, f.count] as [string, number])} color={(k) => FUNNEL_COLORS[k] ?? "#3b82f6"} label="Embudo" labelWidth={110} />
          <p className="jobai-muted" style={{ margin: "6px 0 0" }}>
            Pasaron el filtro de CV: {stats.pastScreenPct}% · Tasa de rechazo: {stats.rejectionRate === null ? "sin resultados finales aún" : `${stats.rejectionRate}%`}
          </p>
        </div>
      </div>
    </>
  )
}
