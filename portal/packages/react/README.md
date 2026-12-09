# jobai-portal-react

Componentes React para el portal de JobAI.

- **Panel hecho:** `<JobAIPortal apiBase="/api/jobai" />`.
- **Panel propio:** combina las piezas (`StatCards`, `FunnelChart`, `ApplicationsTable`, `Pipeline`, `Mail`, `PreferencesForm`…) dentro de un `<JobAIProvider>`.

Cada componente tiene su propia documentación: **[docs/README.md](docs/README.md)**.

## Instalación

Se instala directamente desde este repositorio de GitHub, sin registro de npm:

```bash
npm install github:DuvanVilladiego/jobai#v1.0.0
```

npm descarga el repo, compila el paquete (script `prepare` del `package.json` de la raíz) y solo instala `dist/`, `docs/` y este README. La etiqueta es la de la release de GitHub y fija la versión; `#semver:^1.0.0` toma la última 1.x publicada y sin etiqueta (`github:DuvanVilladiego/jobai`) instala lo último de `master`.

```tsx
import { JobAIProvider, StatCards, ApplicationsTable } from "jobai-portal-react"

export function Postulaciones({ token }: { token: string }) {
  return (
    <JobAIProvider apiBase="http://127.0.0.1:4317/api/jobai" token={token}>
      <StatCards />
      <ApplicationsTable />
    </JobAIProvider>
  )
}
```

Requiere React 18 o superior. No tiene otras dependencias en tiempo de ejecución: los gráficos son SVG y los estilos van incluidos (se pueden cambiar con variables CSS, ver [docs/theming.md](docs/theming.md)).

Todos los componentes son de cliente (`"use client"`), así que funcionan tal cual en el App Router de Next.js.

## Publicar una versión

Las versiones del paquete son las releases de JobAI (etiquetas `vX.Y.Z`):

1. Sube `version` en el `package.json` de la raíz del repo y en `portal/packages/react/package.json` (por ejemplo `1.1.0`) y haz commit en `master`.
2. Crea la release en GitHub con la etiqueta `v1.1.0` sobre ese commit (o `git tag v1.1.0 && git push origin v1.1.0`).
3. En el proyecto que lo usa: `npm install github:DuvanVilladiego/jobai#v1.1.0`.

Para compilar en local: `npm run build` en la raíz del repo, o `bun run build` en esta carpeta (genera `dist/`).
