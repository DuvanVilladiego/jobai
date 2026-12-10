"use client"

import { useEffect, useState, type ReactNode } from "react"
import type { FxRate, JobAIClient, Preferences, PreferencesResponse } from "./api.js"
import { Scope, useJobAIClient } from "./context.js"

const cop = (n: number) => "COP " + Math.round(n).toLocaleString("es-CO")
const usd = (n: number) => "USD " + Math.round(n).toLocaleString("en-US")

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
      {children}
      {hint && <div className="jobai-muted" style={{ fontSize: 12, marginTop: 3 }}>{hint}</div>}
    </label>
  )
}

function Money({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(value.toLocaleString("es-CO"))
  useEffect(() => setText(value.toLocaleString("es-CO")), [value])
  return (
    <input
      inputMode="numeric"
      value={text}
      style={{ width: 180 }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const n = Number(text.replace(/[^\d]/g, ""))
        if (Number.isFinite(n)) onChange(n)
        else setText(value.toLocaleString("es-CO"))
      }}
    />
  )
}

function Num({ value, onChange, min, max, step = 1 }: { value: number; onChange: (n: number) => void; min: number; max: number; step?: number }) {
  return <input type="number" value={value} min={min} max={max} step={step} style={{ width: 100 }} onChange={(e) => onChange(Number(e.target.value))} />
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (b: boolean) => void; label: string }) {
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, cursor: "pointer" }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function ListInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join(", "))
  useEffect(() => setText(value.join(", ")), [value])
  return (
    <input
      value={text}
      placeholder={placeholder}
      style={{ width: "100%" }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split(",").map((s) => s.trim()).filter(Boolean))}
    />
  )
}

export interface PreferencesFormProps {
  client?: JobAIClient
  className?: string
}

