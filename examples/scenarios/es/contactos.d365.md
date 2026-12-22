# Contactos de una cuenta

Muestra datos de prueba creados por la Web API, listas, subcuadrículas y botones.

## Las cuentas existentes aparecen en la lista
- Mostrar todas las cuentas
- La lista muestra al menos 3 registros
- Abrir la cuenta "Contoso"
- La subcuadrícula Contactos tiene al menos 1 registro
- Pulsar el botón "Comprobar crédito"
- Descripción es "Crédito comprobado"

## Un contacto creado desde la subcuadrícula pertenece a la cuenta @smoke
- Crear una cuenta por API como cliente

  | Columna | Valor |
  | --- | --- |
  | name | Fabrikam {{aleatorio}} |

- Abrir el registro {{cliente}}
- La subcuadrícula Contactos está vacía
- Añadir un nuevo registro en la subcuadrícula Contactos
- Establecer Apellidos a "Lovelace {{aleatorio}}"
- Nombre de la compañía es {{cliente}}
- Guardar
- Recordar el registro como persona
- Abrir el registro {{cliente}}
- La subcuadrícula Contactos tiene 1 registro

### Limpieza
- Eliminar {{persona}} por API
- Eliminar {{cliente}} por API
