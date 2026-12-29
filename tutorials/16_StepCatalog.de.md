# Step catalog (German)

<!-- Generated with "npm run docs:steps". Do not edit by hand. -->

All sentences which are understood out of the box, in English and German. Case and accents do not matter, articles (the, a, el, la, un, una) are optional and so are
the Gherkin keywords (Given, When, Then, And, Dado, Cuando, Entonces, Y) and the subject (I, the user, el usuario) in front of a sentence.
Most sentences accept several wordings, the examples show the most common ones. Run `npx d365-test steps` for seeing this list in the terminal.
Write `language: de` into the front matter of the file, so that these sentences are tried first.

## Navigation / Navigation

### users.switch

Continues as another test user, whose session was saved with: npx d365-test login --as Salesperson. Each user keeps the page they were on, so approvals can go back and forth. Every scenario starts as the default user.

*Macht als anderer Testbenutzer weiter, dessen Sitzung mit npx d365-test login --as gespeichert wurde.*

| English | Deutsch |
| --- | --- |
| `As Salesperson` | `Als Vertriebsmitarbeiter` |
| `Continue as "Sales Manager"` | `Fahre als "Vertriebsleiter" fort` |

### navigation.openApp

Opens a model-driven app by its name, unique name or id.

*Öffnet eine App.*

| English | Deutsch |
| --- | --- |
| `Open the app "Sales Hub"` | `Öffne die App "Vertriebshub"` |

### navigation.quickCreate

Opens the quick create form of a table.

*Öffnet die Schnellerfassung für eine Tabelle.*

| English | Deutsch |
| --- | --- |
| `Open the quick create for contact` | `Öffne die Schnellerfassung für Kontakt` |

### navigation.cancelQuickCreate

Closes the quick create form without saving it, and discards what was entered.

*Schließt die Schnellerfassung ohne zu speichern und verwirft die Eingaben.*

| English | Deutsch |
| --- | --- |
| `Cancel the quick create` | `Schließe die Schnellerfassung` |

### navigation.openRememberedRecord

Opens a record which was remembered or created before.

*Öffnet einen gemerkten Datensatz.*

| English | Deutsch |
| --- | --- |
| `Open the record {{customer}}` | `Öffne den Datensatz {{kunde}}` |

### navigation.openView

Switches the view of the list, or opens the list of a table with a view.

*Wechselt zu einer Ansicht.*

| English | Deutsch |
| --- | --- |
| `Switch to the view "Active Accounts"` | `Wechsle zur Ansicht "Aktive Firmen"` |
| `Open the view "Active Accounts" of accounts` | `Öffne die Ansicht "Aktive Firmen" der Firmen` |

### grid.search

Searches the list by keyword, with the search box above it.

*Sucht in der Liste.*

| English | Deutsch |
| --- | --- |
| `Search for "Contoso" in the list` | `Suche "Contoso" in der Liste` |

### grid.sort

Sorts the list by a column.

*Sortiert die Liste nach einer Spalte.*

| English | Deutsch |
| --- | --- |
| `Sort the list by Account Name` | `Sortiere die Liste nach Firmenname` |
| `Sort the list by Account Name descending` | `Sortiere die Liste nach Firmenname absteigend` |

### grid.clearFilter

Removes the filter of a column of the list.

*Entfernt den Filter einer Spalte.*

| English | Deutsch |
| --- | --- |
| `Clear the filter of Account Name` | `Entferne den Filter von Firmenname` |

### grid.filter

Filters the list by a column with the menu of its header: is, is not, contains, starts with, ends with, with data, without data, greater than, less than, since and until. Choices accept several values.

*Filtert die Liste nach einer Spalte über das Menü der Spaltenüberschrift: ist, ist nicht, enthält, beginnt mit, endet mit, mit Daten, ohne Daten, größer als, kleiner als, seit und bis.*

| English | Deutsch |
| --- | --- |
| `Filter the list by City containing "Madrid"` | `Filtere die Liste nach Ort, der "Madrid" enthält` |
| `Filter the list by Priority is "High", "Normal"` | `Filtere die Liste nach Priorität ist "Hoch", "Normal"` |
| `Filter the list by Due Date since today` | `Filtere die Liste nach Fälligkeitsdatum seit heute` |
| `Filter the list by Main Phone without data` | `Filtere die Liste nach Haupttelefon ohne Daten` |

### grid.selectRecords

Selects all or several records of the list, for running a command on them with the next step. Counting starts at 1.

*Wählt mehrere oder alle Datensätze der Liste aus.*

| English | Deutsch |
| --- | --- |
| `Select records 1, 2 and 3 of the list` | `Wähle die Datensätze 1, 2 und 3 der Liste aus` |
| `Select all records` | `Wähle alle Datensätze aus` |

### grid.openRecord

