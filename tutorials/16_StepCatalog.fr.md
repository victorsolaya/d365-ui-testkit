# Step catalog (French)

<!-- Generated with "npm run docs:steps". Do not edit by hand. -->

All sentences which are understood out of the box, in English and French. Case and accents do not matter, articles (the, a, el, la, un, una) are optional and so are
the Gherkin keywords (Given, When, Then, And, Dado, Cuando, Entonces, Y) and the subject (I, the user, el usuario) in front of a sentence.
Most sentences accept several wordings, the examples show the most common ones. Run `npx d365-test steps` for seeing this list in the terminal.
Write `language: fr` into the front matter of the file, so that these sentences are tried first.

## Navigation / Navigation

### users.switch

Continues as another test user, whose session was saved with: npx d365-test login --as Salesperson. Each user keeps the page they were on, so approvals can go back and forth. Every scenario starts as the default user.

*Continue en tant qu'un autre utilisateur de test, dont la session a été enregistrée avec : npx d365-test login --as Vendeur. Chaque utilisateur conserve la page où il se trouvait, ce qui permet les allers-retours d'approbation. Chaque scénario démarre avec l'utilisateur par défaut.*

| English | Français |
| --- | --- |
| `As Salesperson` | `En tant que Vendeur` |
| `Continue as "Sales Manager"` | `Continuer en tant que "Directeur commercial"` |

### navigation.openApp

Opens a model-driven app by its name, unique name or id.

*Ouvre une application pilotée par modèle par son nom, son nom unique ou son id.*

| English | Français |
| --- | --- |
| `Open the app "Sales Hub"` | `Ouvrir l'application "Centre des ventes"` |

### navigation.quickCreate

Opens the quick create form of a table.

*Ouvre le formulaire de création rapide d'une table.*

| English | Français |
| --- | --- |
| `Open the quick create for contact` | `Ouvrir la création rapide de contact` |

### navigation.cancelQuickCreate

Closes the quick create form without saving it, and discards what was entered.

*Ferme la création rapide sans enregistrer et abandonne la saisie.*

| English | Français |
| --- | --- |
| `Cancel the quick create` | `Annuler la création rapide` |

### navigation.openRememberedRecord

Opens a record which was remembered or created before.

*Ouvre un enregistrement mémorisé ou créé précédemment.*

| English | Français |
| --- | --- |
| `Open the record {{customer}}` | `Ouvrir l'enregistrement {{client}}` |

### navigation.openView

Switches the view of the list, or opens the list of a table with a view.

*Change la vue de la liste, ou ouvre la liste d'une table avec une vue.*

| English | Français |
| --- | --- |
| `Switch to the view "Active Accounts"` | `Passer à la vue "Comptes actifs"` |
| `Open the view "Active Accounts" of accounts` | `Ouvrir la vue "Comptes actifs" des comptes` |

### grid.search

Searches the list by keyword, with the search box above it.

*Recherche dans la liste par mot clé, avec la zone de recherche située au-dessus.*

| English | Français |
| --- | --- |
| `Search for "Contoso" in the list` | `Rechercher "Contoso" dans la liste` |

### grid.sort

Sorts the list by a column.

*Trie la liste par une colonne.*

| English | Français |
| --- | --- |
| `Sort the list by Account Name` | `Trier la liste par Nom du compte` |
| `Sort the list by Account Name descending` | `Trier la liste par Nom du compte par ordre décroissant` |

### grid.clearFilter

Removes the filter of a column of the list.

*Retire le filtre d'une colonne de la liste.*

| English | Français |
| --- | --- |
| `Clear the filter of Account Name` | `Effacer le filtre de Nom du compte` |

### grid.filter

Filters the list by a column with the menu of its header: is, is not, contains, starts with, ends with, with data, without data, greater than, less than, since and until. Choices accept several values.

*Filtre la liste sur une colonne avec le menu de son en-tête : est, n'est pas, contient, commence par, se termine par, avec des données, sans données, supérieur à, inférieur à, depuis et jusqu'à. Les choix acceptent plusieurs valeurs.*

| English | Français |
| --- | --- |
| `Filter the list by City containing "Madrid"` | `Filtrer la liste par Ville qui contient "Madrid"` |
| `Filter the list by Priority is "High", "Normal"` | `Filtrer la liste par Priorité égale à "Élevée", "Normale"` |
| `Filter the list by Due Date since today` | `Filtrer la liste par Date d'échéance depuis aujourd'hui` |
| `Filter the list by Main Phone without data` | `Filtrer la liste par Téléphone principal sans données` |

### grid.selectRecords

Selects all or several records of the list, for running a command on them with the next step. Counting starts at 1.

*Sélectionne tous les enregistrements de la liste ou plusieurs d'entre eux, pour y exécuter une commande à l'étape suivante. La numérotation commence à 1.*

