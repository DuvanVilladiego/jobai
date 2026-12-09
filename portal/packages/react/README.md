# jobai-portal-react

Componentes React para el portal de JobAI.

- **Panel hecho:** `<JobAIPortal apiBase="/api/jobai" />`.
- **Panel propio:** combina las piezas (`StatCards`, `FunnelChart`, `ApplicationsTable`, `Pipeline`, `Mail`, `PreferencesForm`…) dentro de un `<JobAIProvider>`.

Cada componente tiene su propia documentación: **[docs/README.md](docs/README.md)**.

## Instalación

Se instala directamente desde este repositorio de GitHub, sin registro de npm:

```bash
npm install github:DuvanVilladiego/jobai#portal-react-v0.1.0
```

npm descarga el repo, compila el paquete (script `prepare` del `package.json` de la raíz) y solo instala `dist/`, `docs/` y este README. La etiqueta fija la versión; sin ella (`github:DuvanVilladiego/jobai`) instala lo último de `master`.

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

1. Sube `version` en el `package.json` de la raíz del repo (y el mismo número en `portal/packages/react/package.json`), por ejemplo `0.2.0`, y haz commit en `master`.
2. Crea la etiqueta y súbela: `git tag portal-react-v0.2.0 && git push origin portal-react-v0.2.0`.
3. En el proyecto que lo usa: `npm install github:DuvanVilladiego/jobai#portal-react-v0.2.0`.

Para compilar en local: `npm run build` en la raíz del repo, o `bun run build` en esta carpeta (genera `dist/`).