Opens a record of the list which is currently shown. Counting starts at 1.

*Öffnet einen Datensatz der Liste über seine Position.*

| English | Deutsch |
| --- | --- |
| `Open record 1 of the list` | `Öffne den Datensatz 1 der Liste` |
| `Open the first record` | `Öffne den ersten Datensatz` |

### grid.selectRecord

Selects a record of the list which is currently shown. Counting starts at 1.

*Wählt einen Datensatz der Liste über seine Position aus.*

| English | Deutsch |
| --- | --- |
| `Select record 2 of the list` | `Wähle den Datensatz 2 der Liste aus` |

### navigation.openList

Opens the list of records of a table.

*Öffnet die Liste einer Tabelle.*

| English | Deutsch |
| --- | --- |
| `Open the list of accounts` | `Öffne die Liste der Firmen` |
| `Show all accounts` | `Zeige alle Firmen an` |

### navigation.openTab

Opens a tab of the form, by label or name.

*Öffnet eine Registerkarte des Formulars.*

| English | Deutsch |
| --- | --- |
| `Open the tab Details` | `Öffne die Registerkarte Details` |
| `Go to the Details tab` | `Gehe zur Registerkarte Details` |

### navigation.newRecord

Opens the form for creating a new record. Tables can be named by logical name or display name.

*Öffnet das Formular für einen neuen Datensatz.*

| English | Deutsch |
| --- | --- |
| `Create a new account` | `Erstelle eine neue Firma` |
| `Open a new contact form` | `Öffne ein neues Kontaktformular` |

### navigation.switchForm

Switches to another form of the table, by its label or id.

*Wechselt das Formular.*

| English | Deutsch |
| --- | --- |
| `Switch to the form "Account for Interactive experience"` | `Wechsle zum Formular "Firma für interaktive Umgebung"` |

### navigation.openRecord

Opens an existing record by its name (has to be unique), its id or a remembered record.

*Öffnet einen vorhandenen Datensatz über seinen (eindeutigen) Namen, seine ID oder einen gemerkten Datensatz.*

| English | Deutsch |
| --- | --- |
| `Open the account "Contoso"` | `Öffne die Firma "Contoso"` |
| `Open the contact named "Jane Doe"` | `Öffne den Kontakt namens "Jane Doe"` |

## Fields / Felder

### fields.fill

Sets several fields at once. Needs a table (or a nested list) below it with one row per field: field and value.

*Füllt mehrere Felder auf einmal. Darunter wird eine Tabelle mit je einer Zeile pro Feld benötigt: Feld und Wert.*

| English | Deutsch |
| --- | --- |
| `Fill in the form` | `Fülle das Formular aus` |

Needs a table or a nested list below it.

### fields.pickAdvanced

Searches a record with the advanced lookup, the dialog behind the link below the results of a lookup.

*Sucht in der erweiterten Suche eines Nachschlagefeldes und wählt einen Datensatz aus.*

| English | Deutsch |
| --- | --- |
| `Search for "Jane" in the advanced lookup of Primary Contact and select "Jane Doe"` | `Suche "Jane" in der erweiterten Suche von Primärer Kontakt und wähle "Jane Doe" aus` |

### fields.pick

Types into a lookup and picks one of the records which it offers. Unlike setting the field, this respects the filters of the lookup.

*Sucht in einem Nachschlagefeld und wählt einen Datensatz aus.*

| English | Deutsch |
| --- | --- |
| `Search for "Jane" in Primary Contact and select "Jane Doe"` | `Suche "Jane" in Primärer Kontakt und wähle "Jane Doe" aus` |

### fields.clear

Clears the value of a field.

*Leert ein Feld.*

| English | Deutsch |
| --- | --- |
| `Clear Main Phone` | `Leere Haupttelefon` |

### fields.set

Sets a field, found by its label or logical name. Works like a user: hidden or locked fields make it fail. Options are set by their label, lookups by the name of the record, dates as 2026-12-31, 31/12/2026, today, tomorrow or today + 7 days. Use empty for clearing.

*Setzt ein Feld, gefunden über Bezeichnung oder logischen Namen. Ausgeblendete oder gesperrte Felder lassen den Schritt scheitern. Datumsangaben als 2026-12-31, 31.12.2026, heute, morgen oder heute + 7 Tage.*

| English | Deutsch |
| --- | --- |
| `Set Account Name to "Contoso"` | `Setze Firmenname auf "Contoso"` |
| `Enter "Contoso" in Account Name` | `Gib "Contoso" in Firmenname ein` |
| `Select "Customer" in Relationship Type` | `Wähle "Kunde" in Beziehungstyp aus` |
| `Set Credit Limit to 50000` | `Setze Kreditlimit auf 50000` |
| `Set Primary Contact to "Jane Doe"` | `Setze Primärer Kontakt auf "Jane Doe"` |