| English | Français |
| --- | --- |
| `Select records 1, 2 and 3 of the list` | `Sélectionner les enregistrements 1, 2 et 3 de la liste` |
| `Select all records` | `Sélectionner tous les enregistrements` |

### grid.openRecord

Opens a record of the list which is currently shown. Counting starts at 1.

*Ouvre un enregistrement de la liste affichée. La numérotation commence à 1.*

| English | Français |
| --- | --- |
| `Open record 1 of the list` | `Ouvrir l'enregistrement 1 de la liste` |
| `Open the first record` | `Ouvrir le premier enregistrement` |

### grid.selectRecord

Selects a record of the list which is currently shown. Counting starts at 1.

*Sélectionne un enregistrement de la liste affichée. La numérotation commence à 1.*

| English | Français |
| --- | --- |
| `Select record 2 of the list` | `Sélectionner l'enregistrement 2 de la liste` |

### navigation.openList

Opens the list of records of a table.

*Ouvre la liste des enregistrements d'une table.*

| English | Français |
| --- | --- |
| `Open the list of accounts` | `Ouvrir la liste des comptes` |
| `Show all accounts` | `Afficher tous les comptes` |

### navigation.openTab

Opens a tab of the form, by label or name.

*Ouvre un onglet du formulaire, par son libellé ou son nom.*

| English | Français |
| --- | --- |
| `Open the tab Details` | `Ouvrir l'onglet Détails` |
| `Go to the Details tab` | `Aller à l'onglet Détails` |

### navigation.newRecord

Opens the form for creating a new record. Tables can be named by logical name or display name.

*Ouvre le formulaire de création d'un nouvel enregistrement. Les tables peuvent être désignées par leur nom logique ou leur nom complet.*

| English | Français |
| --- | --- |
| `Create a new account` | `Créer un nouveau compte` |
| `Open a new contact form` | `Ouvrir un nouveau contact` |

### navigation.switchForm

Switches to another form of the table, by its label or id.

*Passe à un autre formulaire de la table, par son libellé ou son id.*

| English | Français |
| --- | --- |
| `Switch to the form "Account for Interactive experience"` | `Passer au formulaire "Compte pour l'expérience interactive"` |

### navigation.openRecord

Opens an existing record by its name (has to be unique), its id or a remembered record.

*Ouvre un enregistrement existant par son nom (qui doit être unique), son id ou un enregistrement mémorisé.*

| English | Français |
| --- | --- |
| `Open the account "Contoso"` | `Ouvrir le compte "Contoso"` |
| `Open the contact named "Jane Doe"` | `Ouvrir le contact nommé "Jane Doe"` |

## Fields / Champs

### fields.fill

Sets several fields at once. Needs a table (or a nested list) below it with one row per field: field and value.

*Renseigne plusieurs champs à la fois. Nécessite en dessous un tableau (ou une liste imbriquée) avec une ligne par champ : champ et valeur.*

| English | Français |
| --- | --- |
| `Fill in the form` | `Remplir le formulaire` |

Needs a table or a nested list below it.

### fields.pickAdvanced

Searches a record with the advanced lookup, the dialog behind the link below the results of a lookup.

*Recherche un enregistrement avec la recherche avancée, la boîte de dialogue du lien situé sous les résultats d'un champ de recherche.*

| English | Français |
| --- | --- |
| `Search for "Jane" in the advanced lookup of Primary Contact and select "Jane Doe"` | `Rechercher "Jane" dans la recherche avancée de Contact principal et sélectionner "Jane Doe"` |

### fields.pick

Types into a lookup and picks one of the records which it offers. Unlike setting the field, this respects the filters of the lookup.

*Saisit dans un champ de recherche et choisit l'un des enregistrements proposés. Contrairement à la définition du champ, les filtres de la recherche sont respectés.*

| English | Français |
| --- | --- |
| `Search for "Jane" in Primary Contact and select "Jane Doe"` | `Rechercher "Jane" dans Contact principal et sélectionner "Jane Doe"` |

### fields.clear

Clears the value of a field.

*Vide la valeur d'un champ.*

| English | Français |
| --- | --- |
| `Clear Main Phone` | `Vider Téléphone principal` |

### fields.set

Sets a field, found by its label or logical name. Works like a user: hidden or locked fields make it fail. Options are set by their label, lookups by the name of the record, dates as 2026-12-31, 31/12/2026, today, tomorrow or today + 7 days. Use empty for clearing.

*Définit un champ, trouvé par son libellé ou son nom logique. Fonctionne comme un utilisateur : les champs masqués ou verrouillés le font échouer. Les options sont indiquées par leur libellé, les recherches par le nom de l'enregistrement et les dates comme 2026-12-31, 31/12/2026, aujourd'hui, demain ou aujourd'hui + 7 jours. Utilisez vide pour effacer.*

