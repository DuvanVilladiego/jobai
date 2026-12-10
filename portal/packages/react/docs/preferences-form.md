# PreferencesForm

Editor de `preferences.json`, los criterios que usan `/rank` y la rutina diaria. Incluye:

- **Salario:** pisos y salario objetivo, con conversión USD/COP (tasa fija o en vivo)
- **Contrato:** reglas de contrato y el mínimo neto como contractor, con el bruto equivalente
- **Modalidad:** remoto, híbrido y días de oficina
- **Roles, sectores y empresas:** preferidos y excluidos
- **Trabajo secundario / freelance**
- **Enlaces para postular:** LinkedIn y portafolio (`apply.linkedin_url`, `apply.portfolio_url`). **Aplicar con Claude** los escribe cuando el formulario los pide; vacíos, Claude no inventa uno. Ahí también va el **máximo de vacantes a preparar por vez** (`apply.max_prepare`, 1 a 200, por defecto 20): el tope de cada cola de **Preparar**; van primero las de mejor fit y las demás quedan como están. Y **Sesiones de Claude en paralelo** (`apply.workers`, 1 a 5, por defecto 5): entre cuántas sesiones se reparte cada cola. Y **Borrar CV y carta tras días sin noticias** (`apply.stale_days`, 0 a 365, por defecto 30): a las postulaciones `applied` o `no_response` sin ninguna fecha nueva (ni en la columna `date` ni en `notes`) en ese plazo se les borran el CV y la carta propios (`cv/main_*`, `cover_letters/cover_*`, con su PDF y archivos de compilación; nunca las plantillas ni un archivo que use otra fila). La fila queda con una nota fechada. Lo hace el servidor al arrancar y cada 6 horas; `POST /applications/cleanup` lo corre al momento.
- **Rutina diaria**

```tsx
<PreferencesForm />
```

| Prop | Tipo | Descripción |
|---|---|---|
| `client` | `JobAIClient` | Para usarlo sin proveedor. |
| `className` | `string` | Se añade a la raíz. |

**Guardar:**
- Escribe todo el archivo con `PUT /preferences`, que necesita `token`.
- Envía la fecha de la versión que cargó. Si el archivo cambió mientras tanto (por ejemplo, Claude Code lo editó), el servidor responde con un conflicto en lugar de sobrescribir.
- Los valores inválidos vuelven como una lista de problemas, y se muestran junto al formulario.

**Endpoints:** `GET /preferences`, `PUT /preferences`, `GET /fx` (tasa USD/COP en vivo).
