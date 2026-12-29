# Step catalog

<!-- Generated with "npm run docs:steps". Do not edit by hand. -->

All sentences which are understood out of the box, in English and Spanish. Case and accents do not matter, articles (the, a, el, la, un, una) are optional and so are
the Gherkin keywords (Given, When, Then, And, Dado, Cuando, Entonces, Y) and the subject (I, the user, el usuario) in front of a sentence.
Most sentences accept several wordings, the examples show the most common ones. Run `npx d365-test steps` for seeing this list in the terminal.
Catalogs of the other languages: [German](16_StepCatalog.de.md), [French](16_StepCatalog.fr.md), [Portuguese](16_StepCatalog.pt.md).

## Navigation / Navegación

### users.switch

Continues as another test user, whose session was saved with: npx d365-test login --as Salesperson. Each user keeps the page they were on, so approvals can go back and forth. Every scenario starts as the default user.

*Continúa como otro usuario de prueba, cuya sesión se guardó con: npx d365-test login --as Comercial. Cada usuario conserva la página en la que estaba, así que las aprobaciones pueden ir y volver. Cada escenario empieza con el usuario predeterminado.*

| English | Español |
| --- | --- |
| `As Salesperson` | `Como Comercial` |
| `Continue as "Sales Manager"` | `Continuar como "Jefe de ventas"` |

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

### navigation.cancelQuickCreate

Closes the quick create form without saving it, and discards what was entered.

*Cierra la creación rápida sin guardarla y descarta lo escrito.*

| English | Español |
| --- | --- |
| `Cancel the quick create` | `Cancelar la creación rápida` |

### navigation.openRememberedRecord

Opens a record which was remembered or created before.

*Abre un registro que se recordó o creó anteriormente.*

| English | Español |
| --- | --- |
| `Open the record {{customer}}` | `Abrir el registro {{cliente}}` |

### navigation.openView

Switches the view of the list, or opens the list of a table with a view.

*Cambia la vista de la lista, o abre la lista de una tabla con una vista.*

| English | Español |
| --- | --- |
| `Switch to the view "Active Accounts"` | `Cambiar a la vista "Cuentas activas"` |
| `Open the view "Active Accounts" of accounts` | `Abrir la vista "Cuentas activas" de cuentas` |

### grid.search

Searches the list by keyword, with the search box above it.

*Busca en la lista por palabra clave, con el cuadro de búsqueda situado encima.*

| English | Español |
| --- | --- |
| `Search for "Contoso" in the list` | `Buscar "Contoso" en la lista` |

### grid.sort

Sorts the list by a column.

*Ordena la lista por una columna.*

| English | Español |
| --- | --- |
| `Sort the list by Account Name` | `Ordenar la lista por Nombre de cuenta` |
| `Sort the list by Account Name descending` | `Ordenar la lista por Nombre de cuenta descendente` |

### grid.clearFilter

Removes the filter of a column of the list.

*Quita el filtro de una columna de la lista.*

| English | Español |
| --- | --- |
| `Clear the filter of Account Name` | `Quitar el filtro de Nombre de cuenta` |

### grid.filter

Filters the list by a column with the menu of its header: is, is not, contains, starts with, ends with, with data, without data, greater than, less than, since and until. Choices accept several values.

*Filtra la lista por una columna con el menú de su cabecera: es, no es, contiene, empieza por, termina en, con datos, sin datos, mayor que, menor que, desde y hasta. Las opciones admiten varios valores.*

| English | Español |
| --- | --- |
| `Filter the list by City containing "Madrid"` | `Filtrar la lista por Ciudad que contenga "Madrid"` |
| `Filter the list by Priority is "High", "Normal"` | `Filtrar la lista por Prioridad igual a "Alta", "Normal"` |
| `Filter the list by Due Date since today` | `Filtrar la lista por Fecha de vencimiento desde hoy` |
| `Filter the list by Main Phone without data` | `Filtrar la lista por Teléfono principal sin datos` |