| English | Français |
| --- | --- |
| `Set Account Name to "Contoso"` | `Définir Nom du compte sur "Contoso"` |
| `Enter "Contoso" in Account Name` | `Saisir "Contoso" dans Nom du compte` |
| `Select "Customer" in Relationship Type` | `Sélectionner "Client" dans Type de relation` |
| `Set Credit Limit to 50000` | `Mettre Limite de crédit à 50000` |
| `Set Primary Contact to "Jane Doe"` | `Définir Contact principal sur "Jane Doe"` |

## Record / Enregistrement

### process.move

Moves the business process flow to the next or previous stage, or finishes it. The record has to be saved.

*Fait passer le flux de processus d'entreprise à l'étape suivante ou précédente, ou le termine. L'enregistrement doit être enregistré.*

| English | Français |
| --- | --- |
| `Move to the next stage` | `Passer à l'étape suivante` |
| `Go back to the previous stage` | `Revenir à l'étape précédente` |
| `Finish the process` | `Terminer le processus` |

### process.moveTo

Moves the business process flow forward or back until a stage is active. The record has to be saved, and the required steps in between need values.

*Avance ou recule dans le flux de processus d'entreprise jusqu'à ce qu'une étape soit active. L'enregistrement doit être enregistré.*

| English | Français |
| --- | --- |
| `Move to the stage "Propose"` | `Passer à l'étape "Proposer"` |

### process.switch

Switches the record to another business process flow.

*Change de flux de processus d'entreprise.*

| English | Français |
| --- | --- |
| `Switch to the process "Fast Track"` | `Passer au processus "Voie rapide"` |

### record.save

Saves the record. Duplicate warnings make it fail, unless you ask to ignore them.

*Enregistre l'enregistrement. Les avertissements de doublons le font échouer, sauf si vous demandez de les ignorer.*

| English | Français |
| --- | --- |
| `Save` | `Enregistrer` |
| `Save the record` | `Enregistrer l'enregistrement` |
| `Save the record ignoring duplicates` | `Enregistrer l'enregistrement en ignorant les doublons` |

### record.delete

Deletes the record which is open, using the delete button and confirming the dialog.

*Supprime l'enregistrement ouvert, avec le bouton de suppression et la confirmation de la boîte de dialogue.*

| English | Français |
| --- | --- |
| `Delete the record` | `Supprimer l'enregistrement` |

### record.deactivate

Deactivates the record which is open.

*Désactive l'enregistrement ouvert.*

| English | Français |
| --- | --- |
| `Deactivate the record` | `Désactiver l'enregistrement` |

### record.activate

Activates the record which is open.

*Active l'enregistrement ouvert.*

| English | Français |
| --- | --- |
| `Activate the record` | `Activer l'enregistrement` |

### timeline.add

Adds a note, a task or a phone call to the timeline of the record. It is created through the Web API. The record has to be saved.

*Ajoute une note, une tâche ou un appel téléphonique à la chronologie de l'enregistrement. Il est créé par la Web API. L'enregistrement doit être enregistré.*

| English | Français |
| --- | --- |
| `Add a note "Called back"` | `Ajouter une note "Rappelé"` |
| `Add a task "Send the offer" to the timeline` | `Ajouter une tâche "Envoyer l'offre" à la chronologie` |
| `Add a phone call "First contact"` | `Ajouter un appel téléphonique "Premier contact"` |

### record.refresh

Reloads the data of the form without saving.

*Recharge les données du formulaire sans enregistrer.*

| English | Français |
| --- | --- |
| `Refresh the form` | `Actualiser le formulaire` |

## Buttons and dialogs / Boutons et boîtes de dialogue

### dialog.closeHints

Closes hints on new features and other messages of Microsoft which cover the app. Waits some seconds for them, and does nothing if there are none.

*Ferme les nouveautés et autres messages de Microsoft qui couvrent l'application. Les attend quelques secondes et ne fait rien s'il n'y en a pas.*

| English | Français |
| --- | --- |
| `Close the messages of Microsoft` | `Fermer les messages de Microsoft` |

### keys.press

Presses a key or a combination such as Control+S, wherever the cursor is.

*Appuie sur une touche ou une combinaison comme Ctrl+S, là où se trouve le curseur.*

| English | Français |
| --- | --- |
| `Press the key Enter` | `Appuyer sur la touche Entrée` |

### dialog.confirm

Confirms the dialog which is currently open (OK / Yes).

*Confirme la boîte de dialogue ouverte (OK / Oui).*

| English | Français |
| --- | --- |
| `Confirm the dialog` | `Confirmer la boîte de dialogue` |

### dialog.cancel