/** Editor for preferences.json: salary floors, contract, work mode, sectors, companies, freelance, routine. Docs: docs/preferences-form.md */
export function PreferencesForm({ client: clientProp, className }: PreferencesFormProps) {
  const client = useJobAIClient(clientProp)
  const [loaded, setLoaded] = useState<PreferencesResponse | null>(null)
  const [p, setP] = useState<Preferences | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string; problems?: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [fx, setFx] = useState<FxRate | null>(null)

  useEffect(() => {
    client.preferences().then((r) => {
      setLoaded(r)
      setFx(r.fx)
      setP(structuredClone(r.preferences))
    }).catch((e) => setMsg({ ok: false, text: String(e.message ?? e) }))
  }, [client])

  if (!p || !loaded) return <Scope className={className}>{msg ? <div className="jobai-err">{msg.text}</div> : <p className="jobai-muted">Cargando…</p>}</Scope>

  const set = <K extends keyof Preferences>(section: K, patch: Partial<Preferences[K]>) =>
    setP((cur) => (cur ? { ...cur, [section]: { ...(cur[section] as object), ...patch } } : cur))
  const dirty = JSON.stringify(p) !== JSON.stringify(loaded.preferences)
  const s = p.salary
  const rate = s.fx_mode === "live" && fx ? fx.rate : s.cop_per_usd
  const grossContractor = Math.round(s.contractor_net_min_monthly / (1 - s.contractor_overhead_pct / 100) / 100_000) * 100_000

  async function save() {
    setBusy(true)
    setMsg(null)
    try {
      const r = await client.savePreferences(p!, loaded!.exists ? loaded!.preferences.updated_at : null)
      setLoaded(r)
      setP(structuredClone(r.preferences))
      setMsg({ ok: true, text: "Preferencias guardadas. /rank, /apply y la rutina diaria las usan desde la próxima corrida." })
    } catch (e: any) {
      setMsg({ ok: false, text: e.message ?? String(e), problems: e.problems })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Scope className={className}>
      <div className="jobai-row" style={{ marginBottom: 12, justifyContent: "space-between" }}>
        <span className="jobai-muted">
          {loaded.exists ? `Guardadas el ${new Date(loaded.preferences.updated_at ?? "").toLocaleString("es-CO")}` : "Aún no guardadas: se muestran valores por defecto. Ajústalos y pulsa Guardar."}
        </span>
        <div className="jobai-row">
          <button className="jobai-btn" disabled={!dirty || busy} onClick={() => setP(structuredClone(loaded.preferences))}>Descartar cambios</button>
          <button className="jobai-btn primary" disabled={(!dirty && loaded.exists) || busy} onClick={save}>{busy ? "Guardando…" : "Guardar"}</button>
        </div>
      </div>
      {msg && (
        <div className={msg.ok ? "jobai-ok" : "jobai-err"}>
          {msg.problems?.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{msg.problems.map((x) => <li key={x}>{x}</li>)}</ul> : msg.text}
        </div>
      )}

      <div className="jobai-grid">
        <div className="jobai-panel">
          <h3>Salario (mensual, COP)</h3>
          <Field label="Salario actual"><Money value={s.current_monthly} onChange={(n) => set("salary", { current_monthly: n })} /></Field>
          <Field label="Mínimo aceptable (contrato indefinido)" hint={`≈ ${usd(s.min_monthly_permanent / rate)}/mes. Por debajo, la vacante se descarta.`}>
            <Money value={s.min_monthly_permanent} onChange={(n) => set("salary", { min_monthly_permanent: n })} />
          </Field>
          <Field label="Aspiración (lo que pides cuando preguntan)" hint="Vacío: Claude te pregunta antes de escribir una cifra en un formulario.">
            <div className="jobai-row">
              <Money value={s.target_monthly ?? 0} onChange={(n) => set("salary", { target_monthly: n > 0 ? n : null })} />
              {s.target_monthly !== null && <span className="jobai-muted">≈ {usd(s.target_monthly / rate)}</span>}
            </div>
          </Field>
          <Field label="Tasa de cambio (COP por USD)">
            <select value={s.fx_mode} onChange={(e) => set("salary", { fx_mode: e.target.value as Preferences["salary"]["fx_mode"] })}>
              <option value="live">Del momento (TRM oficial)</option>
              <option value="manual">Fija (la defino yo)</option>
            </select>
            {s.fx_mode === "live" ? (
              <div className="jobai-row" style={{ marginTop: 6 }}>
                {fx ? (
                  <span>
                    <b>{fx.rate.toLocaleString("es-CO", { maximumFractionDigits: 2 })}</b>{" "}
                    <span className="jobai-muted">
                      {fx.source === "trm" ? "TRM Superfinanciera" : fx.source === "open.er-api" ? "mercado (respaldo)" : "última conocida"}
                      {fx.valid_for ? ` · vigente ${fx.valid_for}` : ""}{fx.stale ? " · sin conexión, valor anterior" : ""}
                    </span>
                  </span>
                ) : (
                  <span className="jobai-muted">No se pudo consultar; se usa la tasa fija {s.cop_per_usd.toLocaleString("es-CO")}.</span>
                )}
                <button type="button" className="jobai-btn" onClick={() => client.fx(true).then((r) => setFx(r.fx)).catch(() => undefined)}>Actualizar</button>
              </div>
            ) : (
              <div style={{ marginTop: 6 }}><Num value={s.cop_per_usd} min={1000} max={10000} step={50} onChange={(n) => set("salary", { cop_per_usd: n })} /></div>
            )}
            <div className="jobai-muted" style={{ fontSize: 12, marginTop: 3 }}>Para comparar salarios publicados en dólares.</div>
          </Field>
          <Field label="Nota de negociación">
            <input value={s.negotiable_note} style={{ width: "100%" }} placeholder="p. ej. negociable si hay bono o auxilio de educación" onChange={(e) => set("salary", { negotiable_note: e.target.value })} />
          </Field>
        </div>

        <div className="jobai-panel">
          <h3>Contrato</h3>
          <Check checked={p.contract.permanent_required} onChange={(b) => set("contract", { permanent_required: b })} label="Exigir contrato indefinido" />
          <Check checked={p.contract.contractor_allowed_if_pay_clears} onChange={(b) => set("contract", { contractor_allowed_if_pay_clears: b })} label="Aceptar prestación de servicios / contractor si paga lo suficiente" />
          {p.contract.contractor_allowed_if_pay_clears && (
            <>
              <Field label="Neto mínimo como contractor" hint={`Tras pagar seguridad social y prestaciones. El doble de tu salario actual sería ${cop(s.current_monthly * 2)}.`}>
                <Money value={s.contractor_net_min_monthly} onChange={(n) => set("salary", { contractor_net_min_monthly: n })} />
              </Field>
              <Field label="Costos que asumes como contractor (%)">
                <Num value={s.contractor_overhead_pct} min={0} max={60} onChange={(n) => set("salary", { contractor_overhead_pct: n })} />
              </Field>
              <p className="jobai-muted" style={{ margin: 0 }}>Bruto mínimo para aceptar: <b>{cop(grossContractor)}</b> (≈ {usd(grossContractor / rate)}/mes)</p>
            </>
          )}
          <h3 style={{ marginTop: 16 }}>Beneficios</h3>
          <Check checked={p.benefits.extra_legal_preferred} onChange={(b) => set("benefits", { extra_legal_preferred: b })} label="Preferir empresas con beneficios extralegales" />
        </div>

        <div className="jobai-panel">
          <h3>Modalidad</h3>
          <Field label="Trabajo remoto">
            <select value={p.work_mode.remote} onChange={(e) => set("work_mode", { remote: e.target.value as Preferences["work_mode"]["remote"] })}>
              <option value="preferred">Preferido (acepto híbrido limitado)</option>
              <option value="required">Obligatorio (solo 100 % remoto)</option>
            </select>
          </Field>
          {p.work_mode.remote === "preferred" && (
            <div className="jobai-row" style={{ alignItems: "flex-start" }}>
              <Field label="Ciudad para híbrido"><input value={p.work_mode.hybrid_city} onChange={(e) => set("work_mode", { hybrid_city: e.target.value })} /></Field>
              <Field label="Días máximos en oficina / semana"><Num value={p.work_mode.hybrid_max_office_days} min={0} max={5} onChange={(n) => set("work_mode", { hybrid_max_office_days: n })} /></Field>
            </div>
          )}
          <Check checked={p.work_mode.relocation} onChange={(b) => set("work_mode", { relocation: b })} label="Dispuesto a reubicarme" />
          <Field label="Viajes frecuentes">
            <select value={p.work_mode.travel} onChange={(e) => set("work_mode", { travel: e.target.value as Preferences["work_mode"]["travel"] })}>
              <option value="ok">Aceptables</option>
              <option value="flag">Avisarme antes</option>
              <option value="no">Descartar</option>
            </select>
          </Field>
          <h3 style={{ marginTop: 16 }}>Idioma</h3>
          <div className="jobai-row">
            <Field label="Nivel de inglés">
              <select value={p.language.english_level} onChange={(e) => set("language", { english_level: e.target.value as Preferences["language"]["english_level"] })}>
                {["A2", "B1", "B2", "C1", "C2"].map((l) => <option key={l}>{l}</option>)}
              </select>
            </Field>
          </div>
          <Check checked={p.language.prefer_bilingual} onChange={(b) => set("language", { prefer_bilingual: b })} label="Preferir cargos bilingües (inglés y español)" />
        </div>

        <div className="jobai-panel">
          <h3>Roles, sectores y empresas</h3>
          <Field label="Roles objetivo" hint="Separados por comas."><ListInput value={p.roles.targets} onChange={(v) => set("roles", { targets: v })} /></Field>
          <Field label="Seniority mínima">
            <select value={p.roles.min_seniority} onChange={(e) => set("roles", { min_seniority: e.target.value as Preferences["roles"]["min_seniority"] })}>
              <option value="junior">Junior</option><option value="mid">Mid</option><option value="senior">Senior</option>
            </select>
          </Field>
          <Field label="Sectores preferidos"><ListInput value={p.sectors.preferred} onChange={(v) => set("sectors", { preferred: v })} /></Field>
          <Field label="Sectores excluidos"><ListInput value={p.sectors.excluded} onChange={(v) => set("sectors", { excluded: v })} /></Field>
          <Field label="Tamaño de empresa preferido">
            <div className="jobai-row">
              {(["large", "medium", "small", "startup"] as const).map((z) => (
                <Check key={z} label={{ large: "Grande", medium: "Mediana", small: "Pequeña", startup: "Startup" }[z]} checked={p.companies.sizes.includes(z)}
                  onChange={(b) => set("companies", { sizes: b ? [...p.companies.sizes, z] : p.companies.sizes.filter((x) => x !== z) })} />
              ))}
            </div>
          </Field>
          <Field label="Empresas excluidas" hint="Nunca aparecen en vacantes ni se postula a ellas."><ListInput value={p.companies.excluded} onChange={(v) => set("companies", { excluded: v })} /></Field>
        </div>

        <div className="jobai-panel">
          <h3>Trabajo secundario / freelance</h3>
          <Check checked={p.freelance.enabled} onChange={(b) => set("freelance", { enabled: b })} label="Buscar también trabajo freelance en paralelo (100 % remoto)" />
          {p.freelance.enabled && (
            <>
              <div className="jobai-row">
                <Field label="Horas / semana, mín."><Num value={p.freelance.hours_min} min={0} max={40} onChange={(n) => set("freelance", { hours_min: n })} /></Field>
                <Field label="máx."><Num value={p.freelance.hours_max} min={0} max={40} onChange={(n) => set("freelance", { hours_max: n })} /></Field>
              </div>
              <Field label="Tarifa mínima (USD / hora)" hint={`≈ ${cop(p.freelance.min_rate_usd_hour * rate)} por hora`}>
                <Num value={p.freelance.min_rate_usd_hour} min={0} max={1000} onChange={(n) => set("freelance", { min_rate_usd_hour: n })} />
              </Field>
              <Check checked={p.freelance.allow_exclusivity} onChange={(b) => set("freelance", { allow_exclusivity: b })} label="Aceptar cláusulas de exclusividad" />
            </>
          )}
        </div>

        <div className="jobai-panel">
          <h3>Enlaces para postular</h3>
          <Field label="LinkedIn" hint="Claude lo escribe cuando el formulario pide tu LinkedIn.">
            <input type="url" value={p.apply.linkedin_url} style={{ width: "100%" }} placeholder="https://www.linkedin.com/in/…" onChange={(e) => set("apply", { linkedin_url: e.target.value.trim() })} />
          </Field>
          <Field label="Portafolio" hint="GitHub, sitio personal o portafolio. Vacío: Claude no inventa uno.">
            <input type="url" value={p.apply.portfolio_url} style={{ width: "100%" }} placeholder="https://…" onChange={(e) => set("apply", { portfolio_url: e.target.value.trim() })} />
          </Field>
          <Field label="Máximo de vacantes a preparar por vez" hint="Tope de cada cola de Preparar (CV y carta). Van primero las de mejor fit; las demás quedan en pending.">
            <Num value={p.apply.max_prepare} min={1} max={200} onChange={(n) => set("apply", { max_prepare: n })} />
          </Field>
          <Field label="Borrar CV y carta tras días sin noticias" hint="Postulaciones enviadas (applied o no_response) sin ninguna novedad fechada en ese tiempo: se borran su CV y su carta (no las plantillas). 0: nunca.">
            <Num value={p.apply.stale_days} min={0} max={365} onChange={(n) => set("apply", { stale_days: n })} />
          </Field>
          <Field label="Sesiones de Claude en paralelo" hint="La lista se reparte entre ellas y cada una prepara su parte. Máximo 5.">
            <Num value={p.apply.workers} min={1} max={5} onChange={(n) => set("apply", { workers: n })} />
          </Field>
        </div>

        <div className="jobai-panel">
          <h3>Rutina diaria</h3>
          <Check checked={p.routine.enabled} onChange={(b) => set("routine", { enabled: b })} label="Preparar CV y carta automáticamente cada día" />
          {p.routine.enabled && (
            <>
              <Field label="Vacantes por día"><Num value={p.routine.per_day} min={1} max={10} onChange={(n) => set("routine", { per_day: n })} /></Field>
              <Check checked={p.routine.weekdays_only} onChange={(b) => set("routine", { weekdays_only: b })} label="Solo de lunes a viernes" />
            </>
          )}
          <h3 style={{ marginTop: 16 }}>Notas para Claude</h3>
          <textarea rows={4} style={{ width: "100%" }} value={p.notes} placeholder="Cualquier otra preferencia: tecnologías que no quieres, horarios, etc."
            onChange={(e) => setP({ ...p, notes: e.target.value })} />
        </div>
      </div>
    </Scope>
  )
}