### grid.selectRecords

Selects all or several records of the list, for running a command on them with the next step. Counting starts at 1.

*Selecciona todos o varios registros de la lista, para ejecutar un comando sobre ellos en el paso siguiente. Se empieza a contar en 1.*

| English | Español |
| --- | --- |
| `Select records 1, 2 and 3 of the list` | `Seleccionar los registros 1, 2 y 3 de la lista` |
| `Select all records` | `Seleccionar todos los registros` |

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

### navigation.newRecord

Opens the form for creating a new record. Tables can be named by logical name or display name.

*Abre el formulario para crear un registro nuevo. Las tablas se pueden indicar por nombre lógico o nombre para mostrar.*

| English | Español |
| --- | --- |
| `Create a new account` | `Crear una nueva cuenta` |
| `Open a new contact form` | `Abrir un nuevo contacto` |

### navigation.switchForm

Switches to another form of the table, by its label or id.

*Cambia a otro formulario de la tabla, por su etiqueta o id.*

| English | Español |
| --- | --- |
| `Switch to the form "Account for Interactive experience"` | `Cambiar al formulario "Cuenta para experiencia interactiva"` |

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

Needs a table or a nested list below it.

### fields.pickAdvanced

Searches a record with the advanced lookup, the dialog behind the link below the results of a lookup.

*Busca un registro con la búsqueda avanzada, el cuadro de diálogo del enlace que hay bajo los resultados de un lookup.*

| English | Español |
| --- | --- |
| `Search for "Jane" in the advanced lookup of Primary Contact and select "Jane Doe"` | `Buscar "Jane" en la búsqueda avanzada de Contacto principal y elegir "Jane Doe"` |

### fields.pick

Types into a lookup and picks one of the records which it offers. Unlike setting the field, this respects the filters of the lookup.

*Escribe en un lookup y elige uno de los registros que ofrece. A diferencia de establecer el campo, respeta los filtros del lookup.*

| English | Español |
| --- | --- |
| `Search for "Jane" in Primary Contact and select "Jane Doe"` | `Buscar "Jane" en Contacto principal y elegir "Jane Doe"` |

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

### process.move

Moves the business process flow to the next or previous stage, or finishes it. The record has to be saved.

*Pasa el flujo de proceso de negocio a la fase siguiente o anterior, o lo finaliza. El registro tiene que estar guardado.*

| English | Español |
| --- | --- |
| `Move to the next stage` | `Pasar a la siguiente fase` |
| `Go back to the previous stage` | `Volver a la fase anterior` |
| `Finish the process` | `Finalizar el proceso` |

### process.moveTo

Moves the business process flow forward or back until a stage is active. The record has to be saved, and the required steps in between need values.

*Avanza o retrocede el flujo de proceso de negocio hasta que una fase esté activa. El registro tiene que estar guardado y los pasos obligatorios intermedios, rellenos.*

| English | Español |
| --- | --- |
| `Move to the stage "Propose"` | `Pasar a la fase "Proponer"` |

### process.switch

Switches the record to another business process flow.

*Cambia el registro a otro flujo de proceso de negocio.*

| English | Español |
| --- | --- |
| `Switch to the process "Fast Track"` | `Cambiar al proceso "Vía rápida"` |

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

### timeline.add

Adds a note, a task or a phone call to the timeline of the record. It is created through the Web API. The record has to be saved.

*Añade una nota, una tarea o una llamada a la escala de tiempo del registro. Se crea mediante la Web API. El registro tiene que estar guardado.*

| English | Español |
| --- | --- |
| `Add a note "Called back"` | `Añadir una nota "Llamado de vuelta"` |
| `Add a task "Send the offer" to the timeline` | `Añadir una tarea "Enviar la oferta" a la escala de tiempo` |
| `Add a phone call "First contact"` | `Añadir una llamada "Primer contacto"` |

### record.refresh

Reloads the data of the form without saving.

*Recarga los datos del formulario sin guardar.*