Cancels the dialog which is currently open.

*Annule la boîte de dialogue ouverte.*

| English | Français |
| --- | --- |
| `Cancel the dialog` | `Annuler la boîte de dialogue` |

### buttons.click

Clicks a command bar button by its label. Buttons inside of the "more commands" menu are found as well.

*Clique sur un bouton de la barre de commandes par son libellé. Trouve aussi les boutons du menu "plus de commandes".*

| English | Français |
| --- | --- |
| `Click the button "Check Credit"` | `Cliquer sur le bouton "Vérifier le crédit"` |
| `Click on Refresh` | `Cliquer sur Actualiser` |

## Subgrids / Sous-grilles

### subgrid.openRecord

Opens a record of a subgrid. Counting starts at 1.

*Ouvre un enregistrement d'une sous-grille. La numérotation commence à 1.*

| English | Français |
| --- | --- |
| `Open record 1 of the subgrid Contacts` | `Ouvrir l'enregistrement 1 de la sous-grille Contacts` |
| `Open the first record of Contacts` | `Ouvrir le premier enregistrement de Contacts` |

### subgrid.newRecord

Clicks the add new button of a subgrid.

*Clique sur le bouton d'ajout d'un enregistrement d'une sous-grille.*

| English | Français |
| --- | --- |
| `Add a new record in the subgrid Contacts` | `Ajouter un nouvel enregistrement dans la sous-grille Contacts` |

### subgrid.refresh

Refreshes a subgrid.

*Actualise une sous-grille.*

| English | Français |
| --- | --- |
| `Refresh the subgrid Contacts` | `Actualiser la sous-grille Contacts` |

## Checks / Vérifications

### data.count

Checks via Web API how many records of a table belong to a remembered record, also if no subgrid shows them. They are found through the usual lookup, such as the customer.

*Vérifie par la Web API combien d'enregistrements d'une table appartiennent à un enregistrement mémorisé.*

| English | Français |
| --- | --- |
| `{{customer}} has 2 contacts via API` | `{{client}} a 2 contacts via l'API` |
| `{{customer}} has no opportunities via API` | `{{client}} n'a aucune opportunité via l'API` |

### checks.quickCreate

Checks whether the quick create form of a table is open, and waits for it. Use it after a button which opens one, or the next steps change the form behind it.

*Vérifie que la création rapide d'une table est ouverte, et l'attend.*

| English | Français |
| --- | --- |
| `The quick create for contact is open` | `La création rapide de contact est ouverte` |

### record.saveFails

Tries to save and expects that saving is refused, e.g. by a required field or a validation. Optionally checks the error message.

*Tente d'enregistrer et attend que l'enregistrement soit refusé, p. ex. à cause d'un champ obligatoire ou d'une validation. Vérifie éventuellement le message d'erreur.*

| English | Français |
| --- | --- |
| `Saving fails` | `L'enregistrement échoue` |
| `Saving fails with "Account Name"` | `L'enregistrement échoue avec "Nom du compte"` |

### checks.dialog

Checks whether a dialog is open, and optionally what it says.

*Vérifie si une boîte de dialogue est ouverte et, éventuellement, ce qu'elle dit.*

| English | Français |
| --- | --- |
| `The dialog says "Do you want to delete this record?"` | `La boîte de dialogue dit "Voulez-vous supprimer cet enregistrement ?"` |
| `A dialog is open` | `Une boîte de dialogue est ouverte` |
| `No dialog is open` | `Aucune boîte de dialogue n'est ouverte` |

### checks.notification

Checks whether an error, warning or other notification is shown: above the form, at a field, for the whole app, as a toast, or as the error dialog of a plug-in.

*Vérifie si une erreur, un avertissement ou une autre notification est affiché : au-dessus du formulaire, sur un champ, pour toute l'application, en toast ou dans la boîte d'erreur d'un plug-in.*

| English | Français |
| --- | --- |
| `The notification "Credit limit exceeded" is shown` | `La notification "Limite de crédit dépassée" est affichée` |
| `An error with the text "refused" is shown` | `Une erreur avec le texte "refusé" s'affiche` |
| `Main Phone shows the error "Invalid number"` | `Téléphone principal affiche l'erreur "Numéro non valide"` |
| `No notification is shown` | `Aucune notification n'est affichée` |

### checks.stage

Checks the active stage of the business process flow.

*Vérifie l'étape active du flux de processus d'entreprise.*

| English | Français |
| --- | --- |
| `The active stage is "Qualify"` | `L'étape active est "Qualifier"` |

### checks.loadTime

Loads the open record or list again and checks how long it takes until D365 is idle.

*Recharge l'enregistrement ou la liste et vérifie le temps nécessaire jusqu'à ce que D365 soit inactif.*

