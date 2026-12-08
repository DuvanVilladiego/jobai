# ProfileFiles

Los archivos de perfil del candidato que leen las skills de JobAI: el perfil, el estilo de escritura, las consultas de búsqueda, la lista de empresas a vigilar, etc. Cada uno muestra:

- **Estado:** *Tu versión*, *Por defecto* o *Falta*.
- **Acciones:** ver, subir una versión nueva y restaurar la de por defecto.

```tsx
<ProfileFiles />
```

| Prop | Tipo | Descripción |
|---|---|---|
| `client` | `JobAIClient` | Para usarlo sin proveedor. |
| `className` | `string` | Se añade a la raíz. |

Solo se aceptan las rutas de la lista fija del servidor. Los `.json` se validan antes de guardarse.

**Endpoints:** `GET /profile`, `GET /profile/file?path=…`, `PUT /profile/file` (subir o restaurar; necesita `token`).