## Record / Datensatz

### process.move

Moves the business process flow to the next or previous stage, or finishes it. The record has to be saved.

*Wechselt die Phase des Geschäftsprozessflusses oder schließt ihn ab.*

| English | Deutsch |
| --- | --- |
| `Move to the next stage` | `Gehe zur nächsten Phase` |
| `Go back to the previous stage` | `Gehe zurück zur vorherigen Phase` |
| `Finish the process` | `Schließe den Prozess ab` |

### process.moveTo

Moves the business process flow forward or back until a stage is active. The record has to be saved, and the required steps in between need values.

*Geht im Geschäftsprozessfluss vor oder zurück, bis eine Phase aktiv ist. Der Datensatz muss gespeichert sein.*

| English | Deutsch |
| --- | --- |
| `Move to the stage "Propose"` | `Gehe zur Phase "Vorschlagen"` |

### process.switch

Switches the record to another business process flow.

*Wechselt zu einem anderen Geschäftsprozessfluss.*

| English | Deutsch |
| --- | --- |
| `Switch to the process "Fast Track"` | `Wechsle zum Prozess "Überholspur"` |

### record.save

Saves the record. Duplicate warnings make it fail, unless you ask to ignore them.

*Speichert den Datensatz.*

| English | Deutsch |
| --- | --- |
| `Save` | `Speichern` |
| `Save the record` | `Speichere den Datensatz` |
| `Save the record ignoring duplicates` | `Speichere den Datensatz und ignoriere Duplikate` |

### record.delete

Deletes the record which is open, using the delete button and confirming the dialog.

*Löscht den geöffneten Datensatz.*

| English | Deutsch |
| --- | --- |
| `Delete the record` | `Lösche den Datensatz` |

### record.deactivate

Deactivates the record which is open.

*Deaktiviert den geöffneten Datensatz.*

| English | Deutsch |
| --- | --- |
| `Deactivate the record` | `Deaktiviere den Datensatz` |

### record.activate

Activates the record which is open.

*Aktiviert den geöffneten Datensatz.*

| English | Deutsch |
| --- | --- |
| `Activate the record` | `Aktiviere den Datensatz` |

### timeline.add

Adds a note, a task or a phone call to the timeline of the record. It is created through the Web API. The record has to be saved.

*Fügt der Zeitachse eine Notiz, eine Aufgabe oder einen Anruf hinzu.*

| English | Deutsch |
| --- | --- |
| `Add a note "Called back"` | `Füge eine Notiz "Zurückgerufen" hinzu` |
| `Add a task "Send the offer" to the timeline` | `Füge eine Aufgabe "Angebot senden" zur Zeitachse hinzu` |
| `Add a phone call "First contact"` | `Füge einen Anruf "Erstkontakt" hinzu` |

### record.refresh

Reloads the data of the form without saving.

*Lädt das Formular neu.*

| English | Deutsch |
| --- | --- |
| `Refresh the form` | `Aktualisiere das Formular` |

## Buttons and dialogs / Schaltflächen und Dialoge

### dialog.closeHints

Closes hints on new features and other messages of Microsoft which cover the app. Waits some seconds for them, and does nothing if there are none.

*Schließt Hinweise auf neue Funktionen und andere Meldungen von Microsoft, die die App verdecken. Wartet einige Sekunden darauf und macht nichts, wenn es keine gibt.*

| English | Deutsch |
| --- | --- |
| `Close the messages of Microsoft` | `Schließe die Hinweise von Microsoft` |

### keys.press

Presses a key or a combination such as Control+S, wherever the cursor is.

*Drückt eine Taste oder eine Kombination wie Strg+S, dort wo der Cursor steht.*

| English | Deutsch |
| --- | --- |
| `Press the key Enter` | `Drücke die Taste Enter` |

### dialog.confirm

Confirms the dialog which is currently open (OK / Yes).

*Bestätigt den Dialog.*

| English | Deutsch |
| --- | --- |
| `Confirm the dialog` | `Bestätige den Dialog` |

### dialog.cancel

Cancels the dialog which is currently open.

*Bricht den Dialog ab.*

| English | Deutsch |
| --- | --- |
| `Cancel the dialog` | `Brich den Dialog ab` |

### buttons.click

Clicks a command bar button by its label. Buttons inside of the "more commands" menu are found as well.

*Klickt auf eine Schaltfläche der Befehlsleiste, auch im Menü „Weitere Befehle“.*

| English | Deutsch |
| --- | --- |
| `Click the button "Check Credit"` | `Klicke auf die Schaltfläche "Kredit prüfen"` |
| `Click on Refresh` | `Klicke auf Aktualisieren` |

## Subgrids / Unterraster

### subgrid.openRecord

