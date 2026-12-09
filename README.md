# JobAI: manual de implementación

Espacio de trabajo para la búsqueda de empleo: evalúa vacantes, adapta CV y cartas
con Claude Code, lleva el registro de postulaciones y lo expone en un **portal
local instalable como librería** en cualquier panel administrativo, con espejo
opcional en **tu propia base de datos**.

> Este repositorio es privado y **no contiene datos personales**: los archivos de
> perfil viven solo en tu equipo (ver [Archivos personales](#3-archivos-personales)).

## Contenido

1. [Qué incluye](#1-qué-incluye)
2. [Instalación desde cero](#2-instalación-desde-cero)
3. [Archivos personales](#3-archivos-personales)
4. [Portal local](#4-portal-local)
5. [Integrar en un panel Next.js](#5-integrar-en-un-panel-nextjs)
6. [Base de datos (tablas JOBAI_*)](#6-base-de-datos-tablas-jobai_)
7. [Gmail: estados automáticos](#7-gmail-estados-automáticos)
8. [Preferencias y tasa de cambio](#8-preferencias-y-tasa-de-cambio)
9. [Buscadores de vacantes](#9-buscadores-de-vacantes)
10. [Flujo diario con Claude Code](#10-flujo-diario-con-claude-code)
11. [Pruebas e integración continua](#11-pruebas-e-integración-continua)
12. [Seguridad y privacidad](#12-seguridad-y-privacidad)

---

## 1. Qué incluye

| Pieza | Ruta | Para qué |
|---|---|---|
| Flujo de Claude Code | `CLAUDE.md`, `.claude/commands/`, `.claude/skills/` | Evaluar fit, redactar y verificar CV/carta, `/scrape`, `/rank`, `/apply`, `/outcome`, `/gmail-sync` |
| Buscadores | `.agents/skills/*-search/` | CLIs de portales de empleo (Bun, sin dependencias en tiempo de ejecución) |
| `@jobai/portal-core` | `portal/packages/core` | API HTTP sobre los archivos: postulaciones, documentos, vacantes, Gmail, preferencias, perfil |
| `@jobai/portal-db` | `portal/packages/db` | Migraciones y sincronización con tu BD (PostgreSQL, SQL Server, MySQL, SQLite) |
| `jobai-portal-react` | `portal/packages/react` | Componentes React del portal. Instalable desde GitHub: `npm install github:DuvanVilladiego/jobai#v1.0.0` |
| Servidor local | `portal/server` | Sirve el portal en `127.0.0.1` sin instalar nada más |
| Plantillas por defecto | `templates/defaults/` | Versiones genéricas de los archivos de perfil |

Cada pieza es independiente: puedes usar solo la API, solo la BD, solo algunos
componentes o el portal completo.

## 2. Instalación desde cero

**Requisitos:** [Bun](https://bun.sh) ≥ 1.4, Python ≥ 3.10, Git. Para compilar
CVs y cartas: una distribución LaTeX con `lualatex` y `xelatex` (MiKTeX o TeX Live).
Para el flujo con IA: [Claude Code](https://claude.com/claude-code).

```bash
git clone https://github.com/<tu-usuario>/jobai.git
cd jobai

# 1. Crear los archivos de perfil que faltan a partir de las plantillas genéricas
python tools/restore_defaults.py

# 2. Personalizarlos (elige una):
#    a) dentro de Claude Code:   /setup
#    b) subir tus copias desde el portal, pestaña "Perfil" (paso 4)

# 3. Portal
cd portal
bun install
bun run start            # http://127.0.0.1:4317
```

## 3. Archivos personales

Estos archivos contienen tu perfil y están en `.gitignore`. El repositorio solo
guarda su versión genérica en `templates/defaults/<misma ruta>`:

| Archivo | Contenido |
|---|---|
| `CLAUDE.md` | Perfil, objetivos, deal-breakers, flujo |
| `.claude/skills/job-application-assistant/01-candidate-profile.md` | Educación, experiencia, habilidades |
| `.../02-behavioral-profile.md` | Perfil conductual |
| `.../04-job-evaluation.md` | Reglas de puntuación |
| `.../05-cv-templates.md`, `.../06-cover-letter-templates.md` | Guías de CV y carta |
| `.../07-interview-prep.md` | Historias STAR |
| `cv/main_example.tex` | CV base |
| `.claude/skills/job-scraper/search-queries.md` | Roles, prioridades y consultas de `/scrape` |
| `.agents/skills/ats-boards-search/watchlist.json` | Tus empresas objetivo (si no existe, se usa `watchlist.example.json`) |

Tampoco se suben: CVs y cartas generados, `job_search_tracker.csv`,
`documents/applications/`, `preferences.json`, `fx_rate.json`, `gmail_sync/`,
`reports/`, `company_research/`, `portal/.env`, `portal/.secrets/`,
`.profile-backups/`, `.private/` (respaldos y notas locales) y bases `*.sqlite`.

**Gestionarlos:** portal → **Perfil**: *Subir* reemplaza el archivo (la versión
anterior queda en `.profile-backups/`), *Descargar* baja la actual y *Restaurar
por defecto* vuelve a la plantilla. Por terminal:
`python tools/restore_defaults.py [--force]`.

## 4. Portal local

```bash
cd portal
bun run start            # compila la página y sirve http://127.0.0.1:4317
```

Pestañas: **Tablero** (estadísticas y embudo), **Postulaciones** (tabla, detalle,
CV y carta en PDF, anuncio archivado, cambio de estado, aplicación asistida),
**Vacantes nuevas** (resultado de `/scrape`), **Correo** (propuestas de Gmail),
**Preferencias** y **Perfil**.

**Aplicación asistida:** en una postulación → *Aplicar* → copia la instrucción y
pégala en Claude Code; Claude in Chrome llena el formulario **sin enviarlo**, tú
das el clic final y luego *Marcar como enviada* (pasa de `drafted` a `applied`).

Configuración en `portal/.env` (no se sube):

| Variable | Uso | Por defecto |
|---|---|---|
| `JOBAI_PORT` | Puerto del servidor | `4317` |
| `JOBAI_TOKEN` | Si se define, toda escritura exige el header `X-JobAI-Token` | sin token |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cliente OAuth de Gmail (paso 7) | Gmail desactivado |
| `JOBAI_DATABASE_URL` | `postgres://usuario:clave@host:5432/bd` o `sqlite:./jobai.sqlite` | sin BD |
| `JOBAI_DB_PREFIX` | Prefijo de tablas | `JOBAI_` |

## 5. Integrar en un panel Next.js

Compila los paquetes una vez y añádelos a tu panel:

```bash
cd portal && bun run build
# en tu panel:
npm install /ruta/a/jobai/portal/packages/core /ruta/a/jobai/portal/packages/react
npm install /ruta/a/jobai/portal/packages/db     # opcional, para la BD
```

**Ruta de API** `app/api/jobai/[...path]/route.ts`:

```ts
import { createJobAIHandler } from "@jobai/portal-core"

export const runtime = "nodejs"          // necesita el sistema de archivos
export const dynamic = "force-dynamic"

const handler = createJobAIHandler({
  root: process.env.JOBAI_ROOT!,          // ruta absoluta de la carpeta jobai
  basePath: "/api/jobai",
  token: process.env.JOBAI_TOKEN,         // opcional
  gmail: process.env.GOOGLE_CLIENT_ID ? {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    redirectUri: "https://tu-panel/api/jobai/gmail/callback",
  } : undefined,
  // sink: createSqlSink(db),            // opcional, ver paso 6
})

export { handler as GET, handler as POST, handler as PUT }
```

**Página** `app/admin/empleo/page.tsx`:

```tsx
import { JobAIPortal } from "jobai-portal-react"

export default function Page() {
  return (
    <JobAIPortal
      apiBase="/api/jobai"
      showHeader={false}
      tabs={["dashboard", "applications", "pipeline", "preferences"]}   // opcional
      labels={{ pipeline: "Vacantes" }}                                 // opcional
    />
  )
}
```

**Arma tu propio panel** con las piezas sueltas dentro de un `JobAIProvider`. Comparten una sola carga de datos y se actualizan solas después de cada escritura:

```tsx
import { JobAIProvider, StatCards, FunnelChart, ApplicationsTable, Pipeline, RefreshButton } from "jobai-portal-react"

<JobAIProvider apiBase="/api/jobai" token={token}>
  <RefreshButton />
  <StatCards />
  <FunnelChart />
  <ApplicationsTable columns={["company", "role", "status", "fit"]} />
  <Pipeline intro={false} limit={10} />
</JobAIProvider>
```

Cada componente tiene su propia documentación: props, ejemplos y endpoints que usa. Ver [`portal/packages/react/docs/`](portal/packages/react/docs/README.md).

**Estilos:** todo va bajo la clase `.jobai`. El tema se cambia con variables `--jobai-*` en cualquier ancestro ([theming](portal/packages/react/docs/theming.md)):

```css
.mi-panel { --jobai-accent: #0f766e; --jobai-ink: #111827; --jobai-line: #e5e7eb; --jobai-bg: transparent; }
```

> La API confía en quien la alcance: ponla detrás de la autenticación de tu panel.
> Las escrituras validan el `Origin` (CSRF) y, si defines `token`, el header.

**Endpoints** (relativos a `basePath`):

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/applications` | Postulaciones + estadísticas |
| GET | `/applications/:id` | Una postulación con su anuncio |
| POST | `/applications/:id/status` | Cambiar estado (`{expect, status, note}`) |
| GET | `/applications/:id/apply-kit` | Enlace, PDFs e instrucción para Claude |
| GET | `/files?path=` | CV, carta o anuncio (solo carpetas permitidas) |
| GET | `/pipeline` | Vacantes encontradas sin postulación |
| GET/PUT | `/preferences` | Leer/guardar preferencias |
| GET | `/fx[?refresh=1]` | Tasa USD/COP del momento |
| GET | `/profile` · GET/PUT `/profile/file` | Archivos de perfil |
| GET/POST | `/sync` | Estado / sincronización completa con la BD |
| GET/POST | `/gmail/...` | `status`, `connect`, `callback`, `scan`, `proposals/:id` |

### 5b. Como microfrontend (`<jobai-portal>`), sin instalar paquetes

El servidor local también sirve el portal como **Web Component** en `/jobai-portal.js`. La página
anfitriona lo carga en tiempo de ejecución, sea cual sea su framework: no importa código de JobAI, no
comparte su versión de React (va empaquetado dentro) y sus estilos quedan aislados en un Shadow DOM.
Actualizar JobAI no obliga a recompilar el panel.

1. En `portal/.env`, autoriza el origen del panel (y el de desarrollo si lo usas):
   ```
   JOBAI_ALLOWED_ORIGINS=https://tu-panel.dev,http://localhost:3000
   JOBAI_TOKEN=<cadena aleatoria>
   ```
   Solo esos orígenes reciben cabeceras CORS (incluida `Access-Control-Allow-Private-Network`, que exige
   Chrome cuando una página pública llama a `127.0.0.1`); cualquier otro sitio sigue sin poder leer la API.
   Las escrituras siguen pidiendo origen permitido y `X-JobAI-Token`.
2. Inicia el servidor: `cd portal && bun run start` (compila `jobai-portal.js` y lo sirve).
3. En la página del panel (protegida por login):
   ```html
   <script type="module" src="http://127.0.0.1:4317/jobai-portal.js"></script>
   <jobai-portal api-base="http://127.0.0.1:4317/api/jobai" token="..." show-header="false"></jobai-portal>
   ```
   Atributos: `api-base` (obligatorio), `token`, `title`, `show-header`, `tabs` (lista separada por comas).
   El elemento emite `jobai:ready` al montarse.

**Inicio bajo demanda (protocolo `jobai://`).** No hace falta dejar el servidor encendido:

1. Registra el protocolo una sola vez (Windows, sin permisos de administrador): `cd portal && bun run launcher:install`.
   Repítelo si mueves la carpeta o reinstalas bun; `bun run launcher:uninstall` lo quita.
2. El panel genera en el navegador una clave aleatoria y abre `jobai://start?token=<clave>`. Windows ejecuta
   `server/launch.ts` sin ventana: si el servidor está apagado lo arranca con esa clave; si ya corre,
   le entrega la clave nueva mediante una llave de control local (`portal/.secrets/control.key`, solo en tu equipo).
3. El servidor sigue encendido hasta que lo cierras o apagas el equipo: no se apaga por inactividad. Mientras el
   panel está abierto consulta `GET /api/jobai/health` cada 20 minutos (y al volver a su pestaña) para comprobar
   que sigue encendido; si no responde, muestra el botón para iniciarlo de nuevo.
   Si prefieres el apagado automático, pon `JOBAI_IDLE_SHUTDOWN=true` en `portal/.env`: el lanzador lo arranca
   con `--idle` y se apaga solo tras `JOBAI_IDLE_MINUTES` (20 por defecto) sin peticiones.

El enlace solo acepta `start` con una clave de 32 a 128 caracteres URL-safe; nada de él llega a una consola.
Con este modo no se necesita `JOBAI_TOKEN` fijo. Registros: `portal/.logs/` (ignorado por git).

Limitaciones: el portal lee archivos de este equipo, así que solo funciona en el navegador del equipo donde
corre JobAI (o donde lo publiques tú). Safari bloquea que una página `https` llame a `127.0.0.1`; usa Chrome,
Edge o Firefox. Chrome puede pedir permiso de acceso a la red local la primera vez.

## 6. Base de datos (tablas JOBAI_*)

Alternativa a Notion. Los archivos siguen siendo la fuente de verdad (Claude los
escribe); la BD es un espejo para tus reportes o tus aplicaciones.

```ts
import { Pool } from "pg"
import { createSqlSink, fromPg, migrate } from "@jobai/portal-db"

const db = fromPg(new Pool({ connectionString: process.env.DATABASE_URL }))
await migrate(db)                               // idempotente; { prefix: "JOBAI_" }
const sink = createSqlSink(db)                  // pásalo a createJobAIHandler({ sink })
```

| Adaptador | Cliente |
|---|---|
| `fromPg(pool)` | `pg` (PostgreSQL) |
| `fromMssql(pool)` | `mssql` (SQL Server) |
| `fromMysql(pool)` | `mysql2/promise` |
| `fromBunSql(sql)` | cliente Postgres integrado de Bun |
| `fromSqlite(db)` | `bun:sqlite` o `better-sqlite3` |

Otro cliente (Prisma, Drizzle, Knex): implementa `SqlExecutor`, un método
`query(sql, params)` y opcionalmente `transaction(fn)`.

| Tabla | Contenido |
|---|---|
| `JOBAI_MIGRATIONS` | Versiones aplicadas con checksum |
| `JOBAI_APPLICATIONS` | Una fila por postulación (clave: empresa + rol normalizados) |
| `JOBAI_STATUS_HISTORY` | Cada cambio de estado con origen (`portal`, `gmail`, `sync`) y nota |
| `JOBAI_JOBS` | Vacantes de `/scrape` |
| `JOBAI_PREFERENCES` | Documento de preferencias (JSON) |
| `JOBAI_FX_RATES` | Una tasa USD/COP por día |

**Cómo sincroniza:** cada escritura del portal se replica justo después de
guardarse en disco; `POST /sync`, el botón *Sincronizar BD* o
`bun run db:sync` empujan todo. Solo lee claves y hashes y escribe las filas que
cambiaron, en una transacción. Si la BD no responde, el portal sigue con los
archivos y devuelve `mirrorError`.

**Servidor local:** con `JOBAI_DATABASE_URL` en `portal/.env` migra y sincroniza
al arrancar. Terminal: `bun run db:migrate`, `bun run db:sync`.

**Nuevas versiones del esquema:** añade una entrada a `MIGRATIONS` en
`portal/packages/db/src/migrations.ts`; nunca modifiques una ya aplicada (el
checksum lo detecta).

## 7. Gmail: estados automáticos

1. Google Cloud Console → proyecto nuevo → habilita **Gmail API** → pantalla de
   consentimiento (Externa, agrega tu correo como usuario de prueba) → **ID de
   cliente OAuth** tipo *Aplicación web* con URI de redirección
   `http://127.0.0.1:4317/api/jobai/gmail/callback` (o la de tu panel).
2. Pon `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `portal/.env`.
3. Portal → **Correo** → *Conectar Gmail* (permiso de solo lectura).

*Revisar correo* clasifica correos de las empresas a las que aplicaste (acuse,
prueba técnica, entrevista, oferta, rechazo; inglés y español) y **propone**
cambios con la frase que los activó. Nada se escribe hasta que pulsas *Aprobar*.
Nunca propone `hired` ni `offer_declined`. Los tokens quedan en `portal/.secrets/`.

## 8. Preferencias y tasa de cambio

Portal → **Preferencias** guarda `preferences.json` (salario mínimo y
aspiración, contrato, modalidad y días de oficina, roles, sectores y empresas
excluidas, inglés, trabajo freelance, rutina diaria y notas). `/rank`, `/apply`,
la evaluación de fit y la rutina diaria lo leen primero. Cada guardado se valida
y la versión anterior queda en `preferences.history.jsonl`.

**Tasa USD/COP:** por defecto *del momento* (TRM oficial de la Superintendencia
Financiera vía datos.gov.co, con respaldo de mercado y caché de 6 horas en
`fx_rate.json`); se puede fijar a mano.

## 9. Buscadores de vacantes

| Portal | Carpeta | Cobertura |
|---|---|---|
| LinkedIn | `.agents/skills/linkedin-search` | General |
| Get on Board | `.agents/skills/getonboard-search` | Tecnología LATAM, salarios en USD |
| Himalayas | `.agents/skills/himalayas-search` | Remoto, empresas extranjeras que contratan en Colombia/LATAM |
| Greenhouse / Lever / Ashby | `.agents/skills/ats-boards-search` | Lista de empresas en `watchlist.json` (pagos, infraestructura) |
| Portales daneses | `jobindex`, `jobnet`, `jobbank`, `jobdanmark`, `freehire` | Desactivados |

Ejemplo: `bun run .agents/skills/himalayas-search/cli/src/cli.ts search -q "java" --format table`.
Activa o desactiva cada uno con `enabled:` en su `SKILL.md`. Para que Claude Code
no pida confirmación en cada llamada, agrega
`"Bash(bun run .agents/skills/<portal>/cli/src/cli.ts:*)"` a `.claude/settings.json`
y a `ALLOWED_PERMISSIONS` en `tools/security_guards.py`.

## 10. Flujo diario con Claude Code

```text
/scrape          busca vacantes nuevas en los portales activos
/rank            las puntúa contra tu perfil y preferences.json
<enlace>         evaluar una vacante y, si encaja, generar CV + carta
/outcome         registrar el resultado de una postulación
/gmail-sync      actualizar estados desde Gmail (o pestaña Correo)
/html-report     tablero HTML estático
```

Rutina diaria (configurable en Preferencias): de lunes a viernes elige las N
mejores vacantes, redacta y verifica CV y carta, las registra como `drafted` y,
si hay BD configurada, ejecuta `bun run db:sync`.

## 11. Pruebas e integración continua

```bash
python -m unittest discover -s tests          # framework (883 pruebas)
cd portal && bun run typecheck && bun run test  # portal + BD
cd .agents/skills/<portal>/cli && bun test      # cada buscador
```

GitHub Actions (`.github/workflows/ci.yml`) ejecuta `tools/restore_defaults.py`
tras cada checkout para tener los archivos de perfil genéricos, porque los reales
no están en el repositorio.

## 12. Seguridad y privacidad

- Repositorio **privado**; los datos personales están en `.gitignore`.
- El portal escucha solo en `127.0.0.1`; la API sirve archivos únicamente de
  `cv/`, `cover_letters/` y `documents/applications/`, y escribe solo el tracker,
  `preferences.json` y los 10 archivos de perfil permitidos.
- Gmail en solo lectura; los correos son datos no confiables y nunca se guardan
  completos.
- La BD no recibe correos ni documentos, solo metadatos de postulaciones.
- Claude nunca envía una postulación: deja el formulario listo y tú das el clic.

---

# Framework base (ai-job-search)

> Lo que sigue es la documentación del proyecto original sobre el que se construyó este repositorio. El manual de implementación de este repositorio es la parte de arriba.

<p align="center">
  <img src="assets/readme/hero.svg" alt="AI Job Search. Pip the courier bird carries an application along a flight path to its destination. The job search that runs on your machine." width="100%">
</p>

<p align="center">
  <a href="https://github.com/ai-job-search-dev/ai-job-search/actions/workflows/ci.yml"><img src="https://github.com/ai-job-search-dev/ai-job-search/actions/workflows/ci.yml/badge.svg" alt="CI" height="20"></a>
  &nbsp;
  <a href="https://claude.com/claude-code"><img src="https://img.shields.io/badge/built_on-Claude_Code-2A9D8F?style=flat" alt="Built on Claude Code" height="20"></a>
  &nbsp;
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2A9D8F?style=flat" alt="MIT license" height="20"></a>
</p>

<p align="center">
  <a href="https://trendshift.io/repositories/43622?utm_source=trendshift-badge&amp;utm_medium=badge&amp;utm_campaign=badge-trendshift-43622" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/trendshift/repositories/43622/daily" alt="MadsLorentzen%2Fai-job-search | Trendshift" width="250" height="55"/></a>
</p>

<p align="center">
  An AI-powered job application framework built on <a href="https://claude.com/claude-code">Claude Code</a>.<br>
  Fork it, fill in your profile, and let Claude evaluate job postings, tailor your CV,<br>
  write cover letters, and prepare you for interviews.
</p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="#commands"><b>Commands</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="#how-apply-works"><b>How /apply works</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="#customization"><b>Customization</b></a>
  &nbsp;&nbsp;&nbsp;
  <a href="SETUP.md"><b>Setup guide</b></a>
</p>

> [!NOTE]
> This is an independent open-source project and is not affiliated with, endorsed by, sponsored by, or maintained by Anthropic. Anthropic and Claude Code are referenced only to describe the toolchain this workflow uses.
>
> This project has **no affiliated cryptocurrency, token, or paid sponsorship program**. Anything claiming otherwise is unauthorized and should be treated as a scam. The only ways to support the project are the Ko-fi link below and contributing on GitHub.

## Does it actually work?

I'm a geophysicist by training. When my position was cut in late 2025, I built this framework to run my own job search - the same `/scrape`, `/apply`, and `/interview` workflow in this repo, used weekly, on my own career. I was upfront about it with every employer I spoke to, and instead of counting against me, it usually sparked a genuine technical conversation.

<p align="center">
  <img src="assets/readme/letters.svg" alt="69 envelopes for 69 tailored applications. 20 of them light up as first interviews, and one is sealed as the signed contract." width="100%">
</p>

Sixty-nine tailored applications, twenty first interviews, and one signed contract later, I started as an AI engineer in June 2026. People kept asking whether this actually works. It got me hired. Now it's yours.

*The longer version, including the full application funnel, is on [LinkedIn](https://www.linkedin.com/in/mads-lorentzen/).*

<p align="center">
  <i>Did this save you a Sunday of cover-letter writing? Consider a coffee.<br>
  Did it land you the job? Maybe two.</i> ☕
</p>

<p align="center">
  <a href="https://ko-fi.com/madslorentzen">
    <img src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" alt="Buy me a coffee at ko-fi.com" height="40">
  </a>
</p>

## What this is

A structured workflow that turns Claude Code into a full-stack job application assistant. Six commands carry you from an empty profile to a tracked result:

<p align="center">
  <img src="assets/readme/route.svg" alt="The workflow in order: /setup builds your profile, /scrape finds new postings, /rank shortlists the fits, /apply tailors a CV and cover letter, /interview preps every round, /outcome tracks each result." width="100%">
</p>

The core workflow (self-profiling, fit evaluation, and the drafter-reviewer application pipeline) is **language- and country-agnostic**. The job portal search skills are built for the Danish market (Jobindex, Jobnet, Akademikernes Jobbank, etc.), but the pattern is designed to be swapped for your local job boards.

The framework encodes career guidance best practices, including structured evaluation criteria, forward-looking cover letter framing, and optional salary benchmarking.

## Quick start

> 🎥 **Prefer to see it in action first?** [The Next New Thing did a hands-on walkthrough](https://www.youtube.com/watch?v=HoVxjMNFYv4) of how the workflow is actually used, from setup to a finished application (recorded August 2026 - commands may have evolved since).

### What you need

| | |
|---|---|
| **[Claude Code](https://claude.com/claude-code)** | The CLI. No free tier: a Claude Pro/Max/Team subscription or Anthropic API credits (pay-per-token, usually cheaper for occasional use). |
| **Python 3.10+** | For the tools in `tools/`. |
| **[Bun](https://bun.sh)** | Runs the job search CLI tools. |
| **LaTeX** | A distribution with `lualatex` and `xelatex`: [TeX Live](https://tug.org/texlive/), [MacTeX](https://tug.org/mactex/), [TinyTeX](https://yihui.org/tinytex/), or [MiKTeX](https://miktex.org/). |
| **pypdf** *(optional)* | `pip install pypdf` for `/apply`'s ATS parseability check. |

<details>
<summary>Fine print: other agents, LaTeX engines, PDF text extraction</summary>

- **Using a different agent tool** (Codex, Antigravity, Gemini CLI)? Start at [`AGENTS.md`](AGENTS.md) - the portal search skills work there out of the box, and [community forks](https://github.com/ai-job-search-dev/ai-job-search/discussions/78) adapt the full workflow.
- **LaTeX engines.** The CV compiles with `lualatex` (pdflatex often fails on modern MiKTeX installs with `fontawesome5` font-expansion errors); the cover letter compiles with `xelatex` because `cover.cls` requires `fontspec`. If using a minimal TeX install such as TinyTeX or BasicTeX, install the extra packages listed in [SETUP.md](SETUP.md#minimal-tex-install-tinytexbasictex).
- **PDF text extraction.** `pypdf` is BSD-licensed and needs no Poppler. Poppler `pdftotext` remains a fallback (macOS: `brew install poppler`, Debian/Ubuntu: `apt install poppler-utils`, Windows: `choco install poppler`). If both are missing, the check degrades to a visual keyword review.

</details>

### 1. Fork and clone

```bash
gh repo fork ai-job-search-dev/ai-job-search --clone
cd ai-job-search
```

> [!IMPORTANT]
> **A fork of this repo is always public** — GitHub does not allow private forks of
> public repositories — and `/setup` (step 3 below) writes your personal data (name,
> contact details, employment history, salary expectations) into **tracked** files.
> If this copy is for your own job search rather than for contributing changes back,
> use a **private repository** with this repo as `upstream` instead — the two-minute
> recipe is in [SETUP.md section 8](SETUP.md#8-pulling-upstream-updates-into-your-fork),
> and every update workflow works identically. Fork only to contribute.

### 2. Install job search tools

```bash
python3 tools/install_portal_clis.py   # Windows: python tools\install_portal_clis.py
```

<details>
<summary>What the installer does</summary>

It runs `bun install` in every portal CLI under `.agents/skills/*/cli/` - discovered, not listed, so a portal you add with `/add-portal` or copy from another fork is included on a fresh clone. Every install runs with `--ignore-scripts`, and a CLI whose `package.json` declares an install-time lifecycle script, `trustedDependencies` or `workspaces`, or that has a `bunfig.toml` or `.npmrc` beside it, is skipped and reported rather than run. `--dry-run` shows what it would install.

For `linkedin-search` and `freehire-search` the install is optional: both have zero runtime dependencies and run with plain `bun`; `bun install` only pulls TypeScript dev types.

</details>

### 3. Set up your profile

```bash
claude
# Then inside Claude Code:
/setup
```

`/setup` offers three paths: read your `documents/` folder if you have one populated (CV PDF, LinkedIn export, diplomas, reference letters, past applications), import a single CV pasted in chat, or walk through an interview. It auto-detects what you have and asks. Documents-folder mode is idempotent and safe to re-run as you add more material; see `documents/README.md` for the layout.

### 4. Search for jobs

```bash
/scrape
```

This searches multiple job portals for positions matching your profile, deduplicates results, and presents them sorted by fit. Pick a match to run `/apply` on it directly — or, when a scrape returns more jobs than you want to eyeball, run `/rank` to batch-score them all against the fit framework and get a ranked shortlist first.

### 5. Apply to a job

```bash
/apply https://jobindex.dk/job/1234567
```

If the URL can't be fetched (some job portals block automated access), you can paste the job description directly instead:

```bash
/apply <paste the full job description here>
```

This runs the full workflow: evaluate fit, draft CV + cover letter, review with a second agent, revise, and present the final output. The posting passes a deterministic integrity gate first (hidden text, invisible characters, instruction-shaped lines, hidden links), and its one-line verdict opens the evaluation; the agents that fetch and review read-only.

> [!WARNING]
> Postings are treated as untrusted input (the workflow follows no instructions embedded in them and fetches no links from their body), but agentic defenses are instruction-level, not a sandbox - on an unfamiliar job board, skim what was fetched and written before you hit send. Details in [SECURITY.md](SECURITY.md).

## Commands

`/setup`, `/scrape`, and `/apply` form the core workflow. Ten more commands extend it once your profile is in place.

| Command | What it does |
|---|---|
| **`/setup`** | Builds your profile from your documents, a pasted CV, or an interview |
| **`/scrape`** | Searches job portals for postings that match your profile |
| **`/apply`** | Evaluates fit, then drafts, reviews, and compiles a tailored CV and cover letter |
| `/rank` | Batch-scores a scrape into a ranked shortlist |
| `/interview` | Builds a stage-specific prep pack and runs a mock interview |
| `/outcome` | Records results, archives what you sent, and drafts follow-ups |
| `/gmail-sync` | Proposes application status updates from your Gmail |
| `/notion-sync` | Publishes a read-only view of your pipeline to Notion |
| `/html-report` | Generates an offline dashboard of your applications |
| `/expand` | Adds competencies found in your public profiles and course syllabi |
| `/upskill` | Maps your skill gaps and builds a learning plan |
| `/add-template` | Registers your own CV or cover letter template |
| `/add-portal` | Generates a search skill for a job board in your market |
| `/reset` | Wipes profile data or documents - see [Starting over](#starting-over) |

<details>
<summary><b>Full command reference</b></summary>

- **`/interview`** preps you for a scheduled interview on a tracked application. It builds a stage-specific prep pack from the application's archive (the exact posting, the CV and cover letter the interviewer actually read, feedback recorded from earlier rounds), researches the company and interviewers with a verify-before-use rule, maps likely questions to your STAR examples, and offers a mock interview following the roleplay protocol in `07-interview-prep.md`. Gaps get honest bridge answers, never invented experience.
- **`/outcome`** records what happened to an application - interview stages, offers, rejections, silence. It archives the submitted CV, cover letter, and posting text into `documents/applications/<company>_<role>/`, keeps `outcome.md` in the format `/setup` Path A parses, and updates the tracker. It also owns the stretch before there is an outcome to record: `/outcome followup` surfaces open applications that have gone quiet (default 10 days), drafts a short channel-appropriate follow-up in your writing style using only claims from the materials you already submitted (drafts only, never sends; at most twice per application), and offers a thank-you note in the same turn an interview stage is recorded. Once a few applications resolve, it points you back to `/setup` to calibrate the fit framework from what actually got interviews.
- **`/notion-sync`** publishes a one-way, read-only view of the pipeline into a Notion database via the official Notion MCP server (OAuth, no API keys) - one row per ranked job plus every tracked application, with a write-once briefing page per row. The repo files stay the system of record: nothing syncs back, and documents sync as filenames only. Complements `/html-report`: that is the deep offline dashboard you regenerate at your desk; this is the glanceable live view from anywhere Notion runs (desktop, web, phone).
- **`/gmail-sync`** reads your Gmail (via the Gmail connector) for status signals on your open applications - interview invites, assessment links, offers, rejections - and proposes them as a batch for you to approve before anything is written to the tracker or `outcome.md`, citing the source email on every proposed change. Offers stop short of proposing `hired`/`offer_declined` since that's your call; conflicting or unmatched signals get flagged for a manual `/outcome` pass instead of guessed.
- **`/rank`** bridges `/scrape` and `/apply`: it batch-scores all newly scraped postings against the fit framework (parallel agents fetch each posting and score the five evaluation dimensions) and returns a ranked shortlist with honest per-job strengths and gaps. Deal-breakers veto, deadlines get urgency flags, dead postings get marked expired. Pick a number and it hands off to the full `/apply` workflow.
- **`/expand`** enriches your profile by scanning public sources you've already linked in it (GitHub repos, portfolio site, Kaggle, Google Scholar) and looking up syllabi for named courses and certifications. Discovered competencies are added to your profile with a source tag. Useful right after `/setup` to surface skills that documents alone don't make explicit.
- **`/upskill`** analyzes the gap between your profile, your tracked job postings, and your ranked-but-untracked postings (`/rank`'s recorded gaps in `job_scraper/seen_jobs.json`) — or a single posting via `/upskill <URL>`. Produces a prioritized heatmap of skill gaps and a learning plan with web-searched study resources and time estimates. Useful for career planning between applications.
- **`/html-report`** generates a self-contained HTML dashboard from `job_search_tracker.csv` and the application archives — stat cards, status/sector/channel/funnel charts (inline SVG, no external dependencies), and a filterable applications table. Opens directly in a browser, fully offline. Re-run it any time after `/apply` or `/outcome` adds new entries.
- **`/add-template`** registers your own CV or cover letter template (LaTeX, Typst, or another toolchain) in place of the stock ones. It captures the template's instructions (source extension, compile command, fonts, style rules, page limit), runs a mandatory test compile, and wires the template into `/apply`. See [Custom templates](#custom-templates) below.
- **`/add-portal`** generates a job-portal search skill for a job board in your market. It investigates the portal (search URL pattern, result structure, access rules), scaffolds the CLI skill from the same structure as the shipped ones, and test-runs a live query before registering. See [Job search tools](#job-search-tools) below.

</details>

## How `/apply` works

<p align="center">
  <img src="assets/readme/apply.svg" alt="A job posting passes an integrity gate and fit evaluation, then loops through draft, review, revise, and compile plus inspect until the CV is exactly two pages, the cover letter one page, and the ATS text layer is checked." width="100%">
</p>

The `/apply` command runs a **drafter-reviewer workflow** with mandatory PDF compilation:

1. **Parse** the job posting (URL or text)
2. **Evaluate fit** against your profile (skills, experience, culture, location, career alignment)
3. **Draft** a tailored CV and cover letter in LaTeX
4. **Spawn a reviewer agent** that researches the company and critiques the drafts
5. **Revise** based on the reviewer's feedback
6. **Compile and inspect** both PDFs: lualatex for the CV, xelatex for the cover letter. Claude reads the rendered pages and iterates on the LaTeX until the CV is exactly 2 pages with no orphaned entry titles, and the cover letter is exactly 1 page with the signature visible and fonts consistent.
7. **ATS-check the CV**: extract the PDF's text layer (`pdftotext`, optional dependency) and verify it the way an ATS parser sees it — contact details present as literal text, no garbled glyphs, sane reading order — then score the posting's keyword coverage against the extraction. Keywords the profile genuinely supports get added; genuine gaps stay visible, never stuffed.
8. **Present** the final output with a verification checklist

All claims in the CV and cover letter are verified against your actual profile. The system never fabricates skills or experience.

<details>
<summary><b>What makes this workflow different</b></summary>

- **PDF verification loop.** Most LaTeX-resume templates produce "looks fine in the .tex" output that breaks in the PDF: job titles orphan to the next page, cover letters spill onto page 2, bullet fonts silently fall back to the body font. The `/apply` command compiles and visually inspects every PDF and applies targeted fixes (`\needspace`, `\enlargethispage`, font-matching wrappers for list items) until the layout is clean. This runs automatically on every application.
- **ATS verification on the PDF text layer.** An ATS reads the PDF's embedded text, not the rendered page — and LaTeX can silently produce PDFs whose text extracts as garbage (icon glyphs where the email should be, interleaved lines from multi-column layouts). `/apply` extracts the compiled CV's text layer with `pdftotext` and verifies contact details, reading order, and the posting's keyword coverage against what a parser actually sees. Honesty rule enforced: a keyword the profile doesn't support is acknowledged as a gap, never stuffed in.
- **Relevance-weighted CV cutting.** When a CV overflows 2 pages, the workflow does not cut mechanically from the "oldest" section. It scores each candidate line by (a) relevance to the target posting, (b) uniqueness in the document, and (c) whether the cover letter depends on it, and cuts the lowest-total-score line first. An older-role bullet that hits posting keywords survives ahead of a recent-role bullet that does not.
- **Drafter-reviewer separation.** The drafter writes; a second Claude agent, spawned with a fresh context, researches the company and critiques the drafts. The drafter then revises. This catches missed keywords, weak framing, and generic language that a single pass often leaves in.
- **Token-efficient reviewer dispatch.** The reviewer agent receives drafts inline rather than re-reading them, and the verification checklist runs once at the end of the workflow rather than being duplicated by both agents. Note: the new compile-and-inspect step in Step 5 spends some of those savings on PDF rendering and layout iteration — the workflow trades some end-to-end token cost for a real reduction in broken PDFs reaching the user.

</details>

## Customization

### Which files to edit manually

If you prefer editing files directly instead of using `/setup`:

| File | What to change |
|------|---------------|
| `CLAUDE.md` | Your full profile (name, education, experience, skills, goals) |
| `01-candidate-profile.md` | Structured version of your CV data |
| `02-behavioral-profile.md` | Your behavioral assessment or self-assessment |
| `04-job-evaluation.md` | Skill match areas, career goals, motivation filters |
| `05-cv-templates.md` | Profile statement templates for different role types |
| `07-interview-prep.md` | Your STAR examples from actual experience |
| `search-queries.md` | Job search queries for your skills and location |

### Updating your search queries

As your priorities evolve, you can reconfigure just the job search without re-running the full profile setup:

```
/setup --section search
```

This re-runs the search configuration interview: which roles to target, which skills to search for, which locations, and which portals. It also suggests role types you may not have considered based on your profile.

### Custom templates

The CV uses [moderncv](https://ctan.org/pkg/moderncv) (banking style). The cover letter uses a custom `cover.cls` with Lato/Raleway fonts. Both are LaTeX — the reference engine this repo ships and maintains.

To use your own template instead — LaTeX, [Typst](https://typst.app/), or any other toolchain that compiles to PDF from the command line — run:

```
/add-template
```

Point it at your source file (a `.tex` file plus any `.cls`/`.sty` files or bundled fonts; a `.typ` file plus any local packages; or an equivalent for another toolchain). The command interviews you for the template's instructions — source extension, compile command, fonts and where they live, style rules to preserve, hard page limit — stores everything under `templates/`, runs a mandatory test compile, and activates the template so `/apply` drafts and compiles from it. Templates are stored with `[PLACEHOLDER]` tokens instead of personal data, so they're safe to commit and share.

- `/add-template --list` shows registered templates
- `/add-template --use <name>` switches between them
- `/add-template --use default` reverts to the stock moderncv / cover.cls templates

If you prefer doing it by hand, the manual route still works: update the guidance in `05-cv-templates.md` and `06-cover-letter-templates.md`.

### Job search tools

The four Danish CLI tools in `.agents/skills/` (Jobbank, Jobdanmark, Jobindex, Jobnet) demonstrate the pattern for building a job-portal integration for a specific market. If you're in a different country, run:

```
/add-portal
```

Give it your local job board's URL. The command investigates the portal (search-URL pattern, result-page structure, robots.txt/access rules), scaffolds a CLI skill with the same structure, commands, and output contract as the shipped ones, and test-runs a live query before registering anything. Auth-walled portals are declined, and portals with restrictive terms get a prominent personal-use-only warning in the generated skill. The generated skill is market-specific and lives in your fork; the generator itself is the universal part.

Maintaining a fork adapted to your market or language? Add it to the [Community forks & adaptations](https://github.com/ai-job-search-dev/ai-job-search/discussions/78) thread so others can find it.

For **country-agnostic** starting points outside Denmark, the repo ships two portal skills alongside the Danish demos:

- **`linkedin-search`** — built on LinkedIn's public, unauthenticated `jobs-guest` endpoints. Field-agnostic, **zero runtime dependencies** (runs with just `bun`), and takes the search location as an explicit flag, so it works for any market out of the box (`-l "Berlin, Germany"`, `-l "Mumbai, Maharashtra, India"`, `-l "Remote"`, …). Intended for **personal use only** — automated access is against LinkedIn's Terms of Service, so keep volume low. See `.agents/skills/linkedin-search/SKILL.md`.
- **`freehire-search`** — queries the [freehire.me](https://freehire.me) aggregator's public REST API (JSON, no API key). Tech-focused (software, data, engineering, DevOps, remote), multi-market via facet flags (`--region`, `--country`, `--remote`), and **zero runtime dependencies**. Unlike the HTML-scraping Danish portals, results come back structured (skills, seniority, category). The backend is MIT-licensed and [self-hostable](https://github.com/strelov1/freehire) — point `FREEHIRE_API_URL` at your own instance if you prefer. See `.agents/skills/freehire-search/SKILL.md`.

### Extending the framework: portals, templates, criteria - and borrowing from other forks

Everything above adds up to an extension model, so here it is stated plainly. The framework has three extension points, and none of them require touching upstream:

1. **Portal skills** - the module system for job boards. Every `*-search` skill is a self-contained folder under `.agents/skills/` with the same contract (a `search`/`detail` CLI, `--format json|table|plain` output, an `enabled:` flag in its `SKILL.md`, its own tests). `/scrape` auto-discovers any installed skill that follows the contract - nothing to register, nothing to wire up. `/add-portal` generates new ones; the [community portal index](https://github.com/ai-job-search-dev/ai-job-search/discussions/78) catalogs the ones other forks have built.
2. **Document templates** - `/add-template` registers any CV or cover-letter toolchain that compiles to PDF from the command line, LaTeX or otherwise.
3. **Evaluation criteria** - deal-breakers and preferences in your profile are free-form, and the evaluation rubric scores against whatever you put there. "Strong parental-leave terms", "minimum salary X per my union's scale", "no on-call" - each is one profile line, no code, and it carries real weight in `/rank` and `/apply` fit evaluations.

<details>
<summary>How the Language Gate handles language deal-breakers</summary>

Language is the one deal-breaker type with dedicated, structured handling: `/setup` captures every language you work in and your level (asked directly, or inferred from your CV/LinkedIn export) into a `Languages` table, and the Language Gate (`04-job-evaluation.md`) hard-rejects a posting that requires a language you haven't declared at all, while flagging - not auto-rejecting - one that asks for a higher level than you declared in a language you do work in, so a borderline case (a strict "fluent" bar against your own B1/B2, say) gets your judgment instead of a silent drop.

</details>

**Borrowing a portal skill from another fork** is the intended way to get a board that upstream doesn't ship: find it in the [portal index](https://github.com/ai-job-search-dev/ai-job-search/discussions/78), open that fork, and copy the one folder into your own `.agents/skills/`. Before you run it:

- **Read the code.** All of it - these CLIs run pre-approved on your machine (`.claude/settings.json` allowlists them) against your career data. Check that the only network calls go to the job board it claims to search, that `package.json` has no `dependencies` and no lifecycle scripts (`postinstall` etc.), and that nothing reads or writes outside its own folder.
- **Run its tests offline** (`bun test` in the skill's `cli/` directory) - a well-built skill's tests pass with no network access.
- Check the `enabled:` flag and the skill's own ToS notes.

The copy step is manual on purpose. Your settings already allow installed portal skills to run without asking each time - so an installer that fetched them from third-party repos for you would skip the one check that matters: you, reading the code first. There isn't one, and that's a security decision rather than a missing feature.

Market-specific *data sources* (a national salary database, local award-rate tables) follow the same pattern as portals: they belong in a market fork, shared via [#78](https://github.com/ai-job-search-dev/ai-job-search/discussions/78), not upstream.

### Salary benchmarking

The salary tool works with any salary data you provide (union statistics, Glassdoor exports, personal research, etc.). See `tools/README_SALARY_TOOL.md` for the expected format and setup. If you don't have salary data, the salary step is simply skipped.

### Starting over

To wipe your profile data and start fresh:

```
/reset profile    # clears skill files, preserves framework rules
/reset documents  # deletes files from documents/ folder
/reset all        # both
```

`/reset` shows exactly what will be deleted and requires you to type `RESET` to confirm. Nothing is deleted until you do.

### Staying up to date

Upstream moves fast. Rather than pulling raw `master` and hoping, update your fork to a tagged [release](../../releases) - a vetted checkpoint described in [CHANGELOG.md](CHANGELOG.md). `python3 tools/check_upstream_updates.py` previews exactly which of your personalized files an update touches before you merge, and `python3 tools/upstream_triage.py` sorts the commits you're behind into "worth reviewing" vs "probably skip" (a weekly workflow can post this to a rolling issue). Full walkthrough in [SETUP.md, section 8](SETUP.md#8-pulling-upstream-updates-into-your-fork).

## Tips for better results

### Profile depth matters

The single biggest factor in output quality is how much detail you put into your profile. A thin profile produces generic applications; a detailed one enables genuinely tailored results.

- **Role descriptions:** Don't just list job titles. Describe what you actually did in each position: specific projects, tools used, responsibilities, and measurable achievements. The more material you provide, the more precisely the system can reframe your experience for different roles.
- **Skills in context:** Instead of listing "Python" or "project management," describe how and where you applied them. "Built ML pipelines for customer churn prediction in Python using scikit-learn" gives the system far more to work with than "Python, machine learning."
- **All onboarding paths work:** Whether you point `/setup` at your `documents/` folder, paste a single CV, or walk through the interview, the principle is the same: richer input produces sharper output.

### Career path discovery

The framework supports two distinct modes of job searching:

- **Explicit targeting:** You know which roles or sectors you want. The system helps refine and prioritize based on fit.
- **Latent opportunity discovery:** By analyzing your full history (not just job titles, but the actual work you did), the system can surface career paths you haven't considered. Transferable skills that map to unexpected industries, patterns in what you enjoyed or excelled at, or emerging roles that combine your domain expertise with new technology.

To get the most from this, invest time during `/setup` in describing not just your experience, but what energized you, what drained you, and what you'd want more of. This context directly shapes how the system evaluates fit and which roles it surfaces during `/scrape`.

## File structure

<details>
<summary>Show the repository layout</summary>

```
ai-job-search/
├── CLAUDE.md                          # Main candidate profile + workflow rules
├── .claude/
│   ├── commands/
│   │   ├── apply.md                   # /apply workflow (drafter-reviewer)
│   │   ├── setup.md                   # /setup onboarding (documents folder, CV import, or interview)
│   │   ├── expand.md                  # /expand competency enrichment from documents and online presence
│   │   ├── add-template.md            # /add-template register custom templates (LaTeX, Typst, ...)
│   │   ├── add-portal.md              # /add-portal generate a job-portal search skill for your market
│   │   ├── rank.md                    # /rank triage scraped jobs into a ranked shortlist
│   │   ├── outcome.md                 # /outcome record application results, archive materials
│   │   ├── gmail-sync.md              # /gmail-sync auto-detect application status from Gmail
│   │   ├── interview.md               # /interview stage-specific prep pack + mock interview
│   │   ├── html-report.md             # /html-report generate application tracker dashboard
│   │   ├── notion-sync.md             # /notion-sync one-way pipeline view in a Notion database
│   │   └── reset.md                   # /reset wipe profile data or documents folder
│   ├── skills/
│   │   ├── job-application-assistant/  # Core application skill
│   │   │   ├── SKILL.md               # Skill definition
│   │   │   ├── 01-candidate-profile.md # Your education, experience, skills
│   │   │   ├── 02-behavioral-profile.md# PI/DISC/personality assessment
│   │   │   ├── 03-writing-style.md    # Tone, structure, do's and don'ts
│   │   │   ├── 04-job-evaluation.md   # Scoring framework for job fit
│   │   │   ├── 05-cv-templates.md     # LaTeX CV structure + tailoring rules
│   │   │   ├── 06-cover-letter-templates.md # LaTeX cover letter templates
│   │   │   └── 07-interview-prep.md   # STAR examples + interview framework
│   │   ├── job-scraper/               # Job search orchestration
│   │   └── upskill/                   # /upskill skill gap analysis and learning plan
│   └── settings.json                  # Claude Code permissions (shared, scoped)
├── .agents/skills/                    # Job portal CLI tools
│   ├── jobbank-search/                # Akademikernes Jobbank (Denmark)
│   ├── jobdanmark-search/             # Jobdanmark.dk (Denmark)
│   ├── jobindex-search/               # Jobindex.dk (Denmark)
│   ├── jobnet-search/                 # Jobnet.dk (Denmark, government portal)
│   ├── linkedin-search/               # LinkedIn public job listings (country-agnostic)
│   └── freehire-search/               # freehire.me tech job aggregator (multi-market, REST API)
├── assets/                            # README artwork (Pip the mascot, animated SVG diagrams)
├── cv/
│   └── main_example.tex               # moderncv LaTeX template
├── cover_letters/
│   ├── cover.cls                      # Custom cover letter LaTeX class
│   ├── cover_example.tex              # Example cover letter (structural reference + CI smoke test)
│   └── OpenFonts/                     # Lato + Raleway fonts
├── templates/                         # Custom templates registered via /add-template
│   └── README.md                      # Folder layout instructions
├── documents/                         # Career source materials for /setup Path A and /expand
│   ├── README.md                      # Folder layout instructions
│   ├── cv/                            # Master CV (PDF or .tex)
│   ├── linkedin/                      # LinkedIn profile export (PDF)
│   ├── diplomas/                      # Degree certificates and transcripts
│   ├── references/                    # Reference letters
│   └── applications/                  # Past application records (<company>_<role>/)
├── .github/workflows/ci.yml           # CI: LaTeX smoke compiles, skill lint, CLI typechecks
├── salary_lookup.py                   # Salary benchmarking tool (BYO data)
├── tools/
│   ├── check_framework_version.py     # CI check: framework_version bumped when skill files change
│   ├── check_upstream_updates.py      # Preview which personalized files an upstream update touches
│   ├── convert_salary_excel.py        # Convert salary Excel to JSON
│   ├── fetch_page.py                  # GET-only browser-header retry for 403s (robots.txt enforced)
│   ├── install_portal_clis.py         # Install every discovered portal CLI (bun install)
│   ├── lint_skills.py                 # CI lint for skills, commands, settings.json
│   ├── posting_guard.py               # Integrity gate: strip hidden text, flag injection-shaped lines
│   ├── robots_check.py                # Gate the browser-header retry against robots.txt
│   ├── security_guards.py             # CI guards: permission allow/ask/deny, skill grants, gitignore, manifests
│   ├── upstream_triage.py             # Sort upstream commits into worth-reviewing vs probably-skip
│   ├── verify_layout.py               # Measure a compiled PDF's page layout (holes, orphans, footer collisions)
│   ├── verify_pdf.py                  # Verify a compiled PDF's page count and extractable text
│   └── README_SALARY_TOOL.md          # Salary tool setup instructions
├── job_scraper/                       # Scraper state (seen jobs, results)
├── gmail_sync/                        # /gmail-sync state (processed message IDs, last sync date)
├── upskill/                           # /upskill report output (markdown reports per run)
├── job_search_tracker.csv             # Application tracking spreadsheet
└── SETUP.md                           # Detailed setup guide
```

</details>

## Contributing

Thinking about a PR? Read [CONTRIBUTING.md](CONTRIBUTING.md) first - it explains what gets merged, what lives in forks, and why.

## Acknowledgements

- [Mikkel Krogholm](https://github.com/mikkelkrogsholm) ([skills repo](https://github.com/mikkelkrogsholm/skills)) for the job search CLI skills
- Built with [Claude Code](https://claude.com/claude-code) by [Anthropic](https://anthropic.com)

## License

MIT

<p align="center">
  <img src="assets/mascot/pip_flight_loop.gif" alt="Pip, the courier bird" width="120"><br>
  <sub>Pip delivers. Good luck out there.</sub>
</p>
