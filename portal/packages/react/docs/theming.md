# Temas y estilos

Todos los selectores viven bajo la clase `.jobai`, así que no se mezclan con los estilos de tu panel. El aspecto se cambia con variables CSS que se heredan, y puedes definirlas en cualquier ancestro:

```css
.mi-panel {
  --jobai-accent: #7c3aed;   /* botones principales */
  --jobai-radius: 4px;
  --jobai-font: "Inter", sans-serif;
}

/* Tema oscuro */
.oscuro {
  --jobai-ink: #e2e8f0;
  --jobai-muted: #94a3b8;
  --jobai-line: #334155;
  --jobai-soft: #1e293b;
  --jobai-bg: #0f172a;
  --jobai-surface: #111827;
  --jobai-hover: #1e293b;
}
```

| Variable | Por defecto | Uso |
|---|---|---|
| `--jobai-ink` | `#0f172a` | Texto |
| `--jobai-muted` | `#64748b` | Texto secundario |
| `--jobai-line` | `#e2e8f0` | Bordes |
| `--jobai-soft` | `#f8fafc` | Encabezados de tabla, hover de botones |
| `--jobai-bg` | `#f1f5f9` | Fondo del panel completo y del panel lateral |
| `--jobai-surface` | `#fff` | Tarjetas, tablas, campos |
| `--jobai-hover` | `#eff6ff` | Fila de tabla bajo el cursor |
| `--jobai-accent` | `#2563eb` | Botón principal |
| `--jobai-radius` | `10px` | Esquinas de tarjetas y tablas |
| `--jobai-font` | `system-ui, …` | Tipografía |
| `--jobai-font-size` | `14px` | Tamaño base |

Los colores de estado (`STATUS_COLORS`) se exportan como constante para que los uses en tus propios gráficos. `Doughnut` acepta `colors` si quieres otra paleta.

## Sin estilos por defecto

`<JobAIProvider styles={false}>` no inyecta nada. Los componentes siguen emitiendo las mismas clases y tú les das estilo:

| Clase | Elemento |
|---|---|
| `jobai` | Raíz de cada componente |
| `jobai-portal`, `jobai-top`, `jobai-tabs`, `jobai-tab`, `jobai-body` | Panel hecho |
| `jobai-cards`, `jobai-card`, `jobai-num`, `jobai-lbl` | Tarjetas de conteo |
| `jobai-grid`, `jobai-panel` | Cuadrícula y caja de cada gráfico |
| `jobai-tablewrap`, `jobai-click` | Contenedor de tabla, fila que se abre |
| `jobai-filters`, `jobai-row` | Filtros, fila flexible |
| `jobai-btn`, `jobai-btn primary`, `jobai-btn danger` | Botones |
| `jobai-pill` | Etiqueta de estado |
| `jobai-drawer`, `jobai-drawer-in` | Panel lateral |
| `jobai-pre`, `jobai-doc` | Texto del anuncio, visor de PDF |
| `jobai-err`, `jobai-ok`, `jobai-muted` | Mensajes y texto secundario |

La hoja completa se exporta como `JOBAI_CSS`, por si quieres partir de ella.
