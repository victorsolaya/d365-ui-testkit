# Step catalog

<!-- Generated with "npm run docs:steps". Do not edit by hand. -->

All sentences which are understood out of the box, in English and Spanish. Case and accents do not matter, articles (the, a, el, la, un, una) are optional and so are
the Gherkin keywords (Given, When, Then, And, Dado, Cuando, Entonces, Y) and the subject (I, the user, el usuario) in front of a sentence.
Most sentences accept several wordings, the examples show the most common ones. Run `npx d365-test steps` for seeing this list in the terminal.

## Navigation / Navegación

### navigation.openApp

Opens a model-driven app by its name, unique name or id.

*Abre una aplicación basada en modelo por su nombre, nombre único o id.*

| English | Español |
| --- | --- |
| `Open the app "Sales Hub"` | `Abrir la aplicación "Centro de ventas"` |

### navigation.quickCreate

Opens the quick create form of a table.

*Abre el formulario de creación rápida de una tabla.*

| English | Español |
| --- | --- |
| `Open the quick create for contact` | `Abrir la creación rápida de contacto` |

### navigation.openRememberedRecord

Opens a record which was remembered or created before.

*Abre un registro que se recordó o creó anteriormente.*

| English | Español |
| --- | --- |
| `Open the record {{customer}}` | `Abrir el registro {{cliente}}` |

### grid.openRecord

Opens a record of the list which is currently shown. Counting starts at 1.

*Abre un registro de la lista que se muestra actualmente. Se empieza a contar en 1.*

| English | Español |
| --- | --- |
| `Open record 1 of the list` | `Abrir el registro 1 de la lista` |
| `Open the first record` | `Abrir el primer registro` |

### grid.selectRecord

Selects a record of the list which is currently shown. Counting starts at 1.

*Selecciona un registro de la lista que se muestra actualmente. Se empieza a contar en 1.*

| English | Español |
| --- | --- |
| `Select record 2 of the list` | `Seleccionar el registro 2 de la lista` |

### navigation.openList

Opens the list of records of a table.

*Abre la lista de registros de una tabla.*

| English | Español |
| --- | --- |
| `Open the list of accounts` | `Abrir la lista de cuentas` |
| `Show all accounts` | `Mostrar todas las cuentas` |

### navigation.openTab

Opens a tab of the form, by label or name.

*Abre una pestaña del formulario, por etiqueta o nombre.*

| English | Español |
| --- | --- |
| `Open the tab Details` | `Abrir la pestaña Detalles` |
| `Go to the Details tab` | `Ir a la pestaña Detalles` |

### navigation.switchForm

Switches to another form of the table, by its label or id.

*Cambia a otro formulario de la tabla, por su etiqueta o id.*

| English | Español |
| --- | --- |
| `Switch to the form "Account for Interactive experience"` | `Cambiar al formulario "Cuenta para experiencia interactiva"` |

### navigation.newRecord

Opens the form for creating a new record. Tables can be named by logical name or display name.

*Abre el formulario para crear un registro nuevo. Las tablas se pueden indicar por nombre lógico o nombre para mostrar.*

| English | Español |
| --- | --- |
| `Create a new account` | `Crear una nueva cuenta` |
| `Open a new contact form` | `Abrir un nuevo contacto` |

### navigation.openRecord

Opens an existing record by its name (has to be unique), its id or a remembered record.

*Abre un registro existente por su nombre (tiene que ser único), su id o un registro recordado.*

| English | Español |
| --- | --- |
| `Open the account "Contoso"` | `Abrir la cuenta "Contoso"` |
| `Open the contact named "Jane Doe"` | `Abrir el contacto llamado "Jane Doe"` |

## Fields / Campos

### fields.fill

Sets several fields at once. Needs a table (or a nested list) below it with one row per field: field and value.

*Establece varios campos a la vez. Necesita debajo una tabla (o una lista anidada) con una fila por campo: campo y valor.*

| English | Español |
| --- | --- |
| `Fill in the form` | `Rellenar el formulario` |

Needs a table or a nested list below it. / Necesita una tabla o una lista anidada debajo.

### fields.clear

Clears the value of a field.

*Vacía el valor de un campo.*

| English | Español |
| --- | --- |
| `Clear Main Phone` | `Vaciar Teléfono principal` |

### fields.set

