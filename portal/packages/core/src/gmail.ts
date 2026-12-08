// Gmail, read-only. OAuth 2.0 for installed apps (loopback redirect + PKCE),
// scope gmail.readonly. Tokens live in a local secrets folder, never in the repo.
// Sync state shares gmail_sync/state.json with the /gmail-sync command so the
// two never re-process the same message.

import { createHash, randomBytes } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { detectSignal, matchApp, normalizeCompany, propose, type EmailMessage, type OpenApp, type Proposal } from "./classify.js"
import { FINAL, normalizeStatus, readTracker, updateStatus } from "./tracker.js"

export interface GmailConfig {
  clientId: string
  clientSecret: string
  redirectUri: string // e.g. http://127.0.0.1:4317/api/jobai/gmail/callback (must be registered on the OAuth client)
  secretsDir: string
}

const SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
const ATS_SENDERS = ["greenhouse.io", "lever.co", "myworkday.com", "ashbyhq.com", "smartrecruiters.com", "icims.com", "bamboohr.com", "getonbrd.com", "linkedin.com"]

interface Tokens {
  access_token: string
  refresh_token?: string
  expires_at: number
}

const b64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
const tokenFile = (c: GmailConfig) => join(c.secretsDir, "gmail-token.json")
const pkceFile = (c: GmailConfig) => join(c.secretsDir, "gmail-pkce.json")

async function writeJson(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(data, null, 2), { encoding: "utf-8", mode: 0o600 })
}
async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf-8")) as T
  } catch {
    return fallback
  }
}

