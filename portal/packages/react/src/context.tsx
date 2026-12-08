"use client"

// Shared plumbing for every component: the API client, one cached copy of the
// applications list, a "something changed" signal, and the scoped stylesheet.
// Docs: docs/provider.md

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { JobAIClient, type Application, type Stats } from "./api.js"
import { CSS } from "./styles.js"

export interface ApplicationsState {
  applications: Application[]
  stats: Stats | null
  error: string | null
  loading: boolean
}

interface JobAIContextValue {
  client: JobAIClient
  /** Increments after every write, so connected components refetch. */
  version: number
  notifyChanged: () => void
  applications: ApplicationsState
  /** A component asked for the applications list: start loading it. */
  wantApplications: () => void
}

const JobAIContext = createContext<JobAIContextValue | null>(null)

const EMPTY: ApplicationsState = { applications: [], stats: null, error: null, loading: true }
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export interface JobAIProviderProps {
  /** Where @jobai/portal-core is mounted, e.g. "/api/jobai". Required unless `client` is given. */
  apiBase?: string
  /** Sent as X-JobAI-Token on writes. */
  token?: string
  /** A client you built yourself (custom fetch, tests). Takes precedence over apiBase/token. */
  client?: JobAIClient
  /** Inject the default stylesheet (default true). Set false to style the jobai-* classes yourself. */
  styles?: boolean
  children?: ReactNode
}

export function JobAIProvider({ apiBase, token, client, styles = true, children }: JobAIProviderProps) {
  const c = useMemo(() => {
    if (client) return client
    if (!apiBase) throw new Error("JobAIProvider: pass apiBase or client")
    return new JobAIClient(apiBase.replace(/\/$/, ""), token)
  }, [client, apiBase, token])

  const [version, setVersion] = useState(0)
  const notifyChanged = useCallback(() => setVersion((v) => v + 1), [])

  // The applications list is loaded once here and shared, so a custom panel with
  // a table, cards and charts makes one request, not one per component.
  const [wanted, setWanted] = useState(false)
  const wantApplications = useCallback(() => setWanted(true), [])
  const [applications, setApplications] = useState<ApplicationsState>(EMPTY)
  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    setApplications((s) => ({ ...s, loading: true }))
    c.applications()
      .then((r) => !cancelled && setApplications({ applications: r.applications, stats: r.stats, error: null, loading: false }))
      .catch((e) => !cancelled && setApplications((s) => ({ ...s, error: message(e), loading: false })))
    return () => {
      cancelled = true
    }
  }, [c, version, wanted])

  const value = useMemo(
    () => ({ client: c, version, notifyChanged, applications, wantApplications }),
    [c, version, notifyChanged, applications, wantApplications],
  )
  return (
    <JobAIContext.Provider value={value}>
      {styles && <JobAIStyles />}
      {children}
    </JobAIContext.Provider>
  )
}

/** The default stylesheet as a <style> element (works inside a Shadow DOM too). */
export function JobAIStyles() {
  return <style data-jobai="">{CSS}</style>
}

/** The provider's value, or null outside a JobAIProvider. */
export function useJobAIContext(): JobAIContextValue | null {
  return useContext(JobAIContext)
}

/** The API client: the one passed in, else the provider's. Throws when there is neither. */
export function useJobAIClient(client?: JobAIClient): JobAIClient {
  const ctx = useContext(JobAIContext)
  const c = client ?? ctx?.client
  if (!c) throw new Error("JobAI: wrap the component in <JobAIProvider apiBase=...> or pass it a client")
  return c
}

/** Tell connected components that data changed (refetch). No-op outside a provider. */
export function useNotifyChanged(): () => void {
  const ctx = useContext(JobAIContext)
  return ctx?.notifyChanged ?? noop
}
const noop = () => {}

/**
 * Applications and their statistics. Inside a JobAIProvider the list is shared and
 * refetched after every write; with only a `client` it is loaded for this component.
 */
export function useApplications(client?: JobAIClient, options: { enabled?: boolean } = {}): ApplicationsState & { reload: () => void } {
  const enabled = options.enabled ?? true
  const ctx = useContext(JobAIContext)
  const shared = !client && ctx ? ctx : null
  // Only a component that actually loads needs a connection; one given its data does not.
  const c = client ?? ctx?.client ?? null
  if (enabled && !c) throw new Error("JobAI: wrap the component in <JobAIProvider apiBase=...> or pass it a client")

  useEffect(() => {
    if (enabled) shared?.wantApplications()
  }, [shared, enabled])

  const [tick, setTick] = useState(0)
  const [local, setLocal] = useState<ApplicationsState>(EMPTY)
  useEffect(() => {
    if (shared || !enabled || !c) return
    let cancelled = false
    c.applications()
      .then((r) => !cancelled && setLocal({ applications: r.applications, stats: r.stats, error: null, loading: false }))
      .catch((e) => !cancelled && setLocal((s) => ({ ...s, error: message(e), loading: false })))
    return () => {
      cancelled = true
    }
  }, [shared, enabled, c, tick])

  const notify = shared?.notifyChanged
  const reload = useCallback(() => (notify ? notify() : setTick((t) => t + 1)), [notify])
  return { ...(shared ? shared.applications : local), reload }
}

/**
 * Root element of every component: carries the `jobai` scope class, plus the
 * stylesheet when the component is used without a JobAIProvider.
 */
export function Scope({ className, children, as: Tag = "div" }: { className?: string; children?: ReactNode; as?: "div" | "section" }) {
  const styled = useHasStyles()
  return (
    <Tag className={className ? `jobai ${className}` : "jobai"}>
      {!styled && <JobAIStyles />}
      <StyledContext.Provider value={true}>{children}</StyledContext.Provider>
    </Tag>
  )
}

/** True when a provider or an outer component already put the stylesheet in the tree. */
const StyledContext = createContext(false)
export function useHasStyles(): boolean {
  const ctx = useContext(JobAIContext)
  return useContext(StyledContext) || !!ctx
}