Opens a record of a subgrid. Counting starts at 1.

*Öffnet einen Datensatz eines Unterrasters.*

| English | Deutsch |
| --- | --- |
| `Open record 1 of the subgrid Contacts` | `Öffne den Datensatz 1 des Unterrasters Kontakte` |
| `Open the first record of Contacts` | `Öffne den ersten Datensatz von Kontakte` |

### subgrid.newRecord

Clicks the add new button of a subgrid.

*Legt in einem Unterraster einen neuen Datensatz an.*

| English | Deutsch |
| --- | --- |
| `Add a new record in the subgrid Contacts` | `Füge einen neuen Datensatz im Unterraster Kontakte hinzu` |

### subgrid.refresh

Refreshes a subgrid.

*Aktualisiert ein Unterraster.*

| English | Deutsch |
| --- | --- |
| `Refresh the subgrid Contacts` | `Aktualisiere das Unterraster Kontakte` |

## Checks / Prüfungen

### data.count

Checks via Web API how many records of a table belong to a remembered record, also if no subgrid shows them. They are found through the usual lookup, such as the customer.

*Prüft über die Web API, wie viele Datensätze einer Tabelle zu einem gemerkten Datensatz gehören.*

| English | Deutsch |
| --- | --- |
| `{{customer}} has 2 contacts via API` | `{{kunde}} hat 2 Kontakte über die API` |
| `{{customer}} has no opportunities via API` | `{{kunde}} hat keine Verkaufschancen über die API` |

### checks.quickCreate

Checks whether the quick create form of a table is open, and waits for it. Use it after a button which opens one, or the next steps change the form behind it.

*Prüft, ob die Schnellerfassung einer Tabelle offen ist, und wartet darauf.*

| English | Deutsch |
| --- | --- |
| `The quick create for contact is open` | `Die Schnellerfassung für Kontakt ist geöffnet` |

### record.saveFails

Tries to save and expects that saving is refused, e.g. by a required field or a validation. Optionally checks the error message.

*Versucht zu speichern und erwartet, dass das Speichern abgelehnt wird. Prüft optional die Fehlermeldung.*

| English | Deutsch |
| --- | --- |
| `Saving fails` | `Speichern schlägt fehl` |
| `Saving fails with "Account Name"` | `Speichern schlägt mit "Firmenname" fehl` |

### checks.dialog

Checks whether a dialog is open, and optionally what it says.

*Prüft, ob ein Dialog geöffnet ist und was er anzeigt.*

| English | Deutsch |
| --- | --- |
| `The dialog says "Do you want to delete this record?"` | `Der Dialog meldet "Möchten Sie diesen Datensatz löschen?"` |
| `A dialog is open` | `Ein Dialog ist geöffnet` |
| `No dialog is open` | `Es ist kein Dialog geöffnet` |

### checks.notification

Checks whether an error, warning or other notification is shown: above the form, at a field, for the whole app, as a toast, or as the error dialog of a plug-in.

*Prüft, ob eine Fehlermeldung, Warnung oder andere Benachrichtigung angezeigt wird: über dem Formular, an einem Feld, für die App, als Toast oder als Fehlerdialog eines Plug-ins.*

| English | Deutsch |
| --- | --- |
| `The notification "Credit limit exceeded" is shown` | `Die Benachrichtigung "Kreditlimit überschritten" wird angezeigt` |
| `An error with the text "refused" is shown` | `Ein Fehler mit dem Text "abgelehnt" wird angezeigt` |
| `Main Phone shows the error "Invalid number"` | `Haupttelefon zeigt den Fehler "Ungültige Nummer"` |
| `No notification is shown` | `Es wird keine Benachrichtigung angezeigt` |

### checks.stage

Checks the active stage of the business process flow.

*Prüft die aktive Phase des Geschäftsprozessflusses.*

| English | Deutsch |
| --- | --- |
| `The active stage is "Qualify"` | `Die aktive Phase ist "Qualifizieren"` |

### checks.loadTime

Loads the open record or list again and checks how long it takes until D365 is idle.

*Lädt den offenen Datensatz oder die Liste neu und prüft, wie lange es dauert, bis D365 fertig ist.*

| English | Deutsch |
| --- | --- |
| `The form loads within 5 seconds` | `Das Formular lädt in weniger als 5 Sekunden` |

### checks.accessibility

Checks the form or the page with axe for accessibility problems. With "serious" or "critical" only problems of this impact or above count, which helps as D365 has some of its own. Needs the package axe-core.

*Prüft das Formular oder die Seite mit axe auf Barrierefreiheit. Mit "schwerwiegenden" oder "kritischen" zählen nur Probleme ab dieser Stufe. Braucht das Paket axe-core.*

