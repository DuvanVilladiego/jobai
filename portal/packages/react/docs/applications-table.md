# ApplicationsTable

La tabla de postulaciones del tracker, con filtros por estado y sector y una búsqueda por texto. Va ordenada de la más reciente a la más antigua. Al hacer clic en una fila (o Enter con el foco en ella) se abre el [`ApplicationDrawer`](application-drawer.md), salvo que pases `onOpen`.

```tsx
<ApplicationsTable />
<ApplicationsTable columns={["company", "role", "status"]} filters={false} />
<ApplicationsTable onOpen={(app) => router.push(`/postulaciones/${app.id}`)} />
```

## Props

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `apps` | `Application[]` | se cargan | Filas propias, por ejemplo ya filtradas por ti. |
| `onOpen` | `(app) => void` | abre el panel lateral | Qué hacer al abrir una fila. |
| `columns` | `ApplicationColumn[]` | todas | Columnas y su orden. |
| `filters` | `boolean` | `true` | Muestra los filtros. |
| `client` | `JobAIClient` | — | Para usarla sin proveedor. |
| `className` | `string` | — | Se añade a la raíz. |

Columnas (`APPLICATION_COLUMNS`): `date`, `company`, `role`, `sector`, `status`, `fit`, `docs` (PDFs compilados de 2), `notes` (recortadas a 80 caracteres; el texto completo va en el tooltip).

**Endpoint:** `GET /applications`. Cuando el panel lateral cambia un estado, la tabla se actualiza sola.
