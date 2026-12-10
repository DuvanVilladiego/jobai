# JobAIClient

Cliente HTTP tipado de `@jobai/portal-core`. Los componentes lo usan por dentro, y tú puedes usarlo para leer o escribir sin interfaz.

```ts
import { JobAIClient } from "jobai-portal-react"

const client = new JobAIClient("/api/jobai", token)
const { applications, stats } = await client.applications()
```

Dentro de un proveedor, pídelo con `useJobAIClient()`. Después de escribir, llama a `useNotifyChanged()` para que los componentes se actualicen.

| Método | Endpoint | Escribe |
|---|---|---|
| `applications()` | `GET /applications` | |
| `application(id)` | `GET /applications/:id` | |
| `setStatus(app, status, note?)` | `POST /applications/:id/status` | sí |
| `applyKit(id)` | `GET /applications/:id/apply-kit` | |
| `fileUrl(path, download?)` | URL de `GET /files` | |
| `changes()` (sello que cambia cuando cambian los archivos) | `GET /changes` | |
| `prepareStatus()` | `GET /prepare/status` | |
| `removeDuplicates()` | `POST /applications/dedupe` | sí |
| `pipeline()` | `GET /pipeline` | |
| `trackPipeline(keys \| "all")` (pasa vacantes nuevas al seguimiento como `pending`) | `POST /pipeline/track` | sí |
| `batch(ids, task, launch)` (`task` `draft` o `apply`; varias filas en una sola sesión de Claude Code) | `POST /applications/batch` | sí |
| `preferences()` | `GET /preferences` | |
| `savePreferences(prefs, expectUpdatedAt)` | `PUT /preferences` | sí |
| `fx(refresh?)` | `GET /fx` | |
| `profile()` | `GET /profile` | |
| `profileFileUrl(path)` | URL de `GET /profile/file` | |
| `uploadProfileFile(path, text)` | `PUT /profile/file` | sí |
| `restoreProfileFile(path)` | `PUT /profile/file` | sí |
| `syncStatus()` / `sync()` | `GET` / `POST /sync` | `sync` sí |
| `gmailStatus()` | `GET /gmail/status` | |
| `gmailConnectUrl()` | URL de `GET /gmail/connect` | |
| `gmailScan()` (arranca en segundo plano) | `POST /gmail/scan` | sí |
| `gmailScanStatus()` | `GET /gmail/scan` | |
| `gmailDisconnect(account?)` | `POST /gmail/disconnect` | sí |
| `gmailProposals()` | `GET /gmail/proposals` | |
| `resolveProposal(id, approve)` | `POST /gmail/proposals/:id` | sí |

**Errores:** los métodos lanzan un `Error` con el mensaje del servidor. Las validaciones fallidas añaden `problems: string[]`.

**Estados válidos** (`STATUSES`): `pending`, `drafted`, `applied`, `interview`, `offer`, `hired`, `rejected`, `no_response`, `offer_declined`, `withdrawn`, `discarded`.