| English | Deutsch |
| --- | --- |
| `The form has no critical accessibility violations` | `Das Formular hat keine kritischen Probleme mit der Barrierefreiheit` |
| `The page has no accessibility violations` | `Die Seite hat keine Probleme mit der Barrierefreiheit` |

### checks.looksLike

Compares the form or the page with a picture. The first run takes it, and later runs fail if more than 1% differs. Use records with fixed values, as dates and names are part of the picture.

*Vergleicht das Formular oder die Seite mit einem Bild. Der erste Lauf nimmt es auf, spätere schlagen fehl, wenn mehr als 1 % abweicht.*

| English | Deutsch |
| --- | --- |
| `The form looks like "new account"` | `Das Formular sieht aus wie "neue Firma"` |
| `The page looks like "dashboard" with a tolerance of 5%` | `Die Seite sieht aus wie "Dashboard" mit einer Toleranz von 5%` |

### checks.timeline

Checks whether an entry of the timeline contains a text. Only the entries which are loaded count, the latest ones.

*Prüft, ob die Zeitachse einen Eintrag enthält.*

| English | Deutsch |
| --- | --- |
| `The timeline contains "Called back"` | `Die Zeitachse enthält "Zurückgerufen"` |

### checks.lookupOffers

Checks which records a lookup offers, e.g. because it is filtered. The lookup has to be empty.

*Prüft, welche Datensätze ein Nachschlagefeld anbietet.*

| English | Deutsch |
| --- | --- |
| `The lookup Primary Contact offers "Jane Doe"` | `Das Nachschlagefeld Primärer Kontakt bietet "Jane Doe" an` |
| `The lookup Primary Contact does not offer "Contoso"` | `Das Nachschlagefeld Primärer Kontakt bietet "Contoso" nicht an` |

### checks.cell

Checks the text of a cell in the list, exactly as it is shown. Counting starts at 1.

*Prüft den Wert einer Zelle der Liste.*

| English | Deutsch |
| --- | --- |
| `The column Main Phone of row 1 is "555-0100"` | `Die Spalte Haupttelefon der Zeile 1 ist "555-0100"` |

### checks.listContains

Checks whether the list shows a text in any cell. Only the rows which fit on screen count, so search for the record first in long lists.

*Prüft, ob die Liste einen Text enthält.*

| English | Deutsch |
| --- | --- |
| `The list contains "Contoso"` | `Die Liste enthält "Contoso"` |
| `The list does not contain "Fabrikam"` | `Die Liste enthält "Fabrikam" nicht` |

### checks.quickView

Checks the value of a field in a quick view, found by its name or label.

*Prüft ein Feld einer Schnellansicht.*

| English | Deutsch |
| --- | --- |
| `Email of the quick view "Contact Card" is "jane.doe@example.com"` | `E-Mail der Schnellansicht "Kontaktkarte" ist "jane.doe@example.com"` |

### checks.recordSaved

Checks whether the record is saved, i.e. it exists and has no unsaved changes.

*Prüft, ob der Datensatz gespeichert ist oder nicht gespeicherte Änderungen hat.*

| English | Deutsch |
| --- | --- |
| `The record is saved` | `Der Datensatz ist gespeichert` |
| `The form has unsaved changes` | `Das Formular hat nicht gespeicherte Änderungen` |

### checks.listCount

Checks how many records the list shows which is currently open.

*Prüft die Anzahl der Datensätze der Liste.*

| English | Deutsch |
| --- | --- |
| `The list shows at least 3 records` | `Die Liste zeigt mindestens 3 Datensätze` |

### checks.subgridCount

Checks how many records a subgrid contains.

*Prüft die Anzahl der Datensätze eines Unterrasters.*

| English | Deutsch |
| --- | --- |
| `The subgrid Contacts has 2 records` | `Das Unterraster Kontakte hat 2 Datensätze` |
| `Contacts has at least 1 record` | `Kontakte hat mindestens 1 Datensatz` |
| `The subgrid Opportunities is empty` | `Das Unterraster Verkaufschancen ist leer` |

### checks.tabState

Checks whether a tab is visible, hidden, expanded or collapsed.

*Prüft, ob eine Registerkarte sichtbar, ausgeblendet, erweitert oder reduziert ist.*

| English | Deutsch |
| --- | --- |
| `The tab Administration is hidden` | `Die Registerkarte Verwaltung ist ausgeblendet` |
| `The Details tab is visible` | `Die Registerkarte Details ist sichtbar` |

### checks.sectionState

Checks whether a section is visible or hidden.

*Prüft, ob ein Abschnitt sichtbar oder ausgeblendet ist.*

| English | Deutsch |
| --- | --- |
| `The section "Partner Details" is hidden` | `Der Abschnitt "Partnerdetails" ist ausgeblendet` |
| `The section Billing of tab Details is visible` | `Der Abschnitt Abrechnung der Registerkarte Details ist sichtbar` |

