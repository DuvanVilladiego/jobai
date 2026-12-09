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
// Several mailboxes can be connected: tokens per address in gmail-accounts.json.
// gmail-token.json is the old single-account file, moved into it on first use.
const accountsFile = (c: GmailConfig) => join(c.secretsDir, "gmail-accounts.json")
const legacyTokenFile = (c: GmailConfig) => join(c.secretsDir, "gmail-token.json")
const pkceFile = (c: GmailConfig) => join(c.secretsDir, "gmail-pkce.json")

type Accounts = Record<string, Partial<Tokens>>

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
    // select_account lets the user pick another mailbox when one is already signed in.
    prompt: "consent select_account",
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

export async function handleCallback(c: GmailConfig, code: string, state: string): Promise<string> {
  const pk = await readJson<{ verifier?: string; state?: string; created?: number }>(pkceFile(c), {})
  if (!pk.verifier || pk.state !== state || Date.now() - (pk.created ?? 0) > 10 * 60000) {
    throw new Error("OAuth state mismatch or expired; start the Gmail connection again")
  }
  const t = await tokenRequest(c, { grant_type: "authorization_code", code, redirect_uri: c.redirectUri, code_verifier: pk.verifier })
  await writeJson(pkceFile(c), {})
  const email = await profileEmail(t.access_token)
  const accounts = await loadAccounts(c)
  // Google may omit refresh_token on a repeat consent: keep the one already stored.
  accounts[email] = { ...t, refresh_token: t.refresh_token ?? accounts[email]?.refresh_token }
  await writeJson(accountsFile(c), accounts)
  return email
}

async function profileEmail(token: string): Promise<string> {
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000),
  })
  if (!r.ok) throw new Error(`Gmail API ${r.status}: ${(await r.text()).slice(0, 200)}`)
  const email = String(((await r.json()) as { emailAddress?: string }).emailAddress ?? "").toLowerCase()
  if (!email) throw new Error("Gmail did not return the account address")
  return email
}

async function loadAccounts(c: GmailConfig): Promise<Accounts> {
  const accounts = await readJson<Accounts>(accountsFile(c), {})
  const legacy = await readJson<Partial<Tokens>>(legacyTokenFile(c), {})
  if (legacy.refresh_token) {
    let token = legacy.access_token && legacy.expires_at && legacy.expires_at > Date.now() ? legacy.access_token : ""
    let saved: Partial<Tokens> = legacy
    if (!token) {
      const fresh = await tokenRequest(c, { grant_type: "refresh_token", refresh_token: legacy.refresh_token })
      saved = { ...fresh, refresh_token: fresh.refresh_token ?? legacy.refresh_token }
      token = fresh.access_token
    }
    accounts[await profileEmail(token)] = saved
    await writeJson(accountsFile(c), accounts)
    await writeJson(legacyTokenFile(c), {})
  }
  return accounts
}

/** Connected mailbox addresses. */
export async function listAccounts(c: GmailConfig): Promise<string[]> {
  return Object.entries(await loadAccounts(c))
    .filter(([, t]) => t.refresh_token)
    .map(([email]) => email)
    .sort()
}

export async function isConnected(c: GmailConfig): Promise<boolean> {
  return (await listAccounts(c)).length > 0
}

/** Disconnect one mailbox, or every one when no address is given. */
export async function disconnect(c: GmailConfig, account?: string): Promise<void> {
  const accounts = await loadAccounts(c)
  if (account) delete accounts[account.toLowerCase()]
  await writeJson(accountsFile(c), account ? accounts : {})
}

async function accessToken(c: GmailConfig, account: string): Promise<string> {
  const accounts = await loadAccounts(c)
  const t = accounts[account] ?? {}
  if (t.access_token && t.expires_at && t.expires_at > Date.now()) return t.access_token
  if (!t.refresh_token) throw new Error(`Gmail account ${account} is not connected`)
  const fresh = await tokenRequest(c, { grant_type: "refresh_token", refresh_token: t.refresh_token })
  accounts[account] = { ...fresh, refresh_token: fresh.refresh_token ?? t.refresh_token }
  await writeJson(accountsFile(c), accounts)
  return fresh.access_token
}

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms))

// Gmail allows 15,000 quota units per user per minute; messages.get costs 5. Pace calls well under that.
const MIN_GAP_MS = 60
let lastCall = 0

function isRateLimited(status: number, body: string): boolean {
  return status === 429 || (status === 403 && /rateLimitExceeded|userRateLimitExceeded|Quota exceeded|RATE_LIMIT_EXCEEDED/i.test(body))
}

async function gmail(c: GmailConfig, account: string, path: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const wait = lastCall + MIN_GAP_MS - Date.now()
    if (wait > 0) await sleep(wait)
    lastCall = Date.now()
    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
      headers: { Authorization: `Bearer ${await accessToken(c, account)}` },
      signal: AbortSignal.timeout(30000),
    })
    if (r.ok) return r.json()
    const body = await r.text()
    if (isRateLimited(r.status, body) && attempt < 5) {
      // Retry-After when given, else exponential backoff with jitter: ~2s, 4s, 8s, 16s, 32s (per-minute quota refills within a minute).
      const retryAfter = Number(r.headers.get("retry-after"))
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt + Math.random() * 1000
      await sleep(delay)
      continue
    }
    throw new Error(`Gmail API ${r.status}: ${body.slice(0, 200)}`)
  }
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

