// Typed client for the @jobai/portal-core HTTP API.

export type Bucket = "Pending" | "Drafted" | "Active" | "Interview" | "Offer" | "Hired" | "Rejected/Closed" | "Discarded"
export const STATUSES = ["pending", "drafted", "applied", "interview", "offer", "hired", "rejected", "no_response", "offer_declined", "withdrawn", "discarded"] as const

export interface DocRef {
  kind: "cv" | "cover_letter"
  tex: string | null
  pdf: string | null
}

export interface Application {
  id: string
  date: string
  company: string
  sector: string
  role: string
  role_type: string
  channel: string
  status: string
  contact_person: string
  fit_rating: string
  notes: string
  cv_file: string
  cover_letter_file: string
  source: string
  deadline: string
  bucket: Bucket
  final: boolean
  archive: string | null
  hasPosting: boolean
  hasOutcome: boolean
  documents: DocRef[]
  fit: number | null
}

export interface Stats {
  total: number
  sent: number
  drafted: number
  /** Shortlisted postings waiting for your decision. */
  pending: number
  byBucket: Record<Bucket, number>
  bySector: Record<string, number>
  byChannel: Record<string, number>
  funnel: { stage: string; count: number }[]
  pastScreenPct: number
  rejectionRate: number | null
}

export interface PipelineJob {
  key: string
  title: string
  company: string
  url: string
  location: string | null
  firstSeen: string | null
  postedDate: string | null
  deadline: string | null
  fit: string | null
  status: string
  portal: string | null
  rankScore: number | null
  rankVerdict: string | null
  strengths: string[]
  gaps: string[]
  notes: string | null
  locationVerdict: string | null
  languageGate: string | null
  languageNote: string | null
}

export interface Proposal {
  messageId: string
  date: string
  from: string
  subject: string
  evidence: string
  signal: string
  appId: string
  company: string
  role: string
  fromStatus: string
  toStatus: string | null
  kind: "change" | "no_change" | "conflict"
  reason: string
  /** Mailbox the email came from. */
  account?: string
}

export interface GmailScanJob {
  running: boolean
  startedAt: string
  finishedAt?: string
  progress?: { account: string; accountIndex: number; accounts: number; done: number; total: number; scanned: number; proposals: number }
  result?: { proposals: Proposal[]; scanned: number; unmatched: number; accounts: string[]; errors: { account: string; error: string }[] }
  error?: string
}

export interface ApplyKit {
  application: Application
  applyUrl: string | null
  documents: { cv: string | null; coverLetter: string | null }
  posting: string | null
  claudePrompt: string
  /** Address from the CV's \email{...}; the prompt tells Claude to apply with it, not the browser's signed-in account. */
  email?: string | null
  /** The server can open Claude Code with the browser extension on this prompt (POST apply-launch). */
  canLaunch?: boolean
}

export interface Preferences {
  version: 1
  updated_at: string | null
  salary: {
    currency: "COP"
    current_monthly: number
    min_monthly_permanent: number
    target_monthly: number | null
    contractor_net_min_monthly: number
    contractor_overhead_pct: number
    fx_mode: "live" | "manual"
    cop_per_usd: number
    negotiable_note: string
  }
  contract: { permanent_required: boolean; contractor_allowed_if_pay_clears: boolean }
  work_mode: { remote: "required" | "preferred"; hybrid_city: string; hybrid_max_office_days: number; relocation: boolean; travel: "ok" | "flag" | "no" }
  roles: { targets: string[]; min_seniority: "junior" | "mid" | "senior" }
  sectors: { preferred: string[]; excluded: string[] }
  companies: { sizes: ("large" | "medium" | "small" | "startup")[]; excluded: string[] }
  language: { english_level: "A2" | "B1" | "B2" | "C1" | "C2"; prefer_bilingual: boolean }
  benefits: { extra_legal_preferred: boolean }
  freelance: { enabled: boolean; hours_min: number; hours_max: number; min_rate_usd_hour: number; allow_exclusivity: boolean }
  routine: { enabled: boolean; per_day: number; weekdays_only: boolean }
  apply: { linkedin_url: string; portfolio_url: string; max_prepare: number; workers: number; stale_days: number }
  notes: string
}