| English | Español |
| --- | --- |
| `Refresh the form` | `Actualizar el formulario` |

## Buttons and dialogs / Botones y diálogos

### dialog.closeHints

Closes hints on new features and other messages of Microsoft which cover the app. Waits some seconds for them, and does nothing if there are none.

*Cierra las novedades y otros avisos de Microsoft que tapan la aplicación. Los espera unos segundos y no hace nada si no hay ninguno.*

| English | Español |
| --- | --- |
| `Close the messages of Microsoft` | `Cerrar los avisos de Microsoft` |

### keys.press

Presses a key or a combination such as Control+S, wherever the cursor is.

*Pulsa una tecla o una combinación como Control+S, donde esté el cursor.*

| English | Español |
| --- | --- |
| `Press the key Enter` | `Pulsar la tecla Intro` |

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

### data.count

Checks via Web API how many records of a table belong to a remembered record, also if no subgrid shows them. They are found through the usual lookup, such as the customer.

*Comprueba por Web API cuántos registros de una tabla pertenecen a un registro recordado, aunque no los muestre ninguna subcuadrícula. Se encuentran por la búsqueda habitual, como el cliente.*

| English | Español |
| --- | --- |
| `{{customer}} has 2 contacts via API` | `{{cliente}} tiene 2 contactos por API` |
| `{{customer}} has no opportunities via API` | `{{cliente}} no tiene oportunidades por API` |

### checks.quickCreate

Checks whether the quick create form of a table is open, and waits for it. Use it after a button which opens one, or the next steps change the form behind it.

*Comprueba si está abierta la creación rápida de una tabla, y la espera. Úsala después de un botón que la abre, o los pasos siguientes cambiarán el formulario de detrás.*

| English | Español |
| --- | --- |
| `The quick create for contact is open` | `La creación rápida de contacto está abierta` |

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

### checks.notification

Checks whether an error, warning or other notification is shown: above the form, at a field, for the whole app, as a toast, or as the error dialog of a plug-in.

*Comprueba si se muestra un error, una advertencia u otra notificación: sobre el formulario, en un campo, para toda la aplicación, como aviso emergente o como diálogo de error de un plug-in.*

| English | Español |
| --- | --- |
| `The notification "Credit limit exceeded" is shown` | `Se muestra la notificación "Límite de crédito superado"` |
| `An error with the text "refused" is shown` | `Aparece un error con el texto "rechazó"` |
| `Main Phone shows the error "Invalid number"` | `Teléfono principal muestra el error "Número no válido"` |
| `No notification is shown` | `No se muestra ninguna notificación` |

### checks.stage

Checks the active stage of the business process flow.

*Comprueba la fase activa del flujo de proceso de negocio.*

| English | Español |
| --- | --- |
| `The active stage is "Qualify"` | `La fase activa es "Calificar"` |

### checks.loadTime

Loads the open record or list again and checks how long it takes until D365 is idle.

*Vuelve a cargar el registro o la lista y comprueba cuánto tarda D365 en quedar inactivo.*

| English | Español |
| --- | --- |
| `The form loads within 5 seconds` | `El formulario se carga en menos de 5 segundos` |

### checks.accessibility

Checks the form or the page with axe for accessibility problems. With "serious" or "critical" only problems of this impact or above count, which helps as D365 has some of its own. Needs the package axe-core.

*Comprueba la accesibilidad del formulario o de la página con axe. Con "graves" o "críticos" solo cuentan los problemas de ese impacto o superior, lo que ayuda porque D365 tiene algunos propios. Necesita el paquete axe-core.*

| English | Español |
| --- | --- |
| `The form has no critical accessibility violations` | `El formulario no tiene problemas críticos de accesibilidad` |
| `The page has no accessibility violations` | `La página no tiene problemas de accesibilidad` |

### checks.looksLike

Compares the form or the page with a picture. The first run takes it, and later runs fail if more than 1% differs. Use records with fixed values, as dates and names are part of the picture.

