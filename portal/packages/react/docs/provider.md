# JobAIProvider y hooks

Conecta los componentes con el servidor de JobAI (`@jobai/portal-core`). También guarda una copia compartida de las postulaciones e inyecta los estilos.

```tsx
import { JobAIProvider } from "jobai-portal-react"

<JobAIProvider apiBase="/api/jobai" token={token}>
  {/* cualquier componente de la librería, en cualquier parte del árbol */}
</JobAIProvider>
```

## Props

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `apiBase` | `string` | — | Ruta donde está montado el handler, por ejemplo `/api/jobai` o `http://127.0.0.1:4317/api/jobai`. Obligatoria si no pasas `client`. |
| `token` | `string` | — | Se envía como `X-JobAI-Token` en las escrituras. |
| `client` | `JobAIClient` | — | Un cliente propio. Tiene prioridad sobre `apiBase` y `token`. |
| `styles` | `boolean` | `true` | Inyecta la hoja de estilos por defecto. Con `false`, das estilo tú a las clases `jobai-*` (ver [theming.md](theming.md)). |
| `live` | `number` | `4000` | Actualización en vivo: cada tantos ms pregunta a `GET /changes` si cambiaron en disco el tracker, las vacantes de `/scrape` o las propuestas de Gmail, y recarga si cambiaron (solo con la página visible). `0` la apaga. |
| `children` | `ReactNode` | — | Tu panel. |

## Hooks

### `useApplications(client?, { enabled? })`

Devuelve `{ applications, stats, error, loading, reload }`.

- **Dentro del proveedor:** la lista se carga una sola vez para todos los componentes y se vuelve a pedir después de cada escritura. `reload()` refresca a todos.
- **Con `client` y sin proveedor:** carga solo para el componente que lo llama.
- **`enabled: false`:** no pide nada. Úsalo cuando ya tienes los datos.

```tsx
function Resumen() {
  const { stats, loading } = useApplications()
  if (loading || !stats) return null
  return <p>{stats.sent} enviadas, {stats.byBucket.Interview} en entrevista</p>
}
```

### `useJobAIClient(client?)`

Devuelve el cliente: el que pases o, si no, el del proveedor. Sirve para llamar endpoints que no tienen componente (ver [client.md](client.md)).

### `useNotifyChanged()`

Devuelve una función que avisa "algo cambió": todos los componentes conectados vuelven a pedir sus datos. Llámala después de escribir con el cliente por tu cuenta. Fuera de un proveedor no hace nada.

```tsx
const client = useJobAIClient()
const changed = useNotifyChanged()
await client.setStatus(app, "interview")
changed()
```

### `JobAIStyles`

Renderiza la hoja de estilos como `<style>`. El proveedor ya la incluye; úsala sola solo si pusiste `styles={false}` y quieres los estilos en otra parte.
