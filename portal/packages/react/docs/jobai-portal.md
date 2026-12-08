# JobAIPortal

El panel hecho: encabezado con **Sincronizar BD** y **Actualizar**, y seis pestañas (Tablero, Postulaciones, Vacantes nuevas, Correo, Preferencias, Perfil). Por dentro usa solo los componentes públicos de la librería.

```tsx
import { JobAIPortal } from "@jobai/portal-react"

<JobAIPortal apiBase="/api/jobai" token={token} />
```

## Props

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `apiBase` | `string` | — | Ruta del handler. No hace falta dentro de un `JobAIProvider`. |
| `token` | `string` | — | `X-JobAI-Token` para las escrituras. |
| `client` | `JobAIClient` | — | Cliente propio; tiene prioridad sobre `apiBase` y `token`. |
| `title` | `string` | `"JobAI · Postulaciones"` | Título del encabezado. |
| `showHeader` | `boolean` | `true` | Ocúltalo si tu panel ya tiene encabezado. |
| `tabs` | `(JobAITab \| string)[]` | todas las integradas y luego las extra | Qué pestañas mostrar y en qué orden. |
| `labels` | `Partial<Record<JobAITab, string>>` | — | Renombra pestañas, por ejemplo `{ pipeline: "Jobs" }`. |
| `extraTabs` | `{ id, label, content }[]` | `[]` | Pestañas tuyas con cualquier contenido. |
| `styles` | `boolean` | `true` | Inyecta la hoja de estilos por defecto. |
| `className` | `string` | — | Se añade a la raíz (`jobai jobai-portal`). |

Ids de pestañas integradas (`JOBAI_TABS`): `dashboard`, `applications`, `pipeline`, `mail`, `preferences`, `profile`. Las etiquetas por defecto están en `DEFAULT_TAB_LABELS`.

## Ejemplos

Solo algunas pestañas, con otros nombres:

```tsx
<JobAIPortal apiBase="/api/jobai" tabs={["applications", "dashboard"]} labels={{ applications: "Mis postulaciones" }} showHeader={false} />
```

Una pestaña propia, hecha con piezas de la librería:

```tsx
import { JobAIPortal, FunnelChart, Pipeline } from "@jobai/portal-react"

<JobAIPortal
  apiBase="/api/jobai"
  extraTabs={[{ id: "hoy", label: "Hoy", content: <><FunnelChart /><Pipeline limit={5} intro={false} /></> }]}
  tabs={["hoy", "applications", "preferences"]}
/>
```

Dentro de un proveedor que ya tienes (comparte datos con el resto de tu página):

```tsx
<JobAIProvider apiBase="/api/jobai" token={token}>
  <MiBarraLateral />   {/* puede usar useApplications() */}
  <JobAIPortal showHeader={false} />
</JobAIProvider>
```

## Sin React: Web Component

El servidor local sirve el mismo panel como `<jobai-portal>` en `/jobai-portal.js`. Admite los atributos `api-base`, `token`, `title`, `show-header` y `tabs` (lista separada por comas). Ver la sección 5b del README de JobAI.