### checks.buttonState

Checks whether a command bar button is available.

*Prüft, ob eine Schaltfläche sichtbar ist.*

| English | Deutsch |
| --- | --- |
| `The button "Deactivate" is visible` | `Die Schaltfläche "Deaktivieren" ist sichtbar` |
| `The button "Activate" is not visible` | `Die Schaltfläche "Aktivieren" ist nicht sichtbar` |

### checks.options

Checks whether a choice field offers certain options.

*Prüft die Optionen eines Auswahlfeldes.*

| English | Deutsch |
| --- | --- |
| `Shipping Method has the options "DHL", "FedEx"` | `Versandart hat die Optionen "DHL", "FedEx"` |
| `Shipping Method does not have the option "UPS"` | `Versandart hat die Option "UPS" nicht` |

### checks.fieldState

Checks the state of a field: visible, hidden, locked, editable, required, recommended, optional, empty or filled.

*Prüft den Zustand eines Feldes: sichtbar, ausgeblendet, gesperrt, bearbeitbar, erforderlich, empfohlen, optional, leer oder ausgefüllt.*

| English | Deutsch |
| --- | --- |
| `Credit Limit is locked` | `Kreditlimit ist gesperrt` |
| `Credit Limit is required` | `Kreditlimit ist erforderlich` |
| `Main Phone is empty` | `Haupttelefon ist leer` |
| `Check that Credit Limit is not visible` | `Prüfe, dass Kreditlimit nicht sichtbar ist` |

### checks.compare

Compares a number or date field with a value.

*Vergleicht eine Zahl oder ein Datum.*

| English | Deutsch |
| --- | --- |
| `Credit Limit is greater than 1000` | `Kreditlimit ist größer als 1000` |
| `Last On Hold Time is on or before today` | `Letzte Sperrzeit ist kleiner oder gleich heute` |

### checks.text

Checks whether the text of a field contains, starts with or ends with a text. Ignores case.

*Prüft, ob der Wert eines Feldes einen Text enthält, damit beginnt oder endet.*

| English | Deutsch |
| --- | --- |
| `Description contains "credit"` | `Beschreibung enthält "Kredit"` |
| `Account Name starts with "Con"` | `Firmenname beginnt mit "Con"` |

### checks.value

Checks the value of a field. Options are compared by their label, lookups by the name of the record, dates by day. The check waits a few seconds for the value to show up.

*Prüft den Wert eines Feldes. Optionen werden über die Bezeichnung, Nachschlagefelder über den Datensatznamen und Datumswerte taggenau verglichen.*

| English | Deutsch |
| --- | --- |
| `Account Name is "Contoso"` | `Firmenname ist "Contoso"` |
| `Check that Relationship Type is "Customer"` | `Prüfe, dass Beziehungstyp "Kunde" ist` |
| `Credit Limit should be 50000` | `Kreditlimit sollte 50000 sein` |
| `Primary Contact is not "John Smith"` | `Primärer Kontakt ist nicht "John Smith"` |

## Test data / Testdaten

### data.create

Creates a record directly via Web API, which is much faster than the UI. Ideal for preparing test data. Columns are logical names. Add "as <name>" to use the record later as {{name}}.

*Legt einen Datensatz direkt über die Web API an, was viel schneller ist als über die Oberfläche. Die Spalten sind logische Namen. Mit „als <name>“ lässt er sich später als {{name}} verwenden.*

| English | Deutsch |
| --- | --- |
| `Create an account via API as customer` | `Erstelle eine Firma über die API als Kunde` |

Needs a table or a nested list below it.

### data.prepare

Creates a record with related records via Web API. They are named after {{random}}, their table and a number: "{{random}} account", "{{random}} contact 1". Columns of the first record can be given below the step.

*Legt über die Web-API einen Datensatz mit zugehörigen Datensätzen an. Sie heißen nach {{random}}, ihrer Tabelle und einer Nummer: "{{random}} account", "{{random}} contact 1". Spalten des ersten Datensatzes können unter dem Schritt stehen.*

| English | Deutsch |
| --- | --- |
| `Prepare an account with 3 contacts and an opportunity as customer` | `Bereite eine Firma mit 3 Kontakten und einer Verkaufschance als Kunde vor` |

### data.update

Changes columns of a remembered record via Web API, e.g. to do what another system or user would do. Columns are logical names. A form which is open does not show the change before it is refreshed.

*Ändert Spalten eines gemerkten Datensatzes über die Web API. Die Spalten sind logische Namen. Ein offenes Formular zeigt die Änderung erst nach dem Aktualisieren.*

| English | Deutsch |
| --- | --- |
| `Update {{customer}} via API` | `Aktualisiere {{kunde}} über die API` |

