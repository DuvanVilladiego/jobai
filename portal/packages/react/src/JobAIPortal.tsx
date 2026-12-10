"use client"

// The ready-made panel: header + tabs, built only from the public components, so
// anything it shows can be rebuilt in your own layout. Docs: docs/jobai-portal.md

import { useState, type ReactNode } from "react"
import type { JobAIClient } from "./api.js"
import { ApplicationsTable } from "./ApplicationsTable.js"
import { Dashboard } from "./charts.js"
import { JobAIProvider, useApplications, useJobAIContext } from "./context.js"
import { Mail } from "./Mail.js"
import { Pipeline } from "./Pipeline.js"
import { PrepareProgress } from "./PrepareProgress.js"
import { PreferencesForm } from "./Preferences.js"
import { ProfileFiles } from "./Profile.js"
import { RefreshButton, SyncButton } from "./Toolbar.js"

export type JobAITab = "dashboard" | "applications" | "pipeline" | "mail" | "preferences" | "profile"
export const JOBAI_TABS: JobAITab[] = ["dashboard", "applications", "pipeline", "mail", "preferences", "profile"]
export const DEFAULT_TAB_LABELS: Record<JobAITab, string> = {
  dashboard: "Tablero", applications: "Postulaciones", pipeline: "Vacantes nuevas", mail: "Correo", preferences: "Preferencias", profile: "Perfil",
}

/** A tab of your own, shown after the built-in ones (or wherever you list its id in `tabs`). */
export interface JobAICustomTab {
  id: string
  label: string
  content: ReactNode
}

export interface JobAIPortalProps {
  /** Where @jobai/portal-core is mounted, e.g. "/api/jobai". Not needed inside a JobAIProvider. */
  apiBase?: string
  /** Sent as X-JobAI-Token on writes when the handler was created with a token. */
  token?: string
  /** A client you built yourself; takes precedence over apiBase/token. */
  client?: JobAIClient
  title?: string
  /** Show the built-in header (turn off when your panel already has one). */
  showHeader?: boolean
  /** Which tabs to show and in what order: built-in ids and the ids of `extraTabs`. Default: all built-in, then extras. */
  tabs?: (JobAITab | string)[]
  /** Override tab labels, e.g. { pipeline: "Jobs" }. */
  labels?: Partial<Record<JobAITab, string>>
  /** Extra tabs with your own content (any component of this library, or yours). */
  extraTabs?: JobAICustomTab[]
  /** Inject the default stylesheet (default true). */
  styles?: boolean
  className?: string
}

const BUILT_IN: Record<JobAITab, () => ReactNode> = {
  dashboard: () => <Dashboard />,
  applications: () => <ApplicationsTable />,
  pipeline: () => <Pipeline />,
  mail: () => <Mail />,
  preferences: () => <PreferencesForm />,
  profile: () => <ProfileFiles />,
}

export function JobAIPortal(props: JobAIPortalProps) {
  const parent = useJobAIContext()
  if (parent && !props.apiBase && !props.client) return <PortalBody {...props} />
  return (
    <JobAIProvider apiBase={props.apiBase} token={props.token} client={props.client} styles={props.styles}>
      <PortalBody {...props} />
    </JobAIProvider>
  )
}

function PortalBody({ title = "JobAI · Postulaciones", showHeader = true, tabs, labels, extraTabs = [], className }: JobAIPortalProps) {
  const order = tabs ?? [...JOBAI_TABS, ...extraTabs.map((t) => t.id)]
  const [tab, setTab] = useState(order[0] ?? "dashboard")
  const { error } = useApplications()
  const extra = new Map(extraTabs.map((t) => [t.id, t]))
  const label = (id: string) => extra.get(id)?.label ?? labels?.[id as JobAITab] ?? DEFAULT_TAB_LABELS[id as JobAITab] ?? id
  const content = (id: string) => extra.get(id)?.content ?? BUILT_IN[id as JobAITab]?.() ?? null

  return (
    <div className={className ? `jobai jobai-portal ${className}` : "jobai jobai-portal"}>
      {showHeader && (
        <div className="jobai-top">
          <h1>{title}</h1>
          <div className="jobai-row">
            <SyncButton />
            <RefreshButton />
          </div>
        </div>
      )}
      <div className="jobai-tabs" role="tablist">
        {order.map((k) => (
          <button key={k} role="tab" className="jobai-tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label(k)}</button>
        ))}
      </div>
      <div className="jobai-body" role="tabpanel">
        {error && <div className="jobai-err">No se pudo cargar: {error}</div>}
        <PrepareProgress />
        {content(tab)}
      </div>
    </div>
  )
}
