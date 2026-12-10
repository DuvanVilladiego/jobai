# PrepareProgress

Barra con el avance de la cola de **Preparar** (CV y carta que redactan varias sesiones de Claude Code en paralelo): cuántas vacantes van listas, el porcentaje y cuántas sesiones corren. Al terminar suena un aviso corto y, si diste permiso, aparece una notificación del sistema. `JobAIPortal` la muestra arriba de cada pestaña; no aparece si no hay cola desde que arrancó el servidor.

```tsx
<PrepareProgress />
<PrepareProgress sound={false} interval={5000} />
```

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `sound` | `boolean` | `true` | Sonido al terminar. |
| `interval` | `number` | `3000` | Cada cuánto consulta mientras corre (ms). |
| `client` | `JobAIClient` | — | Para usarlo sin proveedor. |
| `className` | `string` | — | Se añade a la raíz. |

`askNotificationPermission()` pide permiso para la notificación; llámalo desde un clic (los botones de Preparar ya lo hacen).

Una vacante cuenta como lista cuando tiene todos los documentos que le faltaban, cuando ya no está en `pending` ni `drafted`, o cuando se borró porque no cumplía. La cola termina cuando todas están listas o cuando cada sesión dejó su archivo de fin.

**Endpoint:** `GET /prepare/status` → `{ prepare: { total, done, percent, finished, workers, startedAt, finishedAt } | null }`.