*Compara el formulario o la página con una imagen. La primera ejecución la toma y las siguientes fallan si difiere más del 1%. Usa registros con valores fijos, porque las fechas y los nombres son parte de la imagen.*

| English | Español |
| --- | --- |
| `The form looks like "new account"` | `El formulario se ve como "cuenta nueva"` |
| `The page looks like "dashboard" with a tolerance of 5%` | `La página se ve como "panel" con una tolerancia del 5%` |

### checks.timeline

Checks whether an entry of the timeline contains a text. Only the entries which are loaded count, the latest ones.

*Comprueba si una entrada de la escala de tiempo contiene un texto. Solo cuentan las entradas cargadas, es decir, las más recientes.*

| English | Español |
| --- | --- |
| `The timeline contains "Called back"` | `La escala de tiempo contiene "Llamado de vuelta"` |

### checks.lookupOffers

Checks which records a lookup offers, e.g. because it is filtered. The lookup has to be empty.

*Comprueba qué registros ofrece un lookup, p. ej. porque está filtrado. El lookup tiene que estar vacío.*

| English | Español |
| --- | --- |
| `The lookup Primary Contact offers "Jane Doe"` | `El lookup Contacto principal ofrece "Jane Doe"` |
| `The lookup Primary Contact does not offer "Contoso"` | `El lookup Contacto principal no ofrece "Contoso"` |

### checks.cell

Checks the text of a cell in the list, exactly as it is shown. Counting starts at 1.

*Comprueba el texto de una celda de la lista, tal como se muestra. Se empieza a contar en 1.*

| English | Español |
| --- | --- |
| `The column Main Phone of row 1 is "555-0100"` | `La columna Teléfono principal de la fila 1 es "555-0100"` |

### checks.listContains

Checks whether the list shows a text in any cell. Only the rows which fit on screen count, so search for the record first in long lists.

*Comprueba si la lista muestra un texto en alguna celda. Solo cuentan las filas que caben en pantalla, así que en listas largas conviene buscar antes el registro.*

| English | Español |
| --- | --- |
| `The list contains "Contoso"` | `La lista contiene "Contoso"` |
| `The list does not contain "Fabrikam"` | `La lista no contiene "Fabrikam"` |

### checks.quickView

Checks the value of a field in a quick view, found by its name or label.

*Comprueba el valor de un campo de una vista rápida, buscada por su nombre o etiqueta.*

| English | Español |
| --- | --- |
| `Email of the quick view "Contact Card" is "jane.doe@example.com"` | `Correo electrónico de la vista rápida "Tarjeta de contacto" es "jane.doe@example.com"` |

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

Needs a table or a nested list below it.

### data.prepare

Creates a record with related records via Web API. They are named after {{random}}, their table and a number: "{{random}} account", "{{random}} contact 1". Columns of the first record can be given below the step.

*Crea por Web API un registro con registros relacionados. Se llaman como {{aleatorio}}, su tabla y un número: "{{aleatorio}} account", "{{aleatorio}} contact 1". Debajo del paso se pueden indicar columnas del primer registro.*

| English | Español |
| --- | --- |
| `Prepare an account with 3 contacts and an opportunity as customer` | `Preparar una cuenta con 3 contactos y una oportunidad como cliente` |

### data.update

Changes columns of a remembered record via Web API, e.g. to do what another system or user would do. Columns are logical names. A form which is open does not show the change before it is refreshed.

*Cambia por Web API columnas de un registro recordado, p. ej. para hacer lo que haría otro sistema u otro usuario. Las columnas son nombres lógicos. Un formulario abierto no muestra el cambio hasta que se actualiza.*

| English | Español |
| --- | --- |
| `Update {{customer}} via API` | `Actualizar {{cliente}} por API` |

Needs a table or a nested list below it.

### data.check

Checks columns of a remembered record via Web API, also those which are not on a form. Columns are logical names. Nothing or "empty" as value means that the column has none. Choices can be given by label or number.

