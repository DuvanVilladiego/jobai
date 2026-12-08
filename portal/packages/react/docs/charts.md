# Gráficos genéricos: Doughnut, HBars, ChartPanel

Son SVG dibujados a mano, sin librerías. No dependen de JobAI, así que sirven también para gráficos propios con el mismo estilo.

## Doughnut

```tsx
<Doughnut data={[["Active", 4], ["Interview", 2], ["Hired", 1]]} />
<Doughnut data={[["Sí", 3], ["No", 5]]} colors={{ Sí: "#22c55e", No: "#ef4444" }} />
```

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `data` | `[string, number][]` | — | Pares etiqueta y valor. Los ceros se omiten. |
| `colors` | `Record<string, string>` | `STATUS_COLORS` | Color por etiqueta. |

## HBars

```tsx
<HBars data={[["Banca", 5], ["Pagos", 3]]} color={() => "#3b82f6"} label="Por sector" />
```

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `data` | `[string, number][]` | — | Barras en el orden dado. |
| `color` | `(etiqueta) => string` | — | Color de cada barra. |
| `label` | `string` | — | Texto accesible (`aria-label`). |
| `labelWidth` | `number` | `170` | Ancho reservado para las etiquetas, en unidades del viewBox. |

## ChartPanel

La caja blanca con título que envuelve cada gráfico del tablero.

```tsx
<ChartPanel title="Postulaciones por mes"><HBars … /></ChartPanel>
```

Fuera de otro componente de la librería, envuélvelos en un `JobAIProvider` o en un elemento con la clase `jobai` para que tomen los estilos.
