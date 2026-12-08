# Mail

Integración con Gmail en **solo lectura**. Revisa los correos nuevos y propone cambios de estado (por ejemplo, `applied → interview`) citando la frase del correo que lo justifica. Nada se escribe en el tracker hasta que pulsas **Aprobar**.

```tsx
<Mail />
```

| Prop | Tipo | Descripción |
|---|---|---|
| `onChanged` | `() => void` | Se llama cuando una propuesta aprobada cambió el tracker. Dentro de un proveedor no hace falta. |
| `client` | `JobAIClient` | Para usarlo sin proveedor. |
| `className` | `string` | Se añade a la raíz. |

Estados que muestra:
- **Sin conectar:** botón **Conectar Gmail**, que abre el consentimiento de Google en otra pestaña.
- **Conectado:** botón **Revisar correo** y la tabla de propuestas. Cada una es un cambio, un conflicto o "sin cambio".

**Endpoints:**
- `GET /gmail/status`
- `GET /gmail/connect`
- `POST /gmail/scan`
- `GET /gmail/proposals`
- `POST /gmail/proposals/:id` (aprobar o descartar)

Si el servidor no tiene `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, responde 503 y el componente muestra el error.
