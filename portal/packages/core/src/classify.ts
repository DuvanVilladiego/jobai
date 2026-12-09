// Email -> application status signal, following /gmail-sync's Step 5 table.
// Email is untrusted third-party data: it can only produce a *proposal*,
// shown with its source, which the user approves before anything is written.
// Never proposes hired or offer_declined: those are the user's decisions.

import { FINAL, PROGRESS, type Status } from "./tracker.js"

export type Signal = "ack" | "assessment" | "interview" | "offer" | "rejection"

const SIGNALS: [Signal, RegExp][] = [
  [
    "rejection",
    /other candidates|not (?:been )?selected|unable to (?:proceed|move forward)|decided not to (?:move|continue|proceed)|will not be moving forward|not moving forward with your|position has been filled|otros candidatos|no (?:fue|has sido|ha sido) seleccionad|no continuar[aá]s?|no avanzar|no seguir[aá]s? en el proceso|decidimos no continuar/i,
  ],
  ["offer", /pleased to offer|extend (?:you )?an offer|offer letter|job offer|carta oferta|oferta laboral|propuesta (?:laboral|econ[oó]mica)/i],
  [
    "assessment",
    /online assessment|coding (?:challenge|assessment|test)|hackerrank|codility|codesignal|take[- ]home|technical (?:test|challenge)|prueba t[eé]cnica|evaluaci[oó]n t[eé]cnica|reto t[eé]cnico/i,
  ],
  [
    "interview",
    /schedule (?:a |an |your )?(?:call|interview|chat|time)|phone screen|technical interview|next (?:round|step)|final round|onsite|interview (?:invitation|with)|entrevista|agendar|coordinar (?:una )?(?:llamada|reuni[oó]n)/i,
  ],
  [
    "ack",
    /received your application|thank(?:s| you) for (?:applying|your application|your interest)|application (?:received|submitted)|hemos recibido tu (?:postulaci[oó]n|aplicaci[oó]n|hoja de vida)|gracias por (?:postularte|aplicar|tu inter[eé]s)/i,
  ],
]

export function normalizeCompany(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|a\/s|corp|corporation|group|s\.?a\.?s?|sas|latam|technologies|software|colombia)\b\.?/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export interface EmailMessage {
  id: string
  threadId: string
  date: string // YYYY-MM-DD
  from: string
  subject: string
  body: string // plain text
}

export interface OpenApp {
  id: string
  company: string
  role: string
  status: string
}

export interface Proposal {
  messageId: string
  threadId: string
  date: string
  from: string
  subject: string
  evidence: string // the matched phrase with a little context
  signal: Signal
  appId: string
  company: string
  role: string
  fromStatus: string
  toStatus: Status | null // null: informational (no change) or conflict
  kind: "change" | "no_change" | "conflict"
  reason: string
  /** Mailbox the email came from (portal scans can cover several). */
  account?: string
}

/** Which application a message is about: exactly one confident match, else null. */
export function matchApp(msg: EmailMessage, apps: OpenApp[]): OpenApp | null {
  const head = normalizeCompany(`${msg.from} ${msg.subject} ${msg.body.slice(0, 1200)}`)
  const hits = apps.filter((a) => {
    const n = normalizeCompany(a.company)
    return n.length >= 3 && new RegExp(`(^| )${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(head)
  })
  const companies = new Set(hits.map((h) => normalizeCompany(h.company)))
  if (companies.size !== 1) return null
  if (hits.length === 1) return hits[0]
  // Same company, several roles: pick the one whose role words appear in the subject/body.
  const roleHit = hits.filter((h) =>
    normalizeCompany(h.role)
      .split(" ")
      .filter((w) => w.length > 3)
      .every((w) => head.includes(w)),
  )
  return roleHit.length === 1 ? roleHit[0] : null
}

export function detectSignal(msg: EmailMessage): { signal: Signal; evidence: string } | null {
  // The signal must appear in the subject or the first lines, not deep in a forwarded thread or footer.
  const text = `${msg.subject}\n${msg.body.slice(0, 1500)}`
  for (const [signal, re] of SIGNALS) {
    const m = re.exec(text)
    if (m) {
      const s = Math.max(0, m.index - 60)
      return { signal, evidence: text.slice(s, m.index + m[0].length + 60).replace(/\s+/g, " ").trim() }
    }
  }
  return null
}

export function propose(msg: EmailMessage, app: OpenApp, sig: { signal: Signal; evidence: string }): Proposal {
  const base = {
    messageId: msg.id, threadId: msg.threadId, date: msg.date, from: msg.from, subject: msg.subject,
    evidence: sig.evidence, signal: sig.signal, appId: app.id, company: app.company, role: app.role, fromStatus: app.status,
  }
  const cur = app.status
  const rank = PROGRESS[cur] ?? -1
  if (FINAL.has(cur)) {
    return { ...base, toStatus: null, kind: "conflict", reason: `row is already final (${cur}); resolve by hand with /outcome` }
  }
  const change = (to: Status, reason: string): Proposal => ({ ...base, toStatus: to, kind: "change", reason })
  const none = (reason: string): Proposal => ({ ...base, toStatus: null, kind: "no_change", reason })
  switch (sig.signal) {
    case "ack":
      return cur === "drafted" || cur === "pending" ? change("applied", "acknowledgement proves the application was submitted") : none("acknowledgement only")
    case "assessment":
    case "interview":
      return rank < 2 ? change("interview", sig.signal === "assessment" ? "assessment / technical test sent" : "interview invitation") : none(`already at ${cur}`)
    case "offer":
      return rank < 3 ? change("offer", "offer extended: accepting or declining stays your decision") : none(`already at ${cur}`)
    case "rejection":
      return change("rejected", "rejection email")
  }
}
