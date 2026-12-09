# Pipeline

Las vacantes que `/scrape` encontró y que aún no están en el seguimiento (`job_search_tracker.csv`), con su puntaje de `/rank`, las alertas de ubicación o idioma, la principal brecha y un enlace al anuncio.

Marca algunas y usa **Pasar a seguimiento**, o **Pasar todas**: cada una entra al tracker como fila `pending` (puntaje en `fit_rating`, enlace en `source`, alertas en `notes`) y sale de esta lista. Después, en Postulaciones, las preparas, aplicas o descartas en bloque (ver [applications-table.md](applications-table.md)).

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

**Endpoints:** `GET /pipeline` (excluye las empresas de `preferences.json` → `companies.excluded` y las vacantes que ya están en el tracker, por enlace o por empresa y rol) y `POST /pipeline/track` con `{ keys: [...] }` o `{ all: true }`.
