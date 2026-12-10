// Framework-agnostic HTTP API (Fetch API Request -> Response).
// Mount it in a Next.js route handler, the bundled local server, or anything
// that speaks the Fetch API. Everything is local: it reads and writes the
// JobAI workspace folder given as `root`.

import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { isAbsolute, join, resolve } from "node:path"
import { changeStamp, computeStats, listApplications, listPipeline, readPosting, type PipelineJob } from "./data.js"
import { FileDenied, readDocument } from "./files.js"
import * as gmail from "./gmail.js"
import { cleanupStaleDocs } from "./cleanup.js"
import { appendRows, removeDuplicates, sameJob, STATUSES, TrackerConflict, updateStatus, type Status } from "./tracker.js"
import { derived, effectiveRate, PreferencesConflict, PreferencesInvalid, readPreferences, writePreferences } from "./preferences.js"
import { liveUsdCop } from "./fx.js"
import { mirror, type JobAISink } from "./sink.js"
import { listProfile, ProfileDenied, readProfileFile, restoreDefault, writeProfileFile } from "./profile.js"

export interface JobAIOptions {
  /** Absolute path of the JobAI workspace (the folder holding job_search_tracker.csv). */
  root: string
  /** URL prefix the handler is mounted under, e.g. "/api/jobai". */
  basePath?: string
  /**
   * Required on every write when set: sent by the client as the X-JobAI-Token header.
   * A function is read on every request, so a host can rotate the token per session.
   */
  token?: string | (() => string | undefined)
  /** Origins allowed to send writes (CSRF guard). Defaults to the request's own origin. */
  allowedOrigins?: string[]
  /** Gmail OAuth client (type Web application, redirect URI registered). Gmail endpoints answer 503 without it. */
  gmail?: { clientId: string; clientSecret: string; redirectUri: string; secretsDir?: string }
  /** Optional mirror (e.g. createSqlSink from @jobai/portal-db): every write is copied to it after it lands on disk. */
  sink?: JobAISink
  /** Companies never shown in the job pipeline (added to preferences.json companies.excluded). */
  excludeCompanies?: string[]
  /**
   * Starts Claude Code with the browser extension (Claude in Chrome) on the apply prompt,
   * e.g. in a new terminal window. Without it, POST /applications/:id/apply-launch answers 501.
   * A list of prompts is a queue: run them in fresh unattended sessions, split across
   * `workers` parallel runners. It may return one file per runner that appears when that
   * runner finishes, so the handler can tell when the whole queue is done.
   */
  /** Delete stale CVs and letters automatically (preferences apply.stale_days). Default true; tests turn it off. */
  cleanupStaleDocs?: boolean
  launchClaude?: (
    prompt: string | string[],
    cwd: string,
    task?: "apply" | "draft",
    options?: { workers?: number },
  ) => Promise<void | { doneFiles?: string[] }>
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } })
const fail = (status: number, error: string, code: string) => json({ error, code }, status)

/** The request handler, plus busy(): true while background work (a Gmail scan, a Preparar queue) runs, so a host can wait before shutting down. */
export type JobAIHandler = ((req: Request) => Promise<Response>) & { busy(): boolean }

