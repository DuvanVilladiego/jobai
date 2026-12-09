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
- **Conectado:** botón **Revisar correo**, la lista de cuentas conectadas (cada una con **Quitar**) y la tabla de propuestas. Cada una es un cambio, un conflicto o "sin cambio".
- **Revisión en segundo plano:** **Revisar correo** arranca la revisión en el servidor. Puedes ir a otro módulo o recargar la página: al volver, la vista muestra el progreso (cuenta y correos leídos) y las propuestas que ya salieron, y al terminar el resumen. Las propuestas se guardan cada 25 correos, y aprobar o descartar mientras corre no se pierde. Si el servidor se apaga a mitad, la siguiente revisión sigue desde donde quedó.
- **Varias cuentas:** **Agregar otra cuenta** abre el consentimiento con el selector de cuentas de Google. **Revisar correo** recorre todas las cuentas; si una falla, las demás se revisan igual y el mensaje dice cuál falló. Con más de una cuenta, cada propuesta muestra de qué buzón vino.

**Endpoints:**
- `GET /gmail/status` → `{ connected, accounts, pending }`
- `GET /gmail/connect`
- `POST /gmail/scan` → 202 `{ scan }`: arranca la revisión en segundo plano (o devuelve la que ya corre)
- `GET /gmail/scan` → `{ scan }`: `running`, `progress` (cuenta, `done`/`total`, propuestas) y al terminar `result` (`{ proposals, scanned, unmatched, accounts, errors }`) o `error`
- `POST /gmail/disconnect` (cuerpo `{ account }` para quitar una cuenta; sin él, todas)
- `GET /gmail/proposals`
- `POST /gmail/proposals/:id` (aprobar o descartar)

Si el servidor no tiene `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, responde 503 y el componente muestra el error.