| English | Français |
| --- | --- |
| `The form loads within 5 seconds` | `Le formulaire se charge en moins de 5 secondes` |

### checks.accessibility

Checks the form or the page with axe for accessibility problems. With "serious" or "critical" only problems of this impact or above count, which helps as D365 has some of its own. Needs the package axe-core.

*Vérifie l'accessibilité du formulaire ou de la page avec axe. Avec « graves » ou « critiques », seuls les problèmes de ce niveau ou plus comptent. Nécessite le paquet axe-core.*

| English | Français |
| --- | --- |
| `The form has no critical accessibility violations` | `Le formulaire n'a aucun problème critique d'accessibilité` |
| `The page has no accessibility violations` | `La page n'a aucun problème d'accessibilité` |

### checks.looksLike

Compares the form or the page with a picture. The first run takes it, and later runs fail if more than 1% differs. Use records with fixed values, as dates and names are part of the picture.

*Compare le formulaire ou la page avec une image. La première exécution la prend, les suivantes échouent si plus de 1 % diffère.*

| English | Français |
| --- | --- |
| `The form looks like "new account"` | `Le formulaire ressemble à "nouveau compte"` |
| `The page looks like "dashboard" with a tolerance of 5%` | `La page ressemble à "tableau de bord" avec une tolérance de 5%` |

### checks.timeline

Checks whether an entry of the timeline contains a text. Only the entries which are loaded count, the latest ones.

*Vérifie si une entrée de la chronologie contient un texte. Seules les entrées chargées comptent, c'est-à-dire les plus récentes.*

| English | Français |
| --- | --- |
| `The timeline contains "Called back"` | `La chronologie contient "Rappelé"` |

### checks.lookupOffers

Checks which records a lookup offers, e.g. because it is filtered. The lookup has to be empty.

*Vérifie quels enregistrements propose un champ de recherche, p. ex. parce qu'il est filtré. Le champ doit être vide.*

| English | Français |
| --- | --- |
| `The lookup Primary Contact offers "Jane Doe"` | `La recherche Contact principal propose "Jane Doe"` |
| `The lookup Primary Contact does not offer "Contoso"` | `La recherche Contact principal ne propose pas "Contoso"` |

### checks.cell

Checks the text of a cell in the list, exactly as it is shown. Counting starts at 1.

*Vérifie le texte d'une cellule de la liste, exactement tel qu'il est affiché. La numérotation commence à 1.*

| English | Français |
| --- | --- |
| `The column Main Phone of row 1 is "555-0100"` | `La colonne Téléphone principal de la ligne 1 est "555-0100"` |

### checks.listContains

Checks whether the list shows a text in any cell. Only the rows which fit on screen count, so search for the record first in long lists.

*Vérifie si la liste affiche un texte dans une cellule. Seules les lignes visibles à l'écran comptent ; dans les longues listes, recherchez d'abord l'enregistrement.*

| English | Français |
| --- | --- |
| `The list contains "Contoso"` | `La liste contient "Contoso"` |
| `The list does not contain "Fabrikam"` | `La liste ne contient pas "Fabrikam"` |

### checks.quickView

Checks the value of a field in a quick view, found by its name or label.

*Vérifie la valeur d'un champ d'une vue rapide, trouvée par son nom ou son libellé.*

| English | Français |
| --- | --- |
| `Email of the quick view "Contact Card" is "jane.doe@example.com"` | `L'adresse de messagerie de la vue rapide "Fiche contact" est "jane.doe@example.com"` |

### checks.recordSaved

Checks whether the record is saved, i.e. it exists and has no unsaved changes.

*Vérifie que l'enregistrement est enregistré, c'est-à-dire qu'il existe et n'a pas de modifications non enregistrées.*

| English | Français |
| --- | --- |
| `The record is saved` | `L'enregistrement est enregistré` |
| `The form has unsaved changes` | `Le formulaire a des modifications non enregistrées` |

### checks.listCount

Checks how many records the list shows which is currently open.

*Vérifie combien d'enregistrements affiche la liste ouverte.*

| English | Français |
| --- | --- |
| `The list shows at least 3 records` | `La liste affiche au moins 3 enregistrements` |

### checks.subgridCount

Checks how many records a subgrid contains.

*Vérifie combien d'enregistrements contient une sous-grille.*

| English | Français |
| --- | --- |
| `The subgrid Contacts has 2 records` | `La sous-grille Contacts a 2 enregistrements` |
| `Contacts has at least 1 record` | `Contacts a au moins 1 enregistrement` |
| `The subgrid Opportunities is empty` | `La sous-grille Opportunités est vide` |

### checks.tabState

Checks whether a tab is visible, hidden, expanded or collapsed.

*Vérifie si un onglet est visible, masqué, développé ou réduit.*

