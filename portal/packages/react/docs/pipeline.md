# Pipeline

Las vacantes que `/scrape` encontró y que aún no tienen postulación, con su puntaje de `/rank`, la principal brecha y un enlace al anuncio. Es solo lectura: para preparar CV y carta, pídeselo a Claude Code con el enlace.

```tsx
<Pipeline />
<Pipeline intro={false} limit={5} />
```

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `intro` | `boolean` | `true` | La frase explicativa encima de la tabla. |
| `limit` | `number` | todas | Máximo de filas, en el orden que entrega el servidor (de mayor a menor puntaje). |
| `client` | `JobAIClient` | — | Para usarlo sin proveedor. |
| `className` | `string` | — | Se añade a la raíz. |

**Endpoint:** `GET /pipeline`. Excluye las empresas de `preferences.json` → `companies.excluded`.
