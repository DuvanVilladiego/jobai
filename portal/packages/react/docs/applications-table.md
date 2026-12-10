# ApplicationsTable

La tabla de postulaciones del tracker, ordenada por fit (de mayor a menor), con filtros por estado, sector y origen (**Desde Vacantes nuevas**, o solo las movidas hoy) y una búsqueda por texto. Va ordenada por fit, de mayor a menor; a igual fit, la más reciente primero. Al hacer clic en una fila (o Enter con el foco en ella) se abre el [`ApplicationDrawer`](application-drawer.md), salvo que pases `onOpen`.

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

- **Preparar postulaciones**: de las filas marcadas toma solo las `pending` o `drafted` a las que les falta algún documento (las demás se omiten, así marcar todo no gasta tokens) y las reparte entre varias sesiones de Claude Code en paralelo (`claude -p`, Sonnet; *Sesiones de Claude en paralelo* en Preferencias, máximo 5, en ventanas minimizadas). Cada sesión genera solo los documentos que faltan y deja la fila en `drafted`; las vacantes que no cumplen (cerradas, deal-breaker, fit malo) se borran del seguimiento y quedan como descartadas en Vacantes nuevas. El avance se ve en vivo con [`PrepareProgress`](prepare-progress.md).
- **Aplicar con Claude**: toma las filas `drafted` y abre una sola sesión de Claude Code con el navegador (Haiku) que llena cada formulario en su propia pestaña, sin enviar ninguno, y al final lista cuáles quedaron listos.
- **Quitar duplicadas** (junto a los filtros): borra las filas `pending` repetidas de una vacante que ya está en el seguimiento (mismo ID de anuncio, o misma empresa y rol sin contar tildes ni signos).
- **Descartar**: pasa las filas `pending` a `discarded`, una por una, tras confirmar.

**Aplicar con Claude** admite hasta `BATCH_MAX` (15) filas por bloque; las demás se ignoran y se avisa. Preparar toma como máximo `apply.max_prepare` de Preferencias (por defecto 20), las de mejor fit primero. Si el servidor no puede abrir Claude Code, la instrucción se copia al portapapeles.

**Endpoint:** `GET /applications`; las acciones usan `POST /applications/batch` y `POST /applications/:id/status`. Cuando el panel lateral cambia un estado, la tabla se actualiza sola.
