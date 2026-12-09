# PreferencesForm

Editor de `preferences.json`, los criterios que usan `/rank` y la rutina diaria. Incluye:

- **Salario:** pisos y salario objetivo, con conversión USD/COP (tasa fija o en vivo)
- **Contrato:** reglas de contrato y el mínimo neto como contractor, con el bruto equivalente
- **Modalidad:** remoto, híbrido y días de oficina
- **Roles, sectores y empresas:** preferidos y excluidos
- **Trabajo secundario / freelance**
- **Enlaces para postular:** LinkedIn y portafolio (`apply.linkedin_url`, `apply.portfolio_url`). **Aplicar con Claude** los escribe cuando el formulario los pide; vacíos, Claude no inventa uno.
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
