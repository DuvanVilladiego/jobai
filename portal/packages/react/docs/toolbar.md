# RefreshButton y SyncButton

Los botones del encabezado del panel hecho, para usarlos en el tuyo.

```tsx
<header className="mi-barra">
  <SyncButton />
  <RefreshButton label="Recargar" />
</header>
```

## RefreshButton

Hace que todos los componentes conectados al `JobAIProvider` vuelvan a pedir sus datos.

| Prop | Tipo | Por defecto |
|---|---|---|
| `label` | `string` | `"Actualizar"` |
| `className` | `string` | — |

## SyncButton

Copia los archivos a la base de datos espejo (tablas `JOBAI_*`) y muestra cuántas filas actualizó. **No renderiza nada** si el servidor no tiene `JOBAI_DATABASE_URL`.

| Prop | Tipo | Por defecto |
|---|---|---|
| `label` | `string` | `"Sincronizar BD"` |
| `client` | `JobAIClient` | — |
| `className` | `string` | — |

**Endpoints:** `GET /sync` (¿hay base?) y `POST /sync` (necesita `token`).