export function createJobAIHandler(opts: JobAIOptions): JobAIHandler {
  if (!isAbsolute(opts.root)) throw new Error("createJobAIHandler: root must be an absolute path")
  const root = resolve(opts.root)
  const base = (opts.basePath ?? "").replace(/\/$/, "")
  const gcfg: gmail.GmailConfig | null = opts.gmail
    ? { ...opts.gmail, secretsDir: opts.gmail.secretsDir ?? join(root, "portal", ".secrets") }
    : null

  // Gmail scan runs in the background: one at a time, its state kept here so the
  // page can leave the Mail view and come back (or reload) without losing it.
  interface ScanJob {
    running: boolean
    startedAt: string
    finishedAt?: string
    progress?: gmail.ScanProgress
    result?: gmail.ScanResult
    error?: string
  }
  let scanJob: ScanJob | null = null
  const startScan = (cfg: gmail.GmailConfig): ScanJob => {
    if (scanJob?.running) return scanJob
    const job: ScanJob = { running: true, startedAt: new Date().toISOString() }
    scanJob = job
    gmail
      .scan(root, cfg, (p) => {
        job.progress = p
      })
      .then((r) => {
        job.result = r
      })
      .catch((e) => {
        job.error = e instanceof Error ? e.message : String(e)
      })
      .finally(() => {
        job.running = false
        job.finishedAt = new Date().toISOString()
      })
    return job
  }

  // "Preparar" queue: which rows it took and the files its runners leave when they finish.
  // Progress is read from the tracker itself: a row is done once it has every document it
  // was missing, left pending/drafted, or was deleted because it did not qualify.
  interface PrepareJob {
    startedAt: string
    finishedAt?: string
    workers: number
    items: { company: string; role: string; source: string }[]
    doneFiles: string[]
  }
  let prepareJob: PrepareJob | null = null
  const runnersDone = (job: PrepareJob) => job.doneFiles.length > 0 && job.doneFiles.every((f) => existsSync(f))
  async function prepareStatus() {
    const job = prepareJob
    if (!job) return null
    const apps = await listApplications(root)
    const done = job.items.filter((it) => {
      const a = apps.find((x) => sameJob(x, it))
      return !a || !["pending", "drafted"].includes(a.status) || missingDocs(a).length === 0
    }).length
    const total = job.items.length
    const finished = done === total || runnersDone(job)
    if (finished && !job.finishedAt) job.finishedAt = new Date().toISOString()
    return { total, done, percent: total ? Math.round((100 * done) / total) : 100, finished, workers: job.workers, startedAt: job.startedAt, finishedAt: job.finishedAt ?? null }
  }

  /** Documents a row still lacks (no compiled PDF). */
  const missingDocs = (a: App): ("cv" | "cover_letter")[] =>
    (["cv", "cover_letter"] as const).filter((k) => !a.documents.find((d) => d.kind === k)?.pdf)

  /** Queue /apply on rows that still need documents, split across parallel runners. */
  async function startPrepare(apps: App[], workers: number) {
    if (!opts.launchClaude) return false
    const r = await opts.launchClaude(apps.map((a, i) => queuedDraftPrompt(a, i + 1, apps.length)), root, "draft", { workers })
    prepareJob = {
      startedAt: new Date().toISOString(),
      workers: Math.min(workers, apps.length),
      items: apps.map((a) => ({ company: a.company, role: a.role, source: a.source })),
      doneFiles: (r && r.doneFiles) || [],
    }
    return true
  }

  // Tailored CV and letter of applications with no news for apply.stale_days are deleted:
  // once at start and every 6 hours while the handler lives.
  const cleanup = async () => {
    const { preferences } = await readPreferences(root)
    const res = await cleanupStaleDocs(root, preferences.apply.stale_days)
    if (res.length) await syncApps({ origin: "portal", note: `${res.length} postulaciones sin noticias: CV y carta borrados` })
    return res
  }
  if (opts.cleanupStaleDocs !== false) {
    const first = setTimeout(() => cleanup().catch(() => {}), 5_000)
    ;(first as { unref?: () => void }).unref?.()
    const t = setInterval(() => cleanup().catch(() => {}), 6 * 3_600_000)
    ;(t as { unref?: () => void }).unref?.()
  }

  /** The address in the CV's \email{...} (moderncv), so applications use it and not the browser's signed-in account. */
  async function cvEmail(tex: string | null): Promise<string | null> {
    if (!tex) return null
    try {
      // Skips commented-out lines (a % before \email).
      const m = (await readFile(join(root, tex), "utf-8")).match(/^[^%\n]*\\email\{\s*([^\s{}@]+@[^\s{}@]+\.[^\s{}@]+)\s*\}/m)
      return m ? m[1] : null
    } catch {
      return null
    }
  }

  /** Instruction to turn a pending row into a drafted application with /apply. */
  function draftPrompt(app: Awaited<ReturnType<typeof listApplications>>[number]): string {
    return [
      `/apply ${/^https?:\/\//.test(app.source) ? app.source : `(sin enlace: usa el anuncio archivado de ${app.company})`}`,
      "",
      `Es la vacante "${app.role}" de ${app.company}, que está en el seguimiento como pending (fecha ${app.date}).`,
      "Ya decidí aplicar: evalúa el fit, prepara el CV y la carta, verifícalos y, al registrarla, cambia esa misma fila de pending a drafted (no agregues otra fila).",
    ].join("\n")
  }

  async function applyKit(app: Awaited<ReturnType<typeof listApplications>>[number]) {
    const abs = (p: string | null) => (p ? join(root, p) : null)
    const cv = app.documents.find((d) => d.kind === "cv")
    const cl = app.documents.find((d) => d.kind === "cover_letter")
    const { preferences: prefs } = await readPreferences(root)
    const rate = effectiveRate(prefs, prefs.salary.target_monthly ? await liveUsdCop(root) : null)
    const email = await cvEmail(cv?.tex ?? null)
    const claudePrompt = [
      `Aplica con Claude in Chrome a la vacante "${app.role}" de ${app.company}.`,
      app.source ? `Enlace: ${app.source}` : "No hay enlace guardado: búscalo en el anuncio archivado.",
      `Adjunta el CV ${abs(cv?.pdf ?? null) ?? "(falta el PDF del CV)"} y la carta ${abs(cl?.pdf ?? null) ?? "(falta el PDF de la carta)"}.`,
      email
        ? `Usa el correo del CV, ${email}, en el campo de correo y para crear cuenta o iniciar sesión en el portal de empleo. No uses la cuenta con la que está abierto el navegador ni botones como "Continuar con Google" o "Sign in with Google". Si el sitio solo deja entrar con esa cuenta, o ya hay una sesión abierta con otro correo, detente y avísame.`
        : "No encontré el correo en el CV: pregúntame cuál usar antes de escribir uno. No uses la cuenta con la que está abierto el navegador.",
      prefs.apply.linkedin_url
        ? `Si piden LinkedIn, usa ${prefs.apply.linkedin_url}.`
        : "Si piden LinkedIn, déjalo vacío si es opcional; si es obligatorio, pregúntame.",
      prefs.apply.portfolio_url
        ? `Si piden portafolio, sitio web o GitHub, usa ${prefs.apply.portfolio_url}.`
        : "Si piden portafolio o sitio web, déjalo vacío si es opcional; si es obligatorio, pregúntame. No inventes un enlace.",
      "Llena el formulario con mi perfil y redacta las respuestas abiertas, pero NO lo envíes: déjalo listo y avísame para que yo dé el clic final.",
      prefs.salary.target_monthly
        ? `Si piden salario deseado, escribe COP ${prefs.salary.target_monthly.toLocaleString("es-CO")} mensuales${prefs.salary.negotiable_note ? ` (${prefs.salary.negotiable_note})` : ""}; si lo piden en USD, ${Math.round(prefs.salary.target_monthly / rate)} al mes.`
        : "Si piden salario deseado, pregúntame antes de escribir una cifra.",
    ].join("\n")
    return {
      application: app,
      applyUrl: app.source || null,
      documents: { cv: cv?.pdf ?? null, coverLetter: cl?.pdf ?? null },
      email,
      posting: await readPosting(root, app),
      claudePrompt,
    }
  }

  /** Most drafted rows one "apply" batch opens in the browser at once (draft batches run as a queue, no limit). */
  const BATCH_MAX = 15

  /**
   * Rows worth a Preparar run: pending or drafted and still missing a document (the rest are
   * skipped, so selecting everything costs no tokens on finished rows). Best fit first, at
   * most `max` (preferences apply.max_prepare); the rest stay as they are.
   */
  function capPrepare(apps: App[], max: number): { take: App[]; left: number } {
    const sorted = apps
      .filter((a) => (a.status === "pending" || a.status === "drafted") && missingDocs(a).length > 0)
      .sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1))
    return { take: sorted.slice(0, max), left: Math.max(0, sorted.length - max) }
  }

  /** One queued, unattended /apply run on a row that lacks documents: nobody is at the keyboard to answer. */
  function queuedDraftPrompt(app: App, i: number, n: number): string {
    const link = /^https?:\/\//.test(app.source) ? app.source : "sin enlace: usa el anuncio archivado"
    const miss = missingDocs(app)
    const have = app.documents.filter((d) => d.pdf).map((d) => `${d.kind === "cv" ? "CV" : "carta"} ya hecho: ${d.tex ?? d.pdf}`)
    const todo = miss.length === 2 ? "el CV y la carta" : miss[0] === "cv" ? "solo el CV" : "solo la carta"
    return [
      `/apply ${link}`,
      "",
      `Vacante ${i} de ${n} de una cola: "${app.role}" de ${app.company}, en el seguimiento (job_search_tracker.csv) con estado ${app.status}, fecha ${app.date}. Búscala por empresa y rol: el número de fila puede cambiar mientras corre la cola.`,
      "Corres sin nadie al teclado y otras sesiones trabajan en paralelo en otras vacantes: no hagas preguntas ni esperes confirmación, y toca solo la fila de esta vacante. El candidato ya decidió aplicar; tomar la vacante de la cola es su visto bueno para pasar de la evaluación a redactar.",
      `Documentos a generar: ${todo}.${have.length ? ` No rehagas lo que ya existe (${have.join("; ")}).` : ""} Para ahorrar tokens: si el anuncio dice que no se pide carta de presentación o el formulario no deja adjuntarla, no la hagas y anótalo en notes ("sin carta: el anuncio no la pide").`,
      "Si esa fila ya no está en pending ni en drafted, no hagas nada y explica por qué.",
      `Si la vacante no cumple (cerró o ya no existe, falla un deal-breaker, o el fit sale malo), no prepares documentos y bórrala del seguimiento con este comando, que además la marca como descartada para que no vuelva a Vacantes nuevas: bun portal/server/drop-posting.ts --company ${JSON.stringify(app.company)} --role ${JSON.stringify(app.role)} --source ${JSON.stringify(app.source)} --reason "<motivo corto>"`,
      "Si la vacante no se puede leer por un error de red pasajero, no la borres: déjala en pending y explica el motivo.",
      "Si todo va bien: sigue el flujo completo de /apply (skill apply), prepara esos documentos, compílalos y verifícalos, y al registrarla deja esa misma fila en drafted con las rutas de los documentos (no agregues otra fila).",
      "Termina con una sola línea: RESULTADO: drafted, RESULTADO: borrada - <motivo>, o RESULTADO: omitida - <motivo>.",
    ].join("\n")
  }
  type App = Awaited<ReturnType<typeof listApplications>>[number]

  /** One Claude session for many rows: "draft" runs /apply on pending rows, "apply" fills drafted rows' forms. */
  async function batchPrompt(apps: App[], task: "draft" | "apply"): Promise<string> {
    if (task === "draft") {
      return [
        `Prepara estas ${apps.length} postulaciones del seguimiento, una por una y en este orden.`,
        "Para cada una sigue el flujo completo de /apply (skill apply): evalúa el fit, prepara el CV y la carta, verifícalos y, al registrarla, cambia esa misma fila de pending a drafted (no agregues otra fila).",
        "Si una vacante ya cerró o el fit sale malo, no prepares documentos: dímelo y sigue con la siguiente. Al final dame un resumen de cuáles quedaron en drafted y cuáles no, y por qué.",
        "",
        ...apps.map((a, i) => `${i + 1}. "${a.role}" de ${a.company} (fila pending del ${a.date}): ${/^https?:\/\//.test(a.source) ? a.source : "sin enlace, usa el anuncio archivado"}`),
      ].join("\n")
    }
    const kits = await Promise.all(apps.map(applyKit))
    return [
      `Deja listas estas ${apps.length} postulaciones con Claude in Chrome, una tras otra, cada una en su propia pestaña.`,
      "Sigue las instrucciones de cada una. No envíes ningún formulario. Cuando una instrucción diga que me avises o me preguntes, anótalo y pasa a la siguiente; no te quedes esperando.",
      "Al terminar, dame una lista: las pestañas que quedaron listas para que yo dé el clic final, y las que quedaron con dudas o bloqueadas, con el motivo.",
      ...kits.flatMap((k, i) => ["", `## ${i + 1}. ${k.application.company}: ${k.application.role}`, k.claudePrompt]),
    ].join("\n")
  }

  /** Tracker row for a scraped posting moved from the pipeline into follow-up as pending. */
  function pendingRow(j: PipelineJob, today: string) {
    const alerts: string[] = []
    if (j.locationVerdict && j.locationVerdict !== "PASS") alerts.push(`ubicación ${j.locationVerdict}`)
    if (j.languageGate && j.languageGate !== "PASS") alerts.push(`idioma ${j.languageGate}${j.languageNote ? ` (${j.languageNote.slice(0, 120)})` : ""}`)
    if (j.rankScore === null) alerts.push("sin puntaje de /rank")
    const verdict = j.rankVerdict ? `${j.rankVerdict}; ` : ""
    return {
      date: today,
      company: j.company,
      role: j.title,
      channel: "portal",
      status: "pending",
      fit_rating: j.rankScore === null ? "" : String(j.rankScore),
      notes: `Vacantes nuevas ${today}: pending - ${verdict}${alerts.length ? alerts.join(", ") : "sin alertas"}`,
      source: j.url,
      deadline: j.deadline && /^\d{4}-\d{2}-\d{2}$/.test(j.deadline) ? j.deadline : "",
    }
  }

  const writeAllowed = (req: Request): Response | null => {
    const token = typeof opts.token === "function" ? opts.token() : opts.token
    if (token && req.headers.get("x-jobai-token") !== token) return fail(401, "missing or wrong X-JobAI-Token", "UNAUTHORIZED")
    const origin = req.headers.get("origin")
    if (origin) {
      const self = new URL(req.url).origin
      const ok = (opts.allowedOrigins ?? [self]).includes(origin)
      if (!ok) return fail(403, `origin ${origin} is not allowed to write`, "FORBIDDEN_ORIGIN")
    }
    return null
  }

  const sink = opts.sink
  const syncApps = (meta?: { origin?: string; note?: string }) =>
    mirror(sink?.applications ? async () => sink.applications!(await listApplications(root), meta) : undefined)

  const handler = async function handler(req: Request): Promise<Response> {
    const url = new URL(req.url)
    if (!url.pathname.startsWith(base)) return fail(404, "not found", "NOT_FOUND")
    const path = url.pathname.slice(base.length) || "/"
    const seg = path.split("/").filter(Boolean).map(decodeURIComponent)
    const m = req.method.toUpperCase()

    try {
      // ---- read endpoints
      if (m === "GET" && path === "/applications") {
        const apps = await listApplications(root)
        return json({ applications: apps, stats: computeStats(apps) })
      }
      if (m === "GET" && seg[0] === "applications" && seg.length === 2) {
        const app = (await listApplications(root)).find((a) => a.id === seg[1])
        if (!app) return fail(404, "application not found", "NOT_FOUND")
        return json({ application: app, posting: await readPosting(root, app) })
      }
      if (m === "GET" && path === "/prepare/status") return json({ prepare: await prepareStatus() })
      // Cheap change signal for live pages: poll it and refetch when it changes.
      if (m === "GET" && path === "/changes") return json({ stamp: await changeStamp(root) })
      if (m === "GET" && path === "/pipeline") {
        const { preferences } = await readPreferences(root)
        return json({ jobs: await listPipeline(root, [...(opts.excludeCompanies ?? []), ...preferences.companies.excluded]) })
      }
      // Move scraped postings into follow-up as pending rows: body { keys: [...] } or { all: true }.
      if (m === "POST" && path === "/pipeline/track") {
        const denied = writeAllowed(req)
        if (denied) return denied
        // prepare: also queue one unattended Claude session per moved row running /apply,
        // so each gets its CV and letter and moves from pending to drafted.
        const body = (await req.json().catch(() => ({}))) as { keys?: unknown; all?: boolean; prepare?: boolean }
        const keys = Array.isArray(body.keys) ? body.keys.filter((k): k is string => typeof k === "string") : []
        if (!body.all && !keys.length) return fail(400, "body needs { keys: [...] } or { all: true }", "BAD_REQUEST")
        const { preferences } = await readPreferences(root)
        const jobs = (await listPipeline(root, [...(opts.excludeCompanies ?? []), ...preferences.companies.excluded])).filter((j) => body.all || keys.includes(j.key))
        const today = new Date().toISOString().slice(0, 10)
        const res = await appendRows(root, jobs.map((j) => pendingRow(j, today)))
        // Rows tracked twice (e.g. by the daily routine and by hand) lose their extra pending copy.
        const dedupe = await removeDuplicates(root)
        const mirrorError = res.added.length || dedupe.removed.length ? await syncApps({ origin: "portal", note: `${res.added.length} vacantes pasadas a seguimiento` }) : null
        // Ids shift when duplicates are deleted: find the moved rows again by company and role.
        const now = await listApplications(root)
        const rows = res.added
          .map((r) => now.find((a) => a.company === r.company && a.role === r.role && a.status === "pending"))
          .filter((a): a is App => Boolean(a))
          .map((a) => ({ id: a.id, company: a.company, role: a.role }))
        let prepared: { count: number; left: number; launched: boolean; prompt: string } | null = null
        if (body.prepare && res.added.length) {
          const ids = new Set(rows.map((r) => r.id))
          const { take, left } = capPrepare((await listApplications(root)).filter((a) => ids.has(a.id)), preferences.apply.max_prepare)
          const launched = take.length ? await startPrepare(take, preferences.apply.workers) : false
          prepared = { count: take.length, left, launched, prompt: await batchPrompt(take, "draft") }
        }
        return json({ added: res.added.length, skipped: res.skipped, rows, prepared, duplicatesRemoved: dedupe.removed.length, mirrorError })
      }
      // Delete now the CV and letter of applications with no news (also runs on its own every 6 h).
      if (m === "POST" && path === "/applications/cleanup") {
        const denied = writeAllowed(req)
        if (denied) return denied
        return json({ cleaned: await cleanup() })
      }
      // Delete extra pending copies of postings tracked twice.
      if (m === "POST" && path === "/applications/dedupe") {
        const denied = writeAllowed(req)
        if (denied) return denied
        const res = await removeDuplicates(root)
        const mirrorError = res.removed.length ? await syncApps({ origin: "portal", note: `${res.removed.length} duplicados borrados` }) : null
        return json({ ...res, mirrorError })
      }
      if (m === "GET" && path === "/files") {
        const p = url.searchParams.get("path") ?? ""
        const f = await readDocument(root, p)
        const download = url.searchParams.get("download") === "1"
        return new Response(new Uint8Array(f.body), {
          headers: {
            "Content-Type": f.type,
            "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${f.name.replace(/"/g, "")}"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          },
        })
      }

      // ---- preferences
      if (m === "GET" && path === "/preferences") {
        const r = await readPreferences(root)
        const fx = await liveUsdCop(root)
        if (fx && !fx.stale) await mirror(sink?.fxRate ? () => sink.fxRate!(fx) : undefined)
        return json({ ...r, fx, derived: derived(r.preferences, effectiveRate(r.preferences, fx)) })
      }
      if (m === "GET" && path === "/fx") {
        return json({ fx: await liveUsdCop(root, { force: url.searchParams.get("refresh") === "1" }) })
      }
      if (m === "PUT" && path === "/preferences") {
        const denied = writeAllowed(req)
        if (denied) return denied
        const body = (await req.json()) as { preferences?: unknown; expectUpdatedAt?: string | null }
        if (!body || typeof body.preferences !== "object") return fail(400, "body needs { preferences, expectUpdatedAt }", "BAD_REQUEST")
        const saved = await writePreferences(root, body.preferences, body.expectUpdatedAt ?? null)
        const fx = await liveUsdCop(root)
        const mirrorError = await mirror(sink?.preferences ? () => sink.preferences!(saved) : undefined)
        return json({ preferences: saved, exists: true, fx, mirrorError, derived: derived(saved, effectiveRate(saved, fx)) })
      }

      // ---- profile files (personal, git-ignored)
      if (m === "GET" && path === "/profile") return json({ files: await listProfile(root) })
      if (m === "GET" && path === "/profile/file") {
        const f = await readProfileFile(root, url.searchParams.get("path") ?? "")
        return new Response(f.text, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Content-Disposition": `attachment; filename="${f.name.replace(/"/g, "")}"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          },
        })
      }
      if (m === "PUT" && path === "/profile/file") {
        const denied = writeAllowed(req)
        if (denied) return denied
        const body = (await req.json()) as { path?: string; text?: string; restoreDefault?: boolean }
        if (body.restoreDefault) await restoreDefault(root, body.path ?? "")
        else await writeProfileFile(root, body.path ?? "", body.text as string)
        return json({ files: await listProfile(root) })
      }

      // ---- mirror (full push of applications, pipeline, preferences and today's rate)
      if (m === "GET" && path === "/sync") return json({ enabled: Boolean(sink) })
      if (m === "POST" && path === "/sync") {
        const denied = writeAllowed(req)
        if (denied) return denied
        if (!sink) return fail(503, "no sink configured: pass `sink` to createJobAIHandler", "NO_SINK")
        const { preferences, exists } = await readPreferences(root)
        const out: Record<string, unknown> = {}
        if (sink.applications) out.applications = await sink.applications(await listApplications(root), { origin: "sync" })
        if (sink.jobs) out.jobs = await sink.jobs(await listPipeline(root, [...(opts.excludeCompanies ?? []), ...preferences.companies.excluded]))
        if (sink.preferences && exists) await sink.preferences(preferences)
        const fx = await liveUsdCop(root)
        if (sink.fxRate && fx && !fx.stale) await sink.fxRate(fx)
        return json({ ok: true, ...out })
      }

      // ---- application writes
      if (m === "POST" && seg[0] === "applications" && seg[2] === "status" && seg.length === 3) {
        const denied = writeAllowed(req)
        if (denied) return denied
        const body = (await req.json()) as { expect?: { company: string; role: string; status: string }; status?: string; note?: string }
        if (!body.expect || !body.status || !(STATUSES as readonly string[]).includes(body.status)) {
          return fail(400, `body needs expect {company, role, status} and a status in ${STATUSES.join("|")}`, "BAD_REQUEST")
        }
        const today = new Date().toISOString().slice(0, 10)
        const row = await updateStatus(root, {
          id: seg[1],
          expect: body.expect,
          status: body.status as Status,
          note: `portal: ${body.expect.status} -> ${body.status}${body.note ? ` (${String(body.note).replace(/\s+/g, " ").slice(0, 200)})` : ""}`,
          setDate: (body.expect.status === "drafted" || body.expect.status === "pending") && body.status === "applied" ? today : undefined,
        })
        const mirrorError = await syncApps({ origin: "portal", note: body.note ? String(body.note).slice(0, 200) : undefined })
        return json({ application: row, mirrorError })
      }
      // Many rows at once: body { ids, task: "draft" | "apply", launch? }. draft queues one session per row.
      // draft takes pending rows, apply takes drafted rows; others are skipped and reported.
      if (m === "POST" && path === "/applications/batch") {
        const denied = writeAllowed(req)
        if (denied) return denied
        const body = (await req.json().catch(() => ({}))) as { ids?: unknown; task?: string; launch?: boolean }
        const task = body.task === "draft" || body.task === "apply" ? body.task : null
        const ids = Array.isArray(body.ids) ? body.ids.filter((i): i is string => typeof i === "string") : []
        if (!task || !ids.length) return fail(400, 'body needs { ids: [...], task: "draft" | "apply" }', "BAD_REQUEST")
        if (task === "apply" && ids.length > BATCH_MAX) return fail(400, `at most ${BATCH_MAX} applications per apply batch`, "BAD_REQUEST")
        const want = task === "draft" ? "pending or drafted with a missing document" : "drafted"
        const all = await listApplications(root)
        const chosen = ids.map((id) => all.find((a) => a.id === id)).filter((a): a is App => Boolean(a))
        const { preferences: prefs } = await readPreferences(root)
        const capped = task === "draft" ? capPrepare(chosen, prefs.apply.max_prepare) : { take: chosen.filter((a) => a.status === "drafted"), left: 0 }
        const matching = task === "draft" ? [...capped.take] : capped.take
        if (!matching.length) return fail(400, `none of the selected rows is ${want}`, "BAD_REQUEST")
        const { take: apps, left } = capped
        const prompt = await batchPrompt(apps, task)
        if (body.launch) {
          if (!opts.launchClaude) return fail(501, "this server cannot start Claude Code: copy the instruction instead", "LAUNCH_UNAVAILABLE")
          // Drafting runs as a queue (one fresh session per row); applying stays one browser session.
          if (task === "draft") await startPrepare(apps, prefs.apply.workers)
          else await opts.launchClaude(prompt, root, task)
        }
        return json({ prompt, count: apps.length, left, skipped: ids.length - apps.length - left, launched: Boolean(body.launch), canLaunch: Boolean(opts.launchClaude) })
      }
      if (seg[0] === "applications" && seg[2] === "apply-launch" && seg.length === 3 && m === "POST") {
        const denied = writeAllowed(req)
        if (denied) return denied
        if (!opts.launchClaude) return fail(501, "this server cannot start Claude Code: copy the instruction instead", "LAUNCH_UNAVAILABLE")
        const app = (await listApplications(root)).find((a) => a.id === seg[1])
        if (!app) return fail(404, "application not found", "NOT_FOUND")
        await opts.launchClaude((await applyKit(app)).claudePrompt, root)
        return json({ ok: true })
      }
      // A pending row: open Claude Code on /apply for that posting, which drafts the CV and letter and moves the row to drafted.
      if (seg[0] === "applications" && seg[2] === "draft-launch" && seg.length === 3 && m === "POST") {
        const denied = writeAllowed(req)
        if (denied) return denied
        if (!opts.launchClaude) return fail(501, "this server cannot start Claude Code: copy the instruction instead", "LAUNCH_UNAVAILABLE")
        const app = (await listApplications(root)).find((a) => a.id === seg[1])
        if (!app) return fail(404, "application not found", "NOT_FOUND")
        await opts.launchClaude(draftPrompt(app), root, "draft")
        return json({ ok: true })
      }
      if (m === "GET" && seg[0] === "applications" && seg[2] === "draft-prompt" && seg.length === 3) {
        const app = (await listApplications(root)).find((a) => a.id === seg[1])
        if (!app) return fail(404, "application not found", "NOT_FOUND")
        return json({ prompt: draftPrompt(app), canLaunch: Boolean(opts.launchClaude) })
      }
      if (m === "GET" && seg[0] === "applications" && seg[2] === "apply-kit" && seg.length === 3) {
        const app = (await listApplications(root)).find((a) => a.id === seg[1])
        if (!app) return fail(404, "application not found", "NOT_FOUND")
        return json({ ...(await applyKit(app)), canLaunch: Boolean(opts.launchClaude) })
      }
      // ---- Gmail
      if (seg[0] === "gmail") {
        if (!gcfg) return fail(503, "Gmail is not configured: set the OAuth client in the handler options", "GMAIL_NOT_CONFIGURED")
        if (m === "GET" && seg[1] === "status") {
          const accounts = await gmail.listAccounts(gcfg)
          return json({ connected: accounts.length > 0, accounts, pending: (await gmail.listPending(root)).length, scan: scanJob })
        }
        if (m === "GET" && seg[1] === "connect") return Response.redirect(await gmail.authUrl(gcfg), 302)
        if (m === "GET" && seg[1] === "callback") {
          const err = url.searchParams.get("error")
          if (err) return new Response(`Gmail connection cancelled: ${err}`, { status: 400 })
          const email = await gmail.handleCallback(gcfg, url.searchParams.get("code") ?? "", url.searchParams.get("state") ?? "")
          const safe = email.replace(/[<>&"']/g, "")
          return new Response(`<!doctype html><meta charset=utf-8><p>Gmail conectado (solo lectura): ${safe}. Puedes cerrar esta pestaña.</p><script>setTimeout(()=>window.close(),1500)</script>`, {
            headers: { "Content-Type": "text/html; charset=utf-8" },
          })
        }
        if (m === "GET" && seg[1] === "scan") return json({ scan: scanJob })
        if (m === "GET" && seg[1] === "proposals") return json({ proposals: await gmail.listPending(root) })
        if (m === "POST") {
          const denied = writeAllowed(req)
          if (denied) return denied
          if (seg[1] === "scan") return json({ scan: startScan(gcfg) }, 202)
          if (seg[1] === "disconnect") {
            // Body { account } disconnects one mailbox; without it, every mailbox.
            const body = (await req.json().catch(() => ({}))) as { account?: string }
            await gmail.disconnect(gcfg, typeof body.account === "string" && body.account ? body.account : undefined)
            const accounts = await gmail.listAccounts(gcfg)
            return json({ connected: accounts.length > 0, accounts })
          }
          if (seg[1] === "proposals" && seg[2]) {
            const body = (await req.json()) as { approve?: boolean }
            const res = await gmail.resolveProposal(root, seg[2], body.approve === true)
            const mirrorError = res.applied ? await syncApps({ origin: "gmail" }) : null
            return json({ ...res, mirrorError })
          }
        }
      }

      return fail(404, "not found", "NOT_FOUND")
    } catch (e) {
      if (e instanceof FileDenied || e instanceof ProfileDenied) return fail(403, e.message, "FILE_DENIED")
      if (e instanceof TrackerConflict || e instanceof PreferencesConflict) return fail(409, e.message, "CONFLICT")
      if (e instanceof PreferencesInvalid) return json({ error: e.message, code: "INVALID", problems: e.problems }, 400)
      return fail(500, e instanceof Error ? e.message : String(e), "INTERNAL_ERROR")
    }
  }
  return Object.assign(handler, {
    busy: () => scanJob?.running === true || (prepareJob !== null && !prepareJob.finishedAt && !runnersDone(prepareJob)),
  })
}
