# Tablero: Dashboard y sus piezas

`Dashboard` reúne `StatCards` arriba y cuatro gráficos en una cuadrícula de dos columnas. Cada pieza también se puede usar sola.

```tsx
import { Dashboard, StatCards, StatusChart, SectorChart, ChannelChart, FunnelChart } from "@jobai/portal-react"

<Dashboard />                                   // completo
<StatCards />                                   // solo los contadores
<FunnelChart title="Mi embudo" />               // un gráfico suelto
```

Todas comparten estas props (`StatsProps`):

| Prop | Tipo | Descripción |
|---|---|---|
| `stats` | `Stats` | Datos ya cargados. Si la pasas, el componente no pide nada. |
| `client` | `JobAIClient` | Para usarlo sin proveedor. |
| `className` | `string` | Se añade a la raíz. |

Los gráficos aceptan además `title` (`ReactNode`) para cambiar el encabezado de la caja.

| Componente | Muestra |
|---|---|
| `StatCards` | Enviadas, Borradores, Activas, Entrevista, Oferta, Contratado y Cerradas |
| `StatusChart` | Anillo con todas las postulaciones por estado, borradores incluidos |
| `SectorChart` | Barras de enviadas por sector, de mayor a menor |
| `ChannelChart` | Barras de enviadas por canal: portal, online, referral y other |
| `FunnelChart` | Embudo Aplicada → Entrevista → Oferta → Contratado, con el % que pasó el filtro de CV y la tasa de rechazo |

Las cifras vienen de `GET /applications` (`stats`). Los borradores no cuentan como enviadas: solo aparecen en `StatCards` y en `StatusChart`.

Con datos propios, por ejemplo para filtrar por año:

```tsx
const { stats } = useApplications()
return stats && <StatCards stats={stats} />
```
