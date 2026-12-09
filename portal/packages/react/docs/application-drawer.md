# ApplicationDrawer

Panel lateral con el detalle de una postulación. Tiene cinco pestañas (las de CV, Carta y Vacante se desactivan si falta el archivo):

- **Resumen:** datos y notas.
- **CV** y **Carta:** el PDF compilado, para ver o descargar.
- **Vacante:** el texto archivado de la oferta.
- **Aplicar:** kit de postulación asistida. La instrucción usa el correo del CV (`\email{...}` del `.tex`), no la cuenta abierta en el navegador. **Aplicar con Claude** abre Claude Code con Claude in Chrome (`claude --chrome --model haiku`; otro modelo con `JOBAI_APPLY_MODEL`) en una ventana nueva con la instrucción ya cargada; también puedes copiarla. El envío siempre lo haces tú.

Si la postulación está **pendiente** (`pending`), Resumen muestra **Preparar postulación** (abre Claude Code con `/apply` sobre esa vacante, en Sonnet; otro modelo con `JOBAI_DRAFT_MODEL`), **Copiar instrucción** y **Descartar** (pasa a `discarded`). La pestaña Aplicar se desactiva hasta que haya CV y carta.

También permite **cambiar el estado** con una nota opcional. Se cierra con Escape o con un clic fuera.

`ApplicationsTable` lo abre por su cuenta. Úsalo directo cuando la lista la construyes tú:

```tsx
const { applications } = useApplications()
const [open, setOpen] = useState<Application | null>(null)

<MiLista items={applications} onSelect={setOpen} />
{open && <ApplicationDrawer app={open} onClose={() => setOpen(null)} />}
```

## Props

| Prop | Tipo | Descripción |
|---|---|---|
| `app` | `Application` | La postulación a mostrar. Obligatoria. |
| `onClose` | `() => void` | Obligatoria. |
| `onChanged` | `() => void` | Se llama tras cambiar el estado. Dentro de un proveedor no hace falta: los demás componentes se actualizan solos. |
| `client` | `JobAIClient` | Para usarlo sin proveedor. |
| `className` | `string` | Se añade a la raíz (`jobai jobai-drawer`). |

**Endpoints:**
- `GET /applications/:id` (anuncio)
- `GET /applications/:id/apply-kit` (incluye `canLaunch`)
- `POST /applications/:id/apply-launch` (solo si el servidor tiene `launchClaude`; si no, 501)
- `GET /files?path=…` (PDFs)
- `POST /applications/:id/status` (escritura: necesita `token`). Envía también el estado esperado, así que si el tracker cambió mientras tanto responde con un conflicto y no sobrescribe nada.
