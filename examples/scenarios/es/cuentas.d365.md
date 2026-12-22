---
app: Centro de ventas
---
# Cuentas

Escenarios de ejemplo para el formulario de cuenta. Cada título de segundo nivel es un escenario y cada elemento de lista es un paso.
Pruébalos sin ningún entorno: `npx d365-test demo --lang es`

## Antecedentes
- Crear una nueva cuenta

## Crear una cuenta @smoke
- Rellenar el formulario:
  - Nombre de cuenta: Contoso {{aleatorio}}
  - Teléfono principal: 555 0100
  - Tipo de relación: Cliente
  - Contacto principal: Jane Doe
- Abrir la pestaña Detalles
- Poner Límite de crédito a 50000
- Seleccionar "DHL" en Método de envío
- Guardar
- El registro está guardado
- Recordar el registro como cliente
- Nombre de cuenta es "Contoso {{aleatorio}}"
- Tipo de relación es "Cliente"
- Contacto principal es "Jane Doe"
- Límite de crédito es mayor que 1000

### Limpieza
- Eliminar {{cliente}} por API

## El límite de crédito se bloquea mientras la cuenta está en suspensión de crédito
- Abrir la pestaña Detalles
- Límite de crédito es editable
- Establecer Suspensión de crédito a Sí
- Límite de crédito está bloqueado
- Establecer Suspensión de crédito a No
- Límite de crédito es editable

## Los clientes preferidos necesitan un límite de crédito
- Límite de crédito es opcional
- Seleccionar "Cliente preferido" en Tipo de relación
- Límite de crédito es obligatorio

## No se puede guardar una cuenta sin nombre
- Poner Teléfono principal a "555 0199"
- Guardar falla con "Nombre de cuenta"