Sets a field, found by its label or logical name. Works like a user: hidden or locked fields make it fail. Options are set by their label, lookups by the name of the record, dates as 2026-12-31, 31/12/2026, today, tomorrow or today + 7 days. Use empty for clearing.

*Establece un campo, buscado por su etiqueta o nombre lógico. Funciona como un usuario: falla con campos ocultos o bloqueados. Las opciones se indican por su etiqueta, los lookups por el nombre del registro y las fechas como 2026-12-31, 31/12/2026, hoy, mañana u hoy + 7 días. Usa vacío para borrar.*

| English | Español |
| --- | --- |
| `Set Account Name to "Contoso"` | `Establecer Nombre de cuenta a "Contoso"` |
| `Enter "Contoso" in Account Name` | `Escribir "Contoso" en Nombre de cuenta` |
| `Select "Customer" in Relationship Type` | `Seleccionar "Cliente" en Tipo de relación` |
| `Set Credit Limit to 50000` | `Poner Límite de crédito a 50000` |
| `Set Primary Contact to "Jane Doe"` | `Establecer Contacto principal a "Jane Doe"` |

## Record / Registro

### record.save

Saves the record. Duplicate warnings make it fail, unless you ask to ignore them.

*Guarda el registro. Los avisos de duplicados lo hacen fallar, salvo que pidas ignorarlos.*

| English | Español |
| --- | --- |
| `Save` | `Guardar` |
| `Save the record` | `Guardar el registro` |
| `Save the record ignoring duplicates` | `Guardar el registro ignorando duplicados` |

### record.delete

Deletes the record which is open, using the delete button and confirming the dialog.

*Elimina el registro abierto, usando el botón eliminar y confirmando el diálogo.*

| English | Español |
| --- | --- |
| `Delete the record` | `Eliminar el registro` |

### record.deactivate

Deactivates the record which is open.

*Desactiva el registro abierto.*

| English | Español |
| --- | --- |
| `Deactivate the record` | `Desactivar el registro` |

### record.activate

Activates the record which is open.

*Activa el registro abierto.*

| English | Español |
| --- | --- |
| `Activate the record` | `Activar el registro` |

### record.refresh

Reloads the data of the form without saving.

*Recarga los datos del formulario sin guardar.*

| English | Español |
| --- | --- |
| `Refresh the form` | `Actualizar el formulario` |

## Buttons and dialogs / Botones y diálogos

### dialog.confirm

Confirms the dialog which is currently open (OK / Yes).

*Confirma el diálogo que está abierto (Aceptar / Sí).*

| English | Español |
| --- | --- |
| `Confirm the dialog` | `Confirmar el diálogo` |

### dialog.cancel

Cancels the dialog which is currently open.

*Cancela el diálogo que está abierto.*

| English | Español |
| --- | --- |
| `Cancel the dialog` | `Cancelar el diálogo` |

### buttons.click

Clicks a command bar button by its label. Buttons inside of the "more commands" menu are found as well.

*Pulsa un botón de la barra de comandos por su etiqueta. También encuentra los botones del menú "más comandos".*

| English | Español |
| --- | --- |
| `Click the button "Check Credit"` | `Pulsar el botón "Comprobar crédito"` |
| `Click on Refresh` | `Hacer clic en Actualizar` |

## Subgrids / Subcuadrículas

### subgrid.openRecord

Opens a record of a subgrid. Counting starts at 1.

*Abre un registro de una subcuadrícula. Se empieza a contar en 1.*

| English | Español |
| --- | --- |
| `Open record 1 of the subgrid Contacts` | `Abrir el registro 1 de la subcuadrícula Contactos` |
| `Open the first record of Contacts` | `Abrir el primer registro de Contactos` |

### subgrid.newRecord

Clicks the add new button of a subgrid.

*Pulsa el botón de nuevo registro de una subcuadrícula.*

| English | Español |
| --- | --- |
| `Add a new record in the subgrid Contacts` | `Añadir un nuevo registro en la subcuadrícula Contactos` |

### subgrid.refresh

Refreshes a subgrid.

*Actualiza una subcuadrícula.*

| English | Español |
| --- | --- |
| `Refresh the subgrid Contacts` | `Actualizar la subcuadrícula Contactos` |

## Checks / Comprobaciones

### record.saveFails