*Comprueba por Web API columnas de un registro recordado, también las que no están en un formulario. Las columnas son nombres lógicos. Nada o "vacío" como valor significa que la columna no tiene ninguno. Las opciones se pueden indicar por etiqueta o número.*

| English | Español |
| --- | --- |
| `Check {{customer}} via API` | `Comprobar {{cliente}} por API` |

Needs a table or a nested list below it.

### data.link

Links two remembered records of a many-to-many relationship via Web API, by the name of the relationship.

*Vincula por Web API dos registros recordados de una relación de varios a varios, con el nombre de la relación.*

| English | Español |
| --- | --- |
| `Link {{account}} with {{lead}} through accountleads_association` | `Vincular {{cuenta}} con {{lead}} mediante accountleads_association` |

### data.cleanup

Deletes all records which the scenario created, via API or by saving a form, the last one first. Ideal as cleanup.

*Elimina todos los registros que el escenario creó, por API o al guardar un formulario, empezando por el último. Ideal para la limpieza.*

| English | Español |
| --- | --- |
| `Delete all test data` | `Borrar todos los datos de prueba` |

### data.delete

Deletes a remembered record via Web API. Ideal for cleaning up. Does not fail if the record is already gone.

*Elimina por Web API un registro recordado. Ideal para la limpieza. No falla si el registro ya no existe.*

| English | Español |
| --- | --- |
| `Delete {{customer}} via API` | `Eliminar {{cliente}} por API` |

## Dialogs, screen, websites and custom pages / Diálogos, pantalla, sitios web y páginas personalizadas

### website.openPage

Opens a custom page of the current app, by its name. Sentences starting with "On the custom page" act on it.

*Abre una página personalizada de la aplicación actual por su nombre. Las frases que empiezan por "En la página personalizada" actúan sobre ella.*

| English | Español |
| --- | --- |
| `Open the custom page "Overview"` | `Abrir la página personalizada "Resumen"` |

### website.signIn

Signs in to the Power Pages site with a local account. User and password come from D365_UI_TEST_PORTAL_USERNAME and D365_UI_TEST_PORTAL_PASSWORD, for "as Partner" with _PARTNER at the end. Use one user per web role.

*Inicia sesión en el sitio de Power Pages con una cuenta local. Usuario y contraseña vienen de D365_UI_TEST_PORTAL_USERNAME y D365_UI_TEST_PORTAL_PASSWORD, para "como Socio" con _SOCIO al final. Usa un usuario por rol web.*

| English | Español |
| --- | --- |
| `Sign in to the website` | `Iniciar sesión en el sitio web` |
| `Sign in to the website as Partner` | `Iniciar sesión en el sitio web como Socio` |

### website.open

Opens the Power Pages site of the configuration, one of its pages by path, or any address. It stays open next to D365 until the scenario ends.

*Abre el sitio de Power Pages de la configuración, una de sus páginas por su ruta o cualquier dirección. Queda abierto junto a D365 hasta que termina el escenario.*

| English | Español |
| --- | --- |
| `Open the website` | `Abrir el sitio web` |
| `Open the website "/support"` | `Abrir el sitio web "/soporte"` |

### website.shows

Checks whether the website, custom page, dialog or anything else on the screen shows a text.

*Comprueba si el sitio web, la página personalizada, el diálogo o cualquier parte de la pantalla muestra un texto.*

| English | Español |
| --- | --- |
| `On the website, "Thank you" is shown` | `En el sitio web, "Gracias" se muestra` |
| `On the custom page, "Error" is not shown` | `En la página personalizada, "Error" no se muestra` |
| `"Send" is shown in the dialog` | `"Enviar" se muestra en el diálogo` |
| `The page contains "Approved"` | `La página contiene "Aprobado"` |

### website.upload

Uploads a file with a button or field of the website, custom page, dialog or screen. The path of the file starts at the folder of the tests.

*Sube un archivo con un botón o campo del sitio web, de la página personalizada, del diálogo o de la pantalla. La ruta del archivo empieza en la carpeta de las pruebas.*