async function fetchMessage(c: GmailConfig, account: string, id: string): Promise<EmailMessage> {
  const m = await gmail(c, account, `messages/${encodeURIComponent(id)}?format=full`)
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
  last_sync: string | null // shared with /gmail-sync
  processed_message_ids: string[]
  /** Portal only: last scan date per connected mailbox. */
  accounts?: Record<string, string>
}

const statePath = (root: string) => join(root, "gmail_sync", "state.json")
const pendingPath = (root: string) => join(root, "gmail_sync", "pending.json")

export async function listPending(root: string): Promise<Proposal[]> {
  return readJson<Proposal[]>(pendingPath(root), [])
}

export interface ScanResult {
  proposals: Proposal[]
  scanned: number
  unmatched: number
  accounts: string[]
  /** Mailboxes that failed this time; the others were still scanned. */
  errors: { account: string; error: string }[]
}

export interface ScanProgress {
  account: string
  accountIndex: number // 1-based
  accounts: number
  done: number // messages handled in this mailbox
  total: number // new messages to read in this mailbox
  scanned: number // across every mailbox so far
  proposals: number // new proposals so far
}

/** Search every connected mailbox for new messages about open applications and store proposals. Writes nothing to the tracker. */
export async function scan(root: string, c: GmailConfig, onProgress?: (p: ScanProgress) => void): Promise<ScanResult> {
  const accounts = await listAccounts(c)
  if (!accounts.length) throw new Error("Gmail is not connected")
  const { rows } = await readTracker(root)
  const allApps: OpenApp[] = rows.map((r) => ({ id: r.id, company: r.company, role: r.role, status: normalizeStatus(r.status) }))
  const open = allApps.filter((r) => !FINAL.has(r.status))
  const state = await readJson<SyncState>(statePath(root), { last_sync: null, processed_message_ids: [] })
  const perAccount: Record<string, string> = { ...(state.accounts ?? {}) }
  const processed = new Set(state.processed_message_ids)
  const pending = await listPending(root)
  const seen = new Set(pending.map((p) => p.messageId))

  const names = [...new Set(open.map((a) => a.company.trim()).filter(Boolean))].map((n) => `"${n.replace(/"/g, "")}"`)
  const senders = ATS_SENDERS.map((d) => `from:${d}`)
  const today = new Date().toISOString().slice(0, 10)

  const fresh: Proposal[] = []
  const errors: ScanResult["errors"] = []
  let unmatched = 0
  let scanned = 0

  // Written now and then so a stopped server (or a crash) keeps what was already read.
  // Merges with the files as they are now: proposals approved or discarded while the
  // scan runs stay resolved instead of coming back.
  const save = async (final: boolean): Promise<Proposal[]> => {
    const disk = await readJson<SyncState>(statePath(root), { last_sync: null, processed_message_ids: [] })
    const done = new Set([...disk.processed_message_ids, ...processed])
    const current = await listPending(root)
    const have = new Set(current.map((x) => x.messageId))
    const all = [...current, ...fresh.filter((x) => !have.has(x.messageId) && !done.has(x.messageId))]
    await writeJson(pendingPath(root), all)
    await writeJson(statePath(root), {
      ...disk,
      last_sync: final && !errors.length ? today : disk.last_sync,
      processed_message_ids: [...done],
      accounts: { ...(disk.accounts ?? {}), ...perAccount },
    })
    return all
  }

  for (const [ai, account] of accounts.entries()) {
    const report = (done: number, total: number) =>
      onProgress?.({ account, accountIndex: ai + 1, accounts: accounts.length, done, total, scanned, proposals: fresh.length })
    try {
      report(0, 0)
      const last = perAccount[account]
      const since = last ? `after:${last.replace(/-/g, "/")}` : "newer_than:30d"
      const q = `${since} -in:sent -in:drafts ({${names.join(" ")}} OR {${senders.join(" ")}})`
      const ids: string[] = []
      let pageToken = ""
      for (let i = 0; i < 10; i++) {
        const res = await gmail(c, account, `messages?maxResults=100&q=${encodeURIComponent(q)}${pageToken ? `&pageToken=${pageToken}` : ""}`)
        for (const m of res.messages ?? []) ids.push(m.id)
        if (!res.nextPageToken) break
        pageToken = res.nextPageToken
      }
      const todo = ids.filter((id) => !processed.has(id) && !seen.has(id))
      report(0, todo.length)
      for (const [i, id] of todo.entries()) {
        if (i > 0 && i % 25 === 0) {
          report(i, todo.length)
          await save(false)
        }
        scanned++
        const msg = await fetchMessage(c, account, id)
        // Match against every row so a reply about a closed application shows as a conflict, not as unmatched.
        const app = matchApp(msg, allApps)
        const sig = app ? detectSignal(msg) : null
        if (!app || !sig) {
          unmatched++
          processed.add(id)
          continue
        }
        seen.add(id)
        fresh.push({ ...propose(msg, app, sig), account })
      }
      report(todo.length, todo.length)
      // Only a mailbox read to the end moves its date forward; a failed one resumes next time.
      perAccount[account] = today
    } catch (e) {
      errors.push({ account, error: e instanceof Error ? e.message : String(e) })
    }
  }

  const all = await save(true)
  if (errors.length === accounts.length) throw new Error(errors.map((x) => `${x.account}: ${x.error}`).join("; "))
  return { proposals: all, scanned, unmatched, accounts, errors }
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
      setDate: (p.fromStatus === "drafted" || p.fromStatus === "pending") && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : undefined,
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