| English | Français |
| --- | --- |
| `The tab Administration is hidden` | `L'onglet Administration est masqué` |
| `The Details tab is visible` | `L'onglet Détails est visible` |

### checks.sectionState

Checks whether a section is visible or hidden.

*Vérifie si une section est visible ou masquée.*

| English | Français |
| --- | --- |
| `The section "Partner Details" is hidden` | `La section "Détails du partenaire" est masquée` |
| `The section Billing of tab Details is visible` | `La section Facturation de l'onglet Détails est visible` |

### checks.buttonState

Checks whether a command bar button is available.

*Vérifie si un bouton de la barre de commandes est disponible.*

| English | Français |
| --- | --- |
| `The button "Deactivate" is visible` | `Le bouton "Désactiver" est visible` |
| `The button "Activate" is not visible` | `Le bouton "Activer" n'est pas visible` |

### checks.options

Checks whether a choice field offers certain options.

*Vérifie si un champ de choix propose certaines options.*

| English | Français |
| --- | --- |
| `Shipping Method has the options "DHL", "FedEx"` | `Mode de livraison a les options "DHL", "FedEx"` |
| `Shipping Method does not have the option "UPS"` | `Mode de livraison n'a pas l'option "UPS"` |

### checks.fieldState

Checks the state of a field: visible, hidden, locked, editable, required, recommended, optional, empty or filled.

*Vérifie l'état d'un champ : visible, masqué, verrouillé, modifiable, obligatoire, recommandé, facultatif, vide ou rempli.*

| English | Français |
| --- | --- |
| `Credit Limit is locked` | `Limite de crédit est verrouillée` |
| `Credit Limit is required` | `Limite de crédit est obligatoire` |
| `Main Phone is empty` | `Téléphone principal est vide` |
| `Check that Credit Limit is not visible` | `Vérifier que Limite de crédit n'est pas visible` |

### checks.compare

Compares a number or date field with a value.

*Compare un champ numérique ou de date avec une valeur.*

| English | Français |
| --- | --- |
| `Credit Limit is greater than 1000` | `Limite de crédit est supérieure à 1000` |
| `Last On Hold Time is on or before today` | `Heure de la dernière mise en attente est inférieure ou égale à aujourd'hui` |

### checks.text

Checks whether the text of a field contains, starts with or ends with a text. Ignores case.

*Vérifie si le texte d'un champ contient, commence par ou se termine par un texte. Ne tient pas compte de la casse.*

| English | Français |
| --- | --- |
| `Description contains "credit"` | `Description contient "crédit"` |
| `Account Name starts with "Con"` | `Nom du compte commence par "Con"` |

### checks.value

Checks the value of a field. Options are compared by their label, lookups by the name of the record, dates by day. The check waits a few seconds for the value to show up.

*Vérifie la valeur d'un champ. Les options sont comparées par leur libellé, les recherches par le nom de l'enregistrement et les dates au jour près. La vérification attend quelques secondes que la valeur apparaisse.*

| English | Français |
| --- | --- |
| `Account Name is "Contoso"` | `Nom du compte est "Contoso"` |
| `Check that Relationship Type is "Customer"` | `Vérifier que Type de relation est "Client"` |
| `Credit Limit should be 50000` | `Limite de crédit doit être 50000` |
| `Primary Contact is not "John Smith"` | `Contact principal n'est pas "John Smith"` |

## Test data / Données de test

### data.create

Creates a record directly via Web API, which is much faster than the UI. Ideal for preparing test data. Columns are logical names. Add "as <name>" to use the record later as {{name}}.

*Crée un enregistrement directement par la Web API, ce qui est bien plus rapide que par l'interface. Idéal pour préparer des données de test. Les colonnes sont des noms logiques. Ajoutez "comme <nom>" pour réutiliser l'enregistrement plus tard avec {{nom}}.*

| English | Français |
| --- | --- |
| `Create an account via API as customer` | `Créer un compte via l'API comme client` |

Needs a table or a nested list below it.

### data.prepare

Creates a record with related records via Web API. They are named after {{random}}, their table and a number: "{{random}} account", "{{random}} contact 1". Columns of the first record can be given below the step.

*Crée par l'API Web un enregistrement avec des enregistrements liés. Leur nom se compose de {{random}}, de leur table et d'un numéro : "{{random}} account", "{{random}} contact 1". Les colonnes du premier enregistrement peuvent être indiquées sous l'étape.*

| English | Français |
| --- | --- |
| `Prepare an account with 3 contacts and an opportunity as customer` | `Préparer un compte avec 3 contacts et une opportunité comme client` |

### data.update

Changes columns of a remembered record via Web API, e.g. to do what another system or user would do. Columns are logical names. A form which is open does not show the change before it is refreshed.