| English | Español |
| --- | --- |
| `In the dialog, upload "files/offer.pdf" with "Choose file"` | `En el diálogo, subir "archivos/oferta.pdf" con "Elegir archivo"` |

### website.click

Clicks a button, link or text on the website or custom page, in the dialog or anywhere on the screen, also inside of web resources. Controls of custom pages are also found by their name in Power Apps Studio.

*Hace clic en un botón, enlace o texto del sitio web o de la página personalizada, del diálogo o de cualquier parte de la pantalla, también dentro de recursos web. Los controles de páginas personalizadas también se encuentran por su nombre en Power Apps Studio.*

| English | Español |
| --- | --- |
| `On the website, click "Submit"` | `En el sitio web, hacer clic en "Enviar"` |
| `On the custom page, click "IconButton_Accept1"` | `En la página personalizada, hacer clic en "IconButton_Accept1"` |
| `Click "Send" in the dialog` | `Pulsar "Enviar" en el diálogo` |
| `On the screen, click "Calculate"` | `En la pantalla, pulsar "Calcular"` |

### website.set

Fills in a field of the website, custom page, dialog or screen: text, list or check box.

*Rellena un campo del sitio web, de la página personalizada, del diálogo o de la pantalla: texto, lista o casilla.*

| English | Español |
| --- | --- |
| `On the website, set "Email" to "jane@example.com"` | `En el sitio web, establecer "Correo" en "ana@example.com"` |
| `On the custom page, enter "Contoso" in "Account Name"` | `En la página personalizada, escribir "Contoso" en "Nombre"` |
| `In the dialog, set "Reason" to "Too expensive"` | `En el diálogo, establecer "Motivo" en "Demasiado caro"` |

### website.hasValue

Checks the value of a field of the website, custom page, dialog or screen.

*Comprueba el valor de un campo del sitio web, de la página personalizada, del diálogo o de la pantalla.*

| English | Español |
| --- | --- |
| `On the website, "Country" is "Spain"` | `En el sitio web, "País" es "España"` |

## Variables, waiting and screenshots / Variables, esperas y capturas

### variables.define

Defines a variable which can be used in later steps as {{name}}.

*Define una variable que se puede usar en pasos posteriores como {{nombre}}.*

| English | Español |
| --- | --- |
| `Define variable company as "Contoso {{random}}"` | `Definir la variable empresa como "Contoso {{random}}"` |

### variables.rememberRecord

Remembers the record which is currently open, or which a quick create form just saved, for opening it again, using it in lookups or deleting it during cleanup.

*Recuerda el registro abierto actualmente, o el que se acaba de guardar en una creación rápida, para volver a abrirlo, usarlo en lookups o eliminarlo en la limpieza.*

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

### wait.until

Waits until a check holds, e.g. for flows, workflows and asynchronous plug-ins. Any sentence of the category checks can be used. The form or list is loaded again between the attempts, unless the form has unsaved changes. Waits up to one minute if no time is given.

*Espera a que se cumpla una comprobación, p. ej. por flujos, flujos de trabajo y plug-ins asíncronos. Sirve cualquier frase de la categoría de comprobaciones. Entre intentos se vuelve a cargar el formulario o la lista, salvo que el formulario tenga cambios sin guardar. Sin tiempo indicado espera hasta un minuto.*

| English | Español |
| --- | --- |
| `Wait until Status is "Approved" (up to 2 minutes)` | `Esperar a que Estado sea "Aprobado" (hasta 2 minutos)` |
| `Wait until the subgrid Contacts has 2 records` | `Esperar a que la subcuadrícula Contactos tenga 2 registros` |

## Variables

Always available: `{{today}}`, `{{tomorrow}}`, `{{yesterday}}`, `{{now}}`, `{{random}}`, `{{timestamp}}`, `{{guid}}`, `{{env.NAME}}`, `{{hoy}}`, `{{mañana}}`, `{{ayer}}`, `{{ahora}}`, `{{aleatorio}}`