Tries to save and expects that saving is refused, e.g. by a required field or a validation. Optionally checks the error message.

*Intenta guardar y espera que el guardado se rechace, p. ej. por un campo obligatorio o una validación. Opcionalmente comprueba el mensaje de error.*

| English | Español |
| --- | --- |
| `Saving fails` | `Guardar falla` |
| `Saving fails with "Account Name"` | `Guardar falla con "Nombre de cuenta"` |

### checks.dialog

Checks whether a dialog is open, and optionally what it says.

*Comprueba si hay un diálogo abierto y, opcionalmente, qué dice.*

| English | Español |
| --- | --- |
| `The dialog says "Do you want to delete this record?"` | `El diálogo dice "¿Desea eliminar este registro?"` |
| `A dialog is open` | `Aparece un diálogo` |
| `No dialog is open` | `No aparece ningún diálogo` |

### checks.recordSaved

Checks whether the record is saved, i.e. it exists and has no unsaved changes.

*Comprueba si el registro está guardado, es decir, existe y no tiene cambios sin guardar.*

| English | Español |
| --- | --- |
| `The record is saved` | `El registro está guardado` |
| `The form has unsaved changes` | `El formulario tiene cambios sin guardar` |

### checks.listCount

Checks how many records the list shows which is currently open.

*Comprueba cuántos registros muestra la lista que está abierta.*

| English | Español |
| --- | --- |
| `The list shows at least 3 records` | `La lista muestra al menos 3 registros` |

### checks.subgridCount

Checks how many records a subgrid contains.

*Comprueba cuántos registros contiene una subcuadrícula.*

| English | Español |
| --- | --- |
| `The subgrid Contacts has 2 records` | `La subcuadrícula Contactos tiene 2 registros` |
| `Contacts has at least 1 record` | `Contactos tiene al menos 1 registro` |
| `The subgrid Opportunities is empty` | `La subcuadrícula Oportunidades está vacía` |

### checks.tabState

Checks whether a tab is visible, hidden, expanded or collapsed.

*Comprueba si una pestaña está visible, oculta, expandida o contraída.*

| English | Español |
| --- | --- |
| `The tab Administration is hidden` | `La pestaña Administración está oculta` |
| `The Details tab is visible` | `La pestaña Detalles es visible` |

### checks.sectionState

Checks whether a section is visible or hidden.

*Comprueba si una sección está visible u oculta.*

| English | Español |
| --- | --- |
| `The section "Partner Details" is hidden` | `La sección "Detalles de socio" está oculta` |
| `The section Billing of tab Details is visible` | `La sección Facturación de la pestaña Detalles es visible` |

### checks.buttonState

Checks whether a command bar button is available.

*Comprueba si un botón de la barra de comandos está disponible.*

| English | Español |
| --- | --- |
| `The button "Deactivate" is visible` | `El botón "Desactivar" es visible` |
| `The button "Activate" is not visible` | `El botón "Activar" no es visible` |

### checks.options

Checks whether a choice field offers certain options.

*Comprueba si un campo de opciones ofrece determinadas opciones.*

| English | Español |
| --- | --- |
| `Shipping Method has the options "DHL", "FedEx"` | `Método de envío tiene las opciones "DHL", "FedEx"` |
| `Shipping Method does not have the option "UPS"` | `Método de envío no tiene la opción "UPS"` |

### checks.fieldState

Checks the state of a field: visible, hidden, locked, editable, required, recommended, optional, empty or filled.

*Comprueba el estado de un campo: visible, oculto, bloqueado, editable, obligatorio, recomendado, opcional, vacío o relleno.*

| English | Español |
| --- | --- |
| `Credit Limit is locked` | `Límite de crédito está bloqueado` |
| `Credit Limit is required` | `Límite de crédito es obligatorio` |
| `Main Phone is empty` | `Teléfono principal está vacío` |
| `Check that Credit Limit is not visible` | `Comprobar que Límite de crédito no es visible` |

### checks.compare

Compares a number or date field with a value.

*Compara un campo numérico o de fecha con un valor.*

| English | Español |
| --- | --- |
| `Credit Limit is greater than 1000` | `Límite de crédito es mayor que 1000` |
| `Last On Hold Time is on or before today` | `Última suspensión es menor o igual que hoy` |

### checks.text

