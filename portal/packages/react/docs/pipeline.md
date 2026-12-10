# Pipeline

Las vacantes que `/scrape` encontró y que aún no están en el seguimiento (`job_search_tracker.csv`), con su puntaje de `/rank`, las alertas de ubicación o idioma, la principal brecha y un enlace al anuncio.

Marca algunas y usa **Pasar a seguimiento**, o **Pasar todas**: cada una entra al tracker como fila `pending` (puntaje en `fit_rating`, enlace en `source`, alertas en `notes`) y sale de esta lista. Con la casilla **Preparar CV y carta al pasarlas** (marcada por defecto), además se abre una ventana que corre `/apply` en todas las movidas, en cola (una sesión nueva de Claude Code por vacante, Sonnet); cada una pasa a `drafted` al quedar lista. El tope es `apply.max_prepare` de Preferencias (por defecto 20), las de mejor puntaje primero. Tras moverlas, el aviso trae la lista de las que se movieron. Después, en Postulaciones, las preparas, aplicas o descartas en bloque (ver [applications-table.md](applications-table.md)).

```tsx
<Pipeline />
<Pipeline intro={false} limit={5} actions={false} />
```

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `intro` | `boolean` | `true` | La frase explicativa encima de la tabla. |
| `limit` | `number` | todas | Máximo de filas, en el orden que entrega el servidor (de mayor a menor puntaje). |
| `actions` | `boolean` | `true` | Casillas y botones para pasar vacantes al seguimiento. |
| `client` | `JobAIClient` | — | Para usarlo sin proveedor. |
| `className` | `string` | — | Se añade a la raíz. |

**Endpoints:** `GET /pipeline` (excluye las empresas de `preferences.json` → `companies.excluded` y las vacantes que ya están en el tracker, por enlace o por empresa y rol) y `POST /pipeline/track` con `{ keys: [...] }` o `{ all: true }`, y `prepare: true` para prepararlas; responde `added`, `skipped`, `rows` (id, empresa y rol de cada una) y `prepared`.