Needs a table or a nested list below it.

### data.check

Checks columns of a remembered record via Web API, also those which are not on a form. Columns are logical names. Nothing or "empty" as value means that the column has none. Choices can be given by label or number.

*Prüft Spalten eines gemerkten Datensatzes über die Web API, auch wenn sie auf keinem Formular sind. Kein Wert oder „leer“ bedeutet, dass die Spalte leer ist.*

| English | Deutsch |
| --- | --- |
| `Check {{customer}} via API` | `Prüfe {{kunde}} über die API` |

Needs a table or a nested list below it.

### data.link

Links two remembered records of a many-to-many relationship via Web API, by the name of the relationship.

*Verknüpft zwei gemerkte Datensätze einer n:n-Beziehung über die Web API, mit dem Namen der Beziehung.*

| English | Deutsch |
| --- | --- |
| `Link {{account}} with {{lead}} through accountleads_association` | `Verknüpfe {{firma}} mit {{lead}} über accountleads_association` |

### data.cleanup

Deletes all records which the scenario created, via API or by saving a form, the last one first. Ideal as cleanup.

*Löscht alle Datensätze, die das Szenario über die API oder in einem Formular angelegt hat, den letzten zuerst. Ideal zum Aufräumen.*

| English | Deutsch |
| --- | --- |
| `Delete all test data` | `Lösche alle Testdaten` |

### data.delete

Deletes a remembered record via Web API. Ideal for cleaning up. Does not fail if the record is already gone.

*Löscht einen gemerkten Datensatz über die Web API. Schlägt nicht fehl, wenn er schon weg ist.*

| English | Deutsch |
| --- | --- |
| `Delete {{customer}} via API` | `Lösche {{kunde}} über die API` |

## Dialogs, screen, websites and custom pages / Dialoge, Bildschirm, Websites und benutzerdefinierte Seiten

### website.openPage

Opens a custom page of the current app, by its name. Sentences starting with "On the custom page" act on it.

*Öffnet eine benutzerdefinierte Seite der aktuellen App über ihren Namen.*

| English | Deutsch |
| --- | --- |
| `Open the custom page "Overview"` | `Öffne die benutzerdefinierte Seite "Übersicht"` |

### website.signIn

Signs in to the Power Pages site with a local account. User and password come from D365_UI_TEST_PORTAL_USERNAME and D365_UI_TEST_PORTAL_PASSWORD, for "as Partner" with _PARTNER at the end. Use one user per web role.

*Meldet sich mit einem lokalen Konto bei der Power-Pages-Website an. Benutzer und Kennwort stehen in D365_UI_TEST_PORTAL_USERNAME und D365_UI_TEST_PORTAL_PASSWORD, für „als Partner“ mit _PARTNER am Ende.*

| English | Deutsch |
| --- | --- |
| `Sign in to the website` | `Melde dich bei der Website an` |
| `Sign in to the website as Partner` | `Melde dich bei der Website als Partner an` |

### website.open

Opens the Power Pages site of the configuration, one of its pages by path, or any address. It stays open next to D365 until the scenario ends.

*Öffnet die Power-Pages-Website der Konfiguration, eine ihrer Seiten oder eine beliebige Adresse. Sie bleibt bis zum Ende des Szenarios neben D365 offen.*

| English | Deutsch |
| --- | --- |
| `Open the website` | `Öffne die Website` |
| `Open the website "/support"` | `Öffne die Website "/support"` |

### website.shows

Checks whether the website, custom page, dialog or anything else on the screen shows a text.

*Prüft, ob die Website oder benutzerdefinierte Seite einen Text zeigt.*

| English | Deutsch |
| --- | --- |
| `On the website, "Thank you" is shown` | `Auf der Website, "Danke" wird angezeigt` |
| `On the custom page, "Error" is not shown` | `Auf der benutzerdefinierten Seite, "Fehler" wird nicht angezeigt` |
| `"Send" is shown in the dialog` | `"Senden" wird angezeigt im Dialog` |
| `The page contains "Approved"` | `Die Seite enthält "Genehmigt"` |

### website.upload

Uploads a file with a button or field of the website, custom page, dialog or screen. The path of the file starts at the folder of the tests.

*Lädt eine Datei mit einer Schaltfläche oder einem Feld der Website, der benutzerdefinierten Seite, des Dialogs oder des Bildschirms hoch. Der Pfad der Datei beginnt im Ordner der Tests.*

| English | Deutsch |
| --- | --- |
| `In the dialog, upload "files/offer.pdf" with "Choose file"` | `Im Dialog, lade "dateien/angebot.pdf" mit "Datei auswählen" hoch` |

### website.click

Clicks a button, link or text on the website or custom page, in the dialog or anywhere on the screen, also inside of web resources. Controls of custom pages are also found by their name in Power Apps Studio.