*Modifie par la Web API des colonnes d'un enregistrement mémorisé. Les colonnes sont des noms logiques. Un formulaire ouvert n'affiche la modification qu'après actualisation.*

| English | Français |
| --- | --- |
| `Update {{customer}} via API` | `Modifier {{client}} via l'API` |

Needs a table or a nested list below it.

### data.check

Checks columns of a remembered record via Web API, also those which are not on a form. Columns are logical names. Nothing or "empty" as value means that the column has none. Choices can be given by label or number.

*Vérifie par la Web API des colonnes d'un enregistrement mémorisé, même absentes des formulaires. Aucune valeur ou "vide" signifie que la colonne est vide.*

| English | Français |
| --- | --- |
| `Check {{customer}} via API` | `Vérifier {{client}} via l'API` |

Needs a table or a nested list below it.

### data.link

Links two remembered records of a many-to-many relationship via Web API, by the name of the relationship.

*Lie par l'API Web deux enregistrements mémorisés d'une relation plusieurs à plusieurs, avec le nom de la relation.*

| English | Français |
| --- | --- |
| `Link {{account}} with {{lead}} through accountleads_association` | `Lier {{compte}} à {{prospect}} via accountleads_association` |

### data.cleanup

Deletes all records which the scenario created, via API or by saving a form, the last one first. Ideal as cleanup.

*Supprime tous les enregistrements créés par l'API ou dans un formulaire pendant le scénario, le dernier en premier. Idéal pour le nettoyage.*

| English | Français |
| --- | --- |
| `Delete all test data` | `Supprimer toutes les données de test` |

### data.delete

Deletes a remembered record via Web API. Ideal for cleaning up. Does not fail if the record is already gone.

*Supprime par la Web API un enregistrement mémorisé. Idéal pour le nettoyage. N'échoue pas si l'enregistrement n'existe déjà plus.*

| English | Français |
| --- | --- |
| `Delete {{customer}} via API` | `Supprimer {{client}} via l'API` |

## Dialogs, screen, websites and custom pages / Boîtes de dialogue, écran, sites web et pages personnalisées

### website.openPage

Opens a custom page of the current app, by its name. Sentences starting with "On the custom page" act on it.

*Ouvre une page personnalisée de l'application actuelle par son nom.*

| English | Français |
| --- | --- |
| `Open the custom page "Overview"` | `Ouvrir la page personnalisée "Aperçu"` |

### website.signIn

Signs in to the Power Pages site with a local account. User and password come from D365_UI_TEST_PORTAL_USERNAME and D365_UI_TEST_PORTAL_PASSWORD, for "as Partner" with _PARTNER at the end. Use one user per web role.

*Se connecte au site Power Pages avec un compte local. L'utilisateur et le mot de passe viennent de D365_UI_TEST_PORTAL_USERNAME et D365_UI_TEST_PORTAL_PASSWORD, pour « comme Partenaire » avec _PARTENAIRE à la fin.*

| English | Français |
| --- | --- |
| `Sign in to the website` | `Se connecter au site web` |
| `Sign in to the website as Partner` | `Se connecter au site web comme Partenaire` |

### website.open

Opens the Power Pages site of the configuration, one of its pages by path, or any address. It stays open next to D365 until the scenario ends.

*Ouvre le site Power Pages de la configuration, une de ses pages ou une adresse quelconque. Il reste ouvert à côté de D365 jusqu'à la fin du scénario.*

| English | Français |
| --- | --- |
| `Open the website` | `Ouvrir le site web` |
| `Open the website "/support"` | `Ouvrir le site web "/support"` |

### website.shows

Checks whether the website, custom page, dialog or anything else on the screen shows a text.

*Vérifie si le site web ou la page personnalisée affiche un texte.*

| English | Français |
| --- | --- |
| `On the website, "Thank you" is shown` | `Sur le site web, "Merci" est affiché` |
| `On the custom page, "Error" is not shown` | `Sur la page personnalisée, "Erreur" n'est pas affiché` |
| `"Send" is shown in the dialog` | `"Envoyer" est affiché dans la boîte de dialogue` |
| `The page contains "Approved"` | `La page contient "Approuvé"` |

### website.upload

Uploads a file with a button or field of the website, custom page, dialog or screen. The path of the file starts at the folder of the tests.

*Téléverse un fichier avec un bouton ou un champ du site web, de la page personnalisée, de la boîte de dialogue ou de l'écran. Le chemin du fichier part du dossier des tests.*

| English | Français |
| --- | --- |
| `In the dialog, upload "files/offer.pdf" with "Choose file"` | `Dans la boîte de dialogue, téléverser "fichiers/offre.pdf" avec "Choisir un fichier"` |

### website.click

Clicks a button, link or text on the website or custom page, in the dialog or anywhere on the screen, also inside of web resources. Controls of custom pages are also found by their name in Power Apps Studio.

