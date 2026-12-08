# @jobai/portal-react

Componentes React para el portal de JobAI. Hablan con `@jobai/portal-core`.

- **Panel hecho:** `<JobAIPortal apiBase="/api/jobai" />`.
- **Panel propio:** combina las piezas (`StatCards`, `FunnelChart`, `ApplicationsTable`, `Pipeline`, `Mail`, `PreferencesForm`…) dentro de un `<JobAIProvider>`.

Cada componente tiene su propia documentación: **[docs/README.md](docs/README.md)**.

Requiere React 18 o superior. No tiene otras dependencias en tiempo de ejecución: los gráficos son SVG y los estilos van incluidos (se pueden cambiar con variables CSS, ver [docs/theming.md](docs/theming.md)).