export interface FxRate {
  rate: number
  source: "trm" | "open.er-api" | "cache" | "manual"
  valid_for: string | null
  fetched_at: string
  stale?: boolean
}

export interface PreferencesResponse {
  preferences: Preferences
  exists: boolean
  fx: FxRate | null
  derived: { cop_per_usd: number; contractor_gross_min_monthly: number; min_monthly_permanent_usd: number; contractor_gross_min_usd: number; freelance_min_rate_cop_hour: number }
}

export interface ProfileFileStatus {
  path: string
  label: string
  description: string
  state: "personal" | "default" | "missing"
  hasDefault: boolean
  size: number | null
  modified: string | null
}

/** Progress of a Preparar queue: rows done (drafted with their documents, or deleted) out of total. */
export interface PrepareStatus {
  total: number
  done: number
  percent: number
  finished: boolean
  workers: number
  startedAt: string
  finishedAt: string | null
}

export class JobAIClient {
  constructor(
    private apiBase: string,
    private token?: string,
  ) {}

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" }
    if (init?.body) headers["Content-Type"] = "application/json"
    if (this.token && init?.method && init.method !== "GET") headers["X-JobAI-Token"] = this.token
    const r = await fetch(`${this.apiBase}${path}`, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string>) } })
    const body = await r.json().catch(() => ({}))
    if (!r.ok) {
      const err = new Error((body as { error?: string }).error ?? `HTTP ${r.status}`) as Error & { problems?: string[] }
      err.problems = (body as { problems?: string[] }).problems
      throw err
    }
    return body as T
  }

  fileUrl(path: string, download = false): string {
    return `${this.apiBase}/files?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`
  }

  applications() {
    return this.call<{ applications: Application[]; stats: Stats }>("/applications")
  }
  application(id: string) {
    return this.call<{ application: Application; posting: string | null }>(`/applications/${encodeURIComponent(id)}`)
  }
  setStatus(app: Application, status: string, note?: string) {
    return this.call<{ application: Application }>(`/applications/${encodeURIComponent(app.id)}/status`, {
      method: "POST",
      body: JSON.stringify({ expect: { company: app.company, role: app.role, status: app.status }, status, note }),
    })
  }
  applyKit(id: string) {
    return this.call<ApplyKit>(`/applications/${encodeURIComponent(id)}/apply-kit`)
  }
  /** Instruction that turns a pending row into a drafted application with /apply. */
  draftPrompt(id: string) {
    return this.call<{ prompt: string; canLaunch: boolean }>(`/applications/${encodeURIComponent(id)}/draft-prompt`)
  }
  /** Opens Claude Code running /apply on a pending row, in a new window on the server's machine. */
  launchDraft(id: string) {
    return this.call<{ ok: true }>(`/applications/${encodeURIComponent(id)}/draft-launch`, { method: "POST", body: "{}" })
  }
  /** Opens Claude Code with Claude in Chrome on the apply prompt, in a new window on the server's machine. */
  launchApply(id: string) {
    return this.call<{ ok: true }>(`/applications/${encodeURIComponent(id)}/apply-launch`, { method: "POST", body: "{}" })
  }
  preferences() {
    return this.call<PreferencesResponse>("/preferences")
  }
  savePreferences(preferences: Preferences, expectUpdatedAt: string | null) {
    return this.call<PreferencesResponse>("/preferences", { method: "PUT", body: JSON.stringify({ preferences, expectUpdatedAt }) })
  }
  fx(refresh = false) {
    return this.call<{ fx: FxRate | null }>(`/fx${refresh ? "?refresh=1" : ""}`)
  }
  profile() {
    return this.call<{ files: ProfileFileStatus[] }>("/profile")
  }
  profileFileUrl(path: string) {
    return `${this.apiBase}/profile/file?path=${encodeURIComponent(path)}`
  }
  uploadProfileFile(path: string, text: string) {
    return this.call<{ files: ProfileFileStatus[] }>("/profile/file", { method: "PUT", body: JSON.stringify({ path, text }) })
  }
  restoreProfileFile(path: string) {
    return this.call<{ files: ProfileFileStatus[] }>("/profile/file", { method: "PUT", body: JSON.stringify({ path, restoreDefault: true }) })
  }
  syncStatus() {
    return this.call<{ enabled: boolean }>("/sync")
  }
  sync() {
    return this.call<Record<string, unknown>>("/sync", { method: "POST", body: "{}" })
  }
  /** Changes whenever the tracker, the scraped jobs or the Gmail proposals change on disk. */
  /** Progress of the last Preparar queue (null when none ran since the server started). */
  prepareStatus() {
    return this.call<{ prepare: PrepareStatus | null }>("/prepare/status")
  }
  changes() {
    return this.call<{ stamp: string }>("/changes")
  }
  pipeline() {
    return this.call<{ jobs: PipelineJob[] }>("/pipeline")
  }
  /** Moves scraped postings into follow-up as pending rows (keys, or every posting with all). */
  /** Deletes extra pending copies of postings tracked twice; reports duplicates it left because both moved past pending. */
  removeDuplicates() {
    return this.call<{ removed: { company: string; role: string; keptId: string }[]; conflicts: { company: string; role: string; ids: string[] }[] }>("/applications/dedupe", {
      method: "POST",
      body: "{}",
    })
  }
  /** With prepare, also queues /apply on the moved rows, best fit first, up to preferences apply.max_prepare. */
  trackPipeline(keys: string[] | "all", prepare = false) {
    return this.call<{
      added: number
      skipped: number
      rows: { id: string; company: string; role: string }[]
      prepared: { count: number; left: number; launched: boolean; prompt: string } | null
      duplicatesRemoved: number
    }>("/pipeline/track", {
      method: "POST",
      body: JSON.stringify({ ...(keys === "all" ? { all: true } : { keys }), prepare }),
    })
  }
  /**
   * Many rows in one Claude session: "draft" runs /apply on pending rows, "apply" fills drafted rows' forms.
   * With launch it opens Claude Code on the server's machine; without it, only returns the instruction.
   */
  batch(ids: string[], task: "draft" | "apply", launch: boolean) {
    return this.call<{ prompt: string; count: number; skipped: number; left: number; launched: boolean; canLaunch: boolean }>("/applications/batch", {
      method: "POST",
      body: JSON.stringify({ ids, task, launch }),
    })
  }
  gmailStatus() {
    return this.call<{ connected: boolean; accounts: string[]; pending: number; scan: GmailScanJob | null }>("/gmail/status")
  }
  gmailConnectUrl() {
    return `${this.apiBase}/gmail/connect`
  }
  /** Starts a scan in the background on the server (or returns the one already running). Poll gmailScanStatus(). */
  gmailScan() {
    return this.call<{ scan: GmailScanJob }>("/gmail/scan", { method: "POST", body: "{}" })
  }
  /** The current or last scan job; null if none ran since the server started. */
  gmailScanStatus() {
    return this.call<{ scan: GmailScanJob | null }>("/gmail/scan")
  }
  /** Disconnect one mailbox, or every one when no address is given. */
  gmailDisconnect(account?: string) {
    return this.call<{ connected: boolean; accounts: string[] }>("/gmail/disconnect", { method: "POST", body: JSON.stringify(account ? { account } : {}) })
  }
  gmailProposals() {
    return this.call<{ proposals: Proposal[] }>("/gmail/proposals")
  }
  resolveProposal(messageId: string, approve: boolean) {
    return this.call<{ ok: true; applied: boolean }>(`/gmail/proposals/${encodeURIComponent(messageId)}`, {
      method: "POST",
      body: JSON.stringify({ approve }),
    })
  }
}