*Clique sur un bouton, un lien ou un texte du site web ou de la page personnalisée.*

| English | Français |
| --- | --- |
| `On the website, click "Submit"` | `Sur le site web, cliquer sur "Envoyer"` |
| `On the custom page, click "IconButton_Accept1"` | `Sur la page personnalisée, cliquer sur "IconButton_Accept1"` |
| `Click "Send" in the dialog` | `Cliquer sur "Envoyer" dans la boîte de dialogue` |
| `On the screen, click "Calculate"` | `Sur l'écran, cliquer sur "Calculer"` |

### website.set

Fills in a field of the website, custom page, dialog or screen: text, list or check box.

*Remplit un champ du site web ou de la page personnalisée : texte, liste ou case à cocher.*

| English | Français |
| --- | --- |
| `On the website, set "Email" to "jane@example.com"` | `Sur le site web, définir "E-mail" à "anne@example.com"` |
| `On the custom page, enter "Contoso" in "Account Name"` | `Sur la page personnalisée, saisir "Contoso" dans "Nom"` |
| `In the dialog, set "Reason" to "Too expensive"` | `Dans la boîte de dialogue, définir "Motif" à "Trop cher"` |

### website.hasValue

Checks the value of a field of the website, custom page, dialog or screen.

*Vérifie la valeur d'un champ du site web ou de la page personnalisée.*

| English | Français |
| --- | --- |
| `On the website, "Country" is "Spain"` | `Sur le site web, "Pays" est "Espagne"` |

## Variables, waiting and screenshots / Variables, attentes et captures d'écran

### variables.define

Defines a variable which can be used in later steps as {{name}}.

*Définit une variable utilisable dans les étapes suivantes avec {{nom}}.*

| English | Français |
| --- | --- |
| `Define variable company as "Contoso {{random}}"` | `Définir la variable entreprise comme "Contoso {{random}}"` |

### variables.rememberRecord

Remembers the record which is currently open, or which a quick create form just saved, for opening it again, using it in lookups or deleting it during cleanup.

*Mémorise l'enregistrement actuellement ouvert, pour le rouvrir, l'utiliser dans des recherches ou le supprimer lors du nettoyage.*

| English | Français |
| --- | --- |
| `Remember the record as customer` | `Mémoriser l'enregistrement comme client` |

### variables.rememberValue

Remembers the current value of a field as variable.

*Mémorise la valeur actuelle d'un champ dans une variable.*

| English | Français |
| --- | --- |
| `Remember the value of Account Name as company` | `Mémoriser la valeur de Nom du compte comme entreprise` |

### other.screenshot

Takes a screenshot of the whole page.

*Fait une capture d'écran de toute la page.*

| English | Français |
| --- | --- |
| `Take a screenshot` | `Faire une capture d'écran` |
| `Take a screenshot as "account-saved"` | `Faire une capture d'écran sous le nom "compte-enregistré"` |

### wait.time

Waits for a fixed time. Rarely needed, as every step already waits until D365 is idle.

*Attend une durée fixe. Rarement nécessaire, car chaque étape attend déjà que D365 soit inactif.*

| English | Français |
| --- | --- |
| `Wait 2 seconds` | `Attendre 2 secondes` |

### wait.idle

Waits until D365 has finished all pending work.

*Attend que D365 ait terminé tous les traitements en cours.*

| English | Français |
| --- | --- |
| `Wait until the form is ready` | `Attendre que le formulaire soit prêt` |

### wait.until

Waits until a check holds, e.g. for flows, workflows and asynchronous plug-ins. Any sentence of the category checks can be used. The form or list is loaded again between the attempts, unless the form has unsaved changes. Waits up to one minute if no time is given.

*Attend qu'une vérification soit satisfaite, p. ex. pour les flux, les workflows et les plug-ins asynchrones. Toute phrase de la catégorie des vérifications convient. Le formulaire ou la liste est rechargé entre les tentatives, sauf si le formulaire a des modifications non enregistrées. Attend jusqu'à une minute si aucune durée n'est indiquée.*

| English | Français |
| --- | --- |
| `Wait until Status is "Approved" (up to 2 minutes)` | `Attendre que Statut soit "Approuvé" (jusqu'à 2 minutes)` |
| `Wait until the subgrid Contacts has 2 records` | `Attendre que la sous-grille Contacts ait 2 enregistrements` |

## Variables

Always available: `{{today}}`, `{{tomorrow}}`, `{{yesterday}}`, `{{now}}`, `{{random}}`, `{{timestamp}}`, `{{guid}}`, `{{env.NAME}}`, `{{hoy}}`, `{{mañana}}`, `{{ayer}}`, `{{ahora}}`, `{{aleatorio}}`