export async function authUrl(c: GmailConfig): Promise<string> {
  const verifier = b64url(randomBytes(32))
  const state = b64url(randomBytes(16))
  await writeJson(pkceFile(c), { verifier, state, created: Date.now() })
  const p = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: b64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`
}

async function tokenRequest(c: GmailConfig, body: Record<string, string>): Promise<Tokens> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...body }),
  })
  const j = (await r.json()) as Record<string, any>
  if (!r.ok) throw new Error(`Google token error: ${j.error ?? r.status} ${j.error_description ?? ""}`.trim())
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in ?? 3600) * 1000 - 60000 }
}

export async function handleCallback(c: GmailConfig, code: string, state: string): Promise<void> {
  const pk = await readJson<{ verifier?: string; state?: string; created?: number }>(pkceFile(c), {})
  if (!pk.verifier || pk.state !== state || Date.now() - (pk.created ?? 0) > 10 * 60000) {
    throw new Error("OAuth state mismatch or expired; start the Gmail connection again")
  }
  const t = await tokenRequest(c, { grant_type: "authorization_code", code, redirect_uri: c.redirectUri, code_verifier: pk.verifier })
  await writeJson(tokenFile(c), t)
  await writeJson(pkceFile(c), {})
}

export async function isConnected(c: GmailConfig): Promise<boolean> {
  return Boolean((await readJson<Partial<Tokens>>(tokenFile(c), {})).refresh_token)
}

export async function disconnect(c: GmailConfig): Promise<void> {
  await writeJson(tokenFile(c), {})
}

async function accessToken(c: GmailConfig): Promise<string> {
  const t = await readJson<Partial<Tokens>>(tokenFile(c), {})
  if (t.access_token && t.expires_at && t.expires_at > Date.now()) return t.access_token
  if (!t.refresh_token) throw new Error("Gmail is not connected")
  const fresh = await tokenRequest(c, { grant_type: "refresh_token", refresh_token: t.refresh_token })
  await writeJson(tokenFile(c), { ...fresh, refresh_token: fresh.refresh_token ?? t.refresh_token })
  return fresh.access_token
}

async function gmail(c: GmailConfig, path: string): Promise<any> {
  const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    headers: { Authorization: `Bearer ${await accessToken(c)}` },
    signal: AbortSignal.timeout(30000),
  })
  if (!r.ok) throw new Error(`Gmail API ${r.status}: ${(await r.text()).slice(0, 200)}`)
  return r.json()
}

function decodePart(data: string | undefined): string {
  return data ? Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8") : ""
}

function bodyText(payload: any): string {
  const parts: any[] = []
  const walk = (p: any) => {
    if (!p) return
    parts.push(p)
    for (const c of p.parts ?? []) walk(c)
  }
  walk(payload)
  const plain = parts.find((p) => p.mimeType === "text/plain" && p.body?.data)
  if (plain) return decodePart(plain.body.data)
  const html = parts.find((p) => p.mimeType === "text/html" && p.body?.data)
  if (html) {
    return decodePart(html.body.data)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/[ \t]+/g, " ")
  }
  return ""
}

async function fetchMessage(c: GmailConfig, id: string): Promise<EmailMessage> {
  const m = await gmail(c, `messages/${encodeURIComponent(id)}?format=full`)
  const h = (name: string) => (m.payload?.headers ?? []).find((x: any) => x.name?.toLowerCase() === name)?.value ?? ""
  const ms = Number(m.internalDate)
  return {
    id: m.id,
    threadId: m.threadId,
    date: Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : "",
    from: h("from"),
    subject: h("subject"),
    body: bodyText(m.payload).slice(0, 20000),
  }
}

interface SyncState {
  last_sync: string | null
  processed_message_ids: string[]
}

const statePath = (root: string) => join(root, "gmail_sync", "state.json")
const pendingPath = (root: string) => join(root, "gmail_sync", "pending.json")

export async function listPending(root: string): Promise<Proposal[]> {
  return readJson<Proposal[]>(pendingPath(root), [])
}

/** Search Gmail for new messages about open applications and store proposals. Writes nothing to the tracker. */
export async function scan(root: string, c: GmailConfig): Promise<{ proposals: Proposal[]; scanned: number; unmatched: number }> {
  const { rows } = await readTracker(root)
  const open: OpenApp[] = rows
    .map((r) => ({ id: r.id, company: r.company, role: r.role, status: normalizeStatus(r.status) }))
    .filter((r) => !FINAL.has(r.status))
  const allApps: OpenApp[] = rows.map((r) => ({ id: r.id, company: r.company, role: r.role, status: normalizeStatus(r.status) }))
  const state = await readJson<SyncState>(statePath(root), { last_sync: null, processed_message_ids: [] })
  const processed = new Set(state.processed_message_ids)
  const pending = await listPending(root)
  const pendingIds = new Set(pending.map((p) => p.messageId))

  const since = state.last_sync ? `after:${state.last_sync.replace(/-/g, "/")}` : "newer_than:30d"
  const names = [...new Set(open.map((a) => a.company.trim()).filter(Boolean))].map((n) => `"${n.replace(/"/g, "")}"`)
  const senders = ATS_SENDERS.map((d) => `from:${d}`)
  const q = `${since} -in:sent -in:drafts ({${names.join(" ")}} OR {${senders.join(" ")}})`

  const ids: string[] = []
  let pageToken = ""
  for (let i = 0; i < 10; i++) {
    const res = await gmail(c, `messages?maxResults=100&q=${encodeURIComponent(q)}${pageToken ? `&pageToken=${pageToken}` : ""}`)
    for (const m of res.messages ?? []) ids.push(m.id)
    if (!res.nextPageToken) break
    pageToken = res.nextPageToken
  }

  const fresh: Proposal[] = []
  let unmatched = 0
  let scanned = 0
  for (const id of ids) {
    if (processed.has(id) || pendingIds.has(id)) continue
    scanned++
    const msg = await fetchMessage(c, id)
    // Match against every row so a reply about a closed application shows as a conflict, not as unmatched.
    const app = matchApp(msg, allApps)
    const sig = app ? detectSignal(msg) : null
    if (!app || !sig) {
      unmatched++
      processed.add(id)
      continue
    }
    fresh.push(propose(msg, app, sig))
  }
  const all = [...pending, ...fresh]
  await writeJson(pendingPath(root), all)
  await writeJson(statePath(root), { last_sync: new Date().toISOString().slice(0, 10), processed_message_ids: [...processed] })
  return { proposals: all, scanned, unmatched }
}

/** Apply (approve) or dismiss one pending proposal. Only an approved "change" writes the tracker. */
export async function resolveProposal(root: string, messageId: string, approve: boolean): Promise<{ ok: true; applied: boolean }> {
  const pending = await listPending(root)
  const p = pending.find((x) => x.messageId === messageId)
  if (!p) throw new Error("proposal not found")
  let applied = false
  if (approve && p.kind === "change" && p.toStatus) {
    await updateStatus(root, {
      id: p.appId,
      expect: { company: p.company, role: p.role, status: p.fromStatus },
      status: p.toStatus,
      note: `gmail: ${p.signal} -> ${p.toStatus} (email ${p.date}: "${p.subject.replace(/"/g, "'").slice(0, 80)}")`,
      setDate: p.fromStatus === "drafted" && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : undefined,
    })
    applied = true
  }
  const state = await readJson<SyncState>(statePath(root), { last_sync: null, processed_message_ids: [] })
  state.processed_message_ids = [...new Set([...state.processed_message_ids, messageId])]
  await writeJson(statePath(root), state)
  await writeJson(pendingPath(root), pending.filter((x) => x.messageId !== messageId))
  return { ok: true, applied }
}

export { normalizeCompany }