*Klickt auf eine Schaltfläche, einen Link oder Text der Website oder benutzerdefinierten Seite.*

| English | Deutsch |
| --- | --- |
| `On the website, click "Submit"` | `Auf der Website, klicke auf "Senden"` |
| `On the custom page, click "IconButton_Accept1"` | `Auf der benutzerdefinierten Seite, klicke auf "IconButton_Accept1"` |
| `Click "Send" in the dialog` | `Klicke auf "Senden" im Dialog` |
| `On the screen, click "Calculate"` | `Auf dem Bildschirm, klicke auf "Berechnen"` |

### website.set

Fills in a field of the website, custom page, dialog or screen: text, list or check box.

*Füllt ein Feld der Website oder benutzerdefinierten Seite aus: Text, Liste oder Kontrollkästchen.*

| English | Deutsch |
| --- | --- |
| `On the website, set "Email" to "jane@example.com"` | `Auf der Website, setze "E-Mail" auf "anna@example.com"` |
| `On the custom page, enter "Contoso" in "Account Name"` | `Auf der benutzerdefinierten Seite, gib "Contoso" in "Name" ein` |
| `In the dialog, set "Reason" to "Too expensive"` | `Im Dialog, setze "Grund" auf "Zu teuer"` |

### website.hasValue

Checks the value of a field of the website, custom page, dialog or screen.

*Prüft den Wert eines Feldes der Website oder benutzerdefinierten Seite.*

| English | Deutsch |
| --- | --- |
| `On the website, "Country" is "Spain"` | `Auf der Website, "Land" ist "Spanien"` |

## Variables, waiting and screenshots / Variablen, Warten und Screenshots

### variables.define

Defines a variable which can be used in later steps as {{name}}.

*Definiert eine Variable, die in späteren Schritten als {{name}} verwendet werden kann.*

| English | Deutsch |
| --- | --- |
| `Define variable company as "Contoso {{random}}"` | `Definiere die Variable firma als "Contoso {{random}}"` |

### variables.rememberRecord

Remembers the record which is currently open, or which a quick create form just saved, for opening it again, using it in lookups or deleting it during cleanup.

*Merkt sich den gerade geöffneten Datensatz, um ihn wieder zu öffnen, in Nachschlagefeldern zu verwenden oder zu löschen.*

| English | Deutsch |
| --- | --- |
| `Remember the record as customer` | `Merke dir den Datensatz als Kunde` |

### variables.rememberValue

Remembers the current value of a field as variable.

*Merkt sich den aktuellen Wert eines Feldes als Variable.*

| English | Deutsch |
| --- | --- |
| `Remember the value of Account Name as company` | `Merke dir den Wert von Firmenname als Firma` |

### other.screenshot

Takes a screenshot of the whole page.

*Macht einen Screenshot der ganzen Seite.*

| English | Deutsch |
| --- | --- |
| `Take a screenshot` | `Mache einen Screenshot` |
| `Take a screenshot as "account-saved"` | `Mache einen Screenshot als "firma-gespeichert"` |

### wait.time

Waits for a fixed time. Rarely needed, as every step already waits until D365 is idle.

*Wartet eine feste Zeit. Selten nötig, da jeder Schritt bereits wartet, bis D365 nichts mehr zu tun hat.*

| English | Deutsch |
| --- | --- |
| `Wait 2 seconds` | `Warte 2 Sekunden` |

### wait.idle

Waits until D365 has finished all pending work.

*Wartet, bis D365 alle ausstehenden Arbeiten erledigt hat.*

| English | Deutsch |
| --- | --- |
| `Wait until the form is ready` | `Warte, bis das Formular bereit ist` |

### wait.until

Waits until a check holds, e.g. for flows, workflows and asynchronous plug-ins. Any sentence of the category checks can be used. The form or list is loaded again between the attempts, unless the form has unsaved changes. Waits up to one minute if no time is given.

*Wartet, bis eine Prüfung zutrifft, z. B. bei Flows, Workflows und asynchronen Plug-ins. Ohne Zeitangabe bis zu einer Minute.*

| English | Deutsch |
| --- | --- |
| `Wait until Status is "Approved" (up to 2 minutes)` | `Warte, bis Status "Genehmigt" ist (bis zu 2 Minuten)` |
| `Wait until the subgrid Contacts has 2 records` | `Warte, bis das Unterraster Kontakte 2 Datensätze hat` |

## Variables

Always available: `{{today}}`, `{{tomorrow}}`, `{{yesterday}}`, `{{now}}`, `{{random}}`, `{{timestamp}}`, `{{guid}}`, `{{env.NAME}}`, `{{hoy}}`, `{{mañana}}`, `{{ayer}}`, `{{ahora}}`, `{{aleatorio}}`

