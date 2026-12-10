# ApplicationsTable

La tabla de postulaciones del tracker, con filtros por estado, sector y origen (**Desde Vacantes nuevas**, o solo las movidas hoy) y una búsqueda por texto. Va ordenada de la más reciente a la más antigua. Al hacer clic en una fila (o Enter con el foco en ella) se abre el [`ApplicationDrawer`](application-drawer.md), salvo que pases `onOpen`.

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
| `bulk` | `boolean` | `true` si la tabla carga sus filas | Casillas de selección y acciones en bloque. Necesita proveedor o `client`. |
| `client` | `JobAIClient` | — | Para usarla sin proveedor. |
| `className` | `string` | — | Se añade a la raíz. |

Columnas (`APPLICATION_COLUMNS`): `date`, `company`, `role`, `sector`, `status`, `fit`, `docs` (PDFs compilados de 2), `notes` (recortadas a 80 caracteres; el texto completo va en el tooltip).

## Acciones en bloque

Marca varias filas (la casilla del encabezado marca las visibles con los filtros actuales) y aparece una barra:

- **Preparar postulaciones**: toma todas las filas `pending` marcadas y abre una ventana que las prepara en cola: una sesión nueva y desatendida de Claude Code (`claude -p`, Sonnet) por vacante, una tras otra, hasta terminar. Cada fila pasa a `drafted` al quedar lista; las que no sirven (cerradas, deal-breaker) quedan en `pending` con el motivo en la ventana.
- **Aplicar con Claude**: toma las filas `drafted` y abre una sola sesión de Claude Code con el navegador (Haiku) que llena cada formulario en su propia pestaña, sin enviar ninguno, y al final lista cuáles quedaron listos.
- **Descartar**: pasa las filas `pending` a `discarded`, una por una, tras confirmar.

**Aplicar con Claude** admite hasta `BATCH_MAX` (15) filas por bloque; las demás se ignoran y se avisa. Preparar toma como máximo `apply.max_prepare` de Preferencias (por defecto 20), las de mejor fit primero. Si el servidor no puede abrir Claude Code, la instrucción se copia al portapapeles.

**Endpoint:** `GET /applications`; las acciones usan `POST /applications/batch` y `POST /applications/:id/status`. Cuando el panel lateral cambia un estado, la tabla se actualiza sola.
