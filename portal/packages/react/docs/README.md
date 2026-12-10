# jobai-portal-react: componentes

Hay dos formas de usar la librería:

1. **El panel hecho:** [`<JobAIPortal>`](jobai-portal.md) trae encabezado y pestañas con todo listo.
2. **Tu propio panel:** combina las piezas sueltas dentro de un [`<JobAIProvider>`](provider.md), en el orden y el diseño que quieras.

El panel hecho está construido solo con las piezas públicas, así que todo lo que muestra lo puedes rearmar a tu gusto.

## Inicio rápido

```tsx
import { JobAIPortal } from "jobai-portal-react"

export default function Page() {
  return <JobAIPortal apiBase="/api/jobai" />
}
```

## Panel propio

```tsx
import { JobAIProvider, StatCards, FunnelChart, ApplicationsTable, Pipeline, RefreshButton } from "jobai-portal-react"

export default function MiPanel() {
  return (
    <JobAIProvider apiBase="/api/jobai" token={token}>
      <header style={{ display: "flex", justifyContent: "space-between" }}>
        <h1>Mi búsqueda</h1>
        <RefreshButton />
      </header>
      <StatCards />
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 16 }}>
        <ApplicationsTable columns={["company", "role", "status", "fit"]} />
        <FunnelChart />
      </div>
      <h2>Vacantes por revisar</h2>
      <Pipeline intro={false} limit={10} />
    </JobAIProvider>
  )
}
```

Dentro del proveedor, los componentes comparten una sola carga de postulaciones. Cuando uno escribe (un cambio de estado o una propuesta de correo aprobada), los demás se actualizan solos.

## Catálogo

| Componente | Qué muestra | Doc |
|---|---|---|
| `JobAIPortal` | Panel completo con pestañas | [jobai-portal.md](jobai-portal.md) |
| `JobAIProvider`, `useApplications`, `useJobAIClient`, `useNotifyChanged`, `JobAIStyles` | Conexión, datos compartidos y estilos | [provider.md](provider.md) |
| `Dashboard`, `StatCards`, `StatusChart`, `SectorChart`, `ChannelChart`, `FunnelChart` | Tablero y cada una de sus piezas | [dashboard.md](dashboard.md) |
| `Doughnut`, `HBars`, `ChartPanel` | Gráficos SVG sin datos de JobAI, para los tuyos | [charts.md](charts.md) |
| `ApplicationsTable` | Tabla de postulaciones con filtros | [applications-table.md](applications-table.md) |
| `ApplicationDrawer` | Detalle de una postulación: PDFs, anuncio, kit para postular, estado | [application-drawer.md](application-drawer.md) |
| `PrepareProgress` | Avance en vivo de la cola de Preparar, con sonido al terminar | [prepare-progress.md](prepare-progress.md) |
| `Pipeline` | Vacantes encontradas por `/scrape` sin postulación | [pipeline.md](pipeline.md) |
| `Mail` | Gmail: conectar, revisar, aprobar cambios de estado | [mail.md](mail.md) |
| `PreferencesForm` | Editor de `preferences.json` | [preferences-form.md](preferences-form.md) |
| `ProfileFiles` | Archivos del perfil: ver, subir, restaurar | [profile-files.md](profile-files.md) |
| `RefreshButton`, `SyncButton` | Botones para tu propio encabezado | [toolbar.md](toolbar.md) |
| `JobAIClient` | Cliente HTTP, para pedir datos sin componentes | [client.md](client.md) |

Temas y estilos: [theming.md](theming.md).

## Reglas comunes a todos los componentes

- **Conexión:** dentro de un `JobAIProvider`, o con la prop `client`. Sin ninguna de las dos lanzan un error claro.
- **`className`:** se añade a la raíz, que siempre lleva la clase `jobai`.
- **Estilos:** si usas un componente sin proveedor, trae su propia hoja de estilos.
- **Shadow DOM:** los estilos van en una etiqueta `<style>` y no en `document.head`, así que funcionan dentro de un Shadow DOM (el Web Component `<jobai-portal>` lo usa).
- **Escrituras:** necesitan el `token` cuando el servidor lo exige. Las lecturas no.
- **Idioma:** los textos están en español.