Checks whether the text of a field contains, starts with or ends with a text. Ignores case.

*Comprueba si el texto de un campo contiene, empieza o termina con un texto. No distingue mayúsculas.*

| English | Español |
| --- | --- |
| `Description contains "credit"` | `Descripción contiene "crédito"` |
| `Account Name starts with "Con"` | `Nombre de cuenta empieza por "Con"` |

### checks.value

Checks the value of a field. Options are compared by their label, lookups by the name of the record, dates by day. The check waits a few seconds for the value to show up.

*Comprueba el valor de un campo. Las opciones se comparan por su etiqueta, los lookups por el nombre del registro y las fechas por día. La comprobación espera unos segundos a que aparezca el valor.*

| English | Español |
| --- | --- |
| `Account Name is "Contoso"` | `Nombre de cuenta es "Contoso"` |
| `Check that Relationship Type is "Customer"` | `Comprobar que Tipo de relación es "Cliente"` |
| `Credit Limit should be 50000` | `Límite de crédito debe ser 50000` |
| `Primary Contact is not "John Smith"` | `Contacto principal no es "John Smith"` |

## Test data / Datos de prueba

### data.create

Creates a record directly via Web API, which is much faster than the UI. Ideal for preparing test data. Columns are logical names. Add "as <name>" to use the record later as {{name}}.

*Crea un registro directamente por Web API, mucho más rápido que por la interfaz. Ideal para preparar datos de prueba. Las columnas son nombres lógicos. Añade "como <nombre>" para usar el registro después como {{nombre}}.*

| English | Español |
| --- | --- |
| `Create an account via API as customer` | `Crear una cuenta por API como cliente` |

Needs a table or a nested list below it. / Necesita una tabla o una lista anidada debajo.

### data.delete

Deletes a remembered record via Web API. Ideal for cleaning up. Does not fail if the record is already gone.

*Elimina por Web API un registro recordado. Ideal para la limpieza. No falla si el registro ya no existe.*

| English | Español |
| --- | --- |
| `Delete {{customer}} via API` | `Eliminar {{cliente}} por API` |

## Variables, waiting and screenshots / Variables, esperas y capturas

### variables.define

Defines a variable which can be used in later steps as {{name}}.

*Define una variable que se puede usar en pasos posteriores como {{nombre}}.*

| English | Español |
| --- | --- |
| `Define variable company as "Contoso {{random}}"` | `Definir la variable empresa como "Contoso {{random}}"` |

### variables.rememberRecord

Remembers the record which is currently open, for opening it again, using it in lookups or deleting it during cleanup.

*Recuerda el registro abierto actualmente, para volver a abrirlo, usarlo en lookups o eliminarlo en la limpieza.*

| English | Español |
| --- | --- |
| `Remember the record as customer` | `Recordar el registro como cliente` |

### variables.rememberValue

Remembers the current value of a field as variable.

*Recuerda el valor actual de un campo como variable.*

| English | Español |
| --- | --- |
| `Remember the value of Account Name as company` | `Recordar el valor de Nombre de cuenta como empresa` |

### other.screenshot

Takes a screenshot of the whole page.

*Hace una captura de pantalla de toda la página.*

| English | Español |
| --- | --- |
| `Take a screenshot` | `Hacer una captura de pantalla` |
| `Take a screenshot as "account-saved"` | `Hacer una captura como "cuenta-guardada"` |

### wait.time

Waits for a fixed time. Rarely needed, as every step already waits until D365 is idle.

*Espera un tiempo fijo. Rara vez hace falta, ya que cada paso espera a que D365 esté inactivo.*

| English | Español |
| --- | --- |
| `Wait 2 seconds` | `Esperar 2 segundos` |

### wait.idle

Waits until D365 has finished all pending work.

*Espera hasta que D365 termina todo el trabajo pendiente.*

| English | Español |
| --- | --- |
| `Wait until the form is ready` | `Esperar a que el formulario esté listo` |

## Variables

Always available / Siempre disponibles: `{{today}}`, `{{tomorrow}}`, `{{yesterday}}`, `{{now}}`, `{{random}}`, `{{timestamp}}`, `{{guid}}`, `{{env.NAME}}`, `{{hoy}}`, `{{mañana}}`, `{{ayer}}`, `{{ahora}}`, `{{aleatorio}}`

