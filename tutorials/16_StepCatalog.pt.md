# Step catalog (Portuguese)

<!-- Generated with "npm run docs:steps". Do not edit by hand. -->

All sentences which are understood out of the box, in English and Portuguese. Case and accents do not matter, articles (the, a, el, la, un, una) are optional and so are
the Gherkin keywords (Given, When, Then, And, Dado, Cuando, Entonces, Y) and the subject (I, the user, el usuario) in front of a sentence.
Most sentences accept several wordings, the examples show the most common ones. Run `npx d365-test steps` for seeing this list in the terminal.
Write `language: pt` into the front matter of the file, so that these sentences are tried first.

## Navigation / Navegação

### users.switch

Continues as another test user, whose session was saved with: npx d365-test login --as Salesperson. Each user keeps the page they were on, so approvals can go back and forth. Every scenario starts as the default user.

*Continua como outro utilizador de teste, cuja sessão foi guardada com: npx d365-test login --as Comercial. Cada utilizador mantém a página onde estava, por isso as aprovações podem ir e voltar. Cada cenário começa com o utilizador predefinido.*

| English | Português |
| --- | --- |
| `As Salesperson` | `Como Comercial` |
| `Continue as "Sales Manager"` | `Continuar como "Gestor de vendas"` |

### navigation.openApp

Opens a model-driven app by its name, unique name or id.

*Abre uma aplicação baseada em modelo pelo nome, nome único ou id.*

| English | Português |
| --- | --- |
| `Open the app "Sales Hub"` | `Abrir a aplicação "Centro de Vendas"` |

### navigation.quickCreate

Opens the quick create form of a table.

*Abre o formulário de criação rápida de uma tabela.*

| English | Português |
| --- | --- |
| `Open the quick create for contact` | `Abrir a criação rápida de contacto` |

### navigation.cancelQuickCreate

Closes the quick create form without saving it, and discards what was entered.

*Fecha a criação rápida sem guardar e descarta o que foi escrito.*

| English | Português |
| --- | --- |
| `Cancel the quick create` | `Cancelar a criação rápida` |

### navigation.openRememberedRecord

Opens a record which was remembered or created before.

*Abre um registo memorizado ou criado anteriormente.*

| English | Português |
| --- | --- |
| `Open the record {{customer}}` | `Abrir o registo {{cliente}}` |

### navigation.openView

Switches the view of the list, or opens the list of a table with a view.

*Muda a vista da lista, ou abre a lista de uma tabela com uma vista.*

| English | Português |
| --- | --- |
| `Switch to the view "Active Accounts"` | `Mudar para a vista "Contas Ativas"` |
| `Open the view "Active Accounts" of accounts` | `Abrir a vista "Contas Ativas" de contas` |

### grid.search

Searches the list by keyword, with the search box above it.

*Pesquisa na lista por palavra-chave, com a caixa de pesquisa que está por cima.*

| English | Português |
| --- | --- |
| `Search for "Contoso" in the list` | `Pesquisar "Contoso" na lista` |

### grid.sort

Sorts the list by a column.

*Ordena a lista por uma coluna.*

| English | Português |
| --- | --- |
| `Sort the list by Account Name` | `Ordenar a lista por Nome da Conta` |
| `Sort the list by Account Name descending` | `Ordenar a lista por Nome da Conta descendente` |

### grid.clearFilter

Removes the filter of a column of the list.

*Remove o filtro de uma coluna da lista.*

| English | Português |
| --- | --- |
| `Clear the filter of Account Name` | `Remover o filtro de Nome da Conta` |

### grid.filter

Filters the list by a column with the menu of its header: is, is not, contains, starts with, ends with, with data, without data, greater than, less than, since and until. Choices accept several values.

*Filtra a lista por uma coluna com o menu do cabeçalho: é, não é, contém, começa por, termina em, com dados, sem dados, maior que, menor que, desde e até. As opções aceitam vários valores.*

| English | Português |
| --- | --- |
| `Filter the list by City containing "Madrid"` | `Filtrar a lista por Cidade que contenha "Madrid"` |
| `Filter the list by Priority is "High", "Normal"` | `Filtrar a lista por Prioridade igual a "Alta", "Normal"` |
| `Filter the list by Due Date since today` | `Filtrar a lista por Data de Conclusão desde hoje` |
| `Filter the list by Main Phone without data` | `Filtrar a lista por Telefone Principal sem dados` |

### grid.selectRecords

Selects all or several records of the list, for running a command on them with the next step. Counting starts at 1.

*Seleciona todos ou vários registos da lista, para executar um comando sobre eles no passo seguinte. A contagem começa em 1.*

| English | Português |
| --- | --- |
| `Select records 1, 2 and 3 of the list` | `Selecionar os registos 1, 2 e 3 da lista` |
| `Select all records` | `Selecionar todos os registos` |

### grid.openRecord

Opens a record of the list which is currently shown. Counting starts at 1.

*Abre um registo da lista apresentada. A contagem começa em 1.*

| English | Português |
| --- | --- |
| `Open record 1 of the list` | `Abrir o registo 1 da lista` |
| `Open the first record` | `Abrir o primeiro registo` |

### grid.selectRecord

Selects a record of the list which is currently shown. Counting starts at 1.

*Seleciona um registo da lista apresentada. A contagem começa em 1.*

| English | Português |
| --- | --- |
| `Select record 2 of the list` | `Selecionar o registo 2 da lista` |

### navigation.openList

Opens the list of records of a table.

*Abre a lista de registos de uma tabela.*

| English | Português |
| --- | --- |
| `Open the list of accounts` | `Abrir a lista de contas` |
| `Show all accounts` | `Mostrar todas as contas` |

### navigation.openTab

Opens a tab of the form, by label or name.

*Abre um separador do formulário, pela etiqueta ou nome.*

| English | Português |
| --- | --- |
| `Open the tab Details` | `Abrir o separador Detalhes` |
| `Go to the Details tab` | `Ir para o separador Detalhes` |

### navigation.newRecord

Opens the form for creating a new record. Tables can be named by logical name or display name.

*Abre o formulário para criar um registo novo. As tabelas podem ser indicadas pelo nome lógico ou pelo nome a apresentar.*

| English | Português |
| --- | --- |
| `Create a new account` | `Criar uma nova conta` |
| `Open a new contact form` | `Abrir um novo contacto` |

### navigation.switchForm

Switches to another form of the table, by its label or id.

*Muda para outro formulário da tabela, pela etiqueta ou id.*

| English | Português |
| --- | --- |
| `Switch to the form "Account for Interactive experience"` | `Mudar para o formulário "Conta para experiência interativa"` |

### navigation.openRecord

Opens an existing record by its name (has to be unique), its id or a remembered record.

*Abre um registo existente pelo nome (tem de ser único), pelo id ou um registo memorizado.*

| English | Português |
| --- | --- |
| `Open the account "Contoso"` | `Abrir a conta "Contoso"` |
| `Open the contact named "Jane Doe"` | `Abrir o contacto chamado "Jane Doe"` |

## Fields / Campos

### fields.fill

Sets several fields at once. Needs a table (or a nested list) below it with one row per field: field and value.

*Define vários campos de uma vez. Precisa de uma tabela (ou de uma lista aninhada) por baixo com uma linha por campo: campo e valor.*

| English | Português |
| --- | --- |
| `Fill in the form` | `Preencher o formulário` |

Needs a table or a nested list below it.

### fields.pickAdvanced

Searches a record with the advanced lookup, the dialog behind the link below the results of a lookup.

*Procura um registo com a pesquisa avançada, a caixa de diálogo da ligação que está por baixo dos resultados de um lookup.*

| English | Português |
| --- | --- |
| `Search for "Jane" in the advanced lookup of Primary Contact and select "Jane Doe"` | `Procurar "Jane" na pesquisa avançada de Contacto Principal e escolher "Jane Doe"` |

### fields.pick

Types into a lookup and picks one of the records which it offers. Unlike setting the field, this respects the filters of the lookup.

*Escreve num lookup e escolhe um dos registos que ele oferece. Ao contrário de definir o campo, respeita os filtros do lookup.*

| English | Português |
| --- | --- |
| `Search for "Jane" in Primary Contact and select "Jane Doe"` | `Procurar "Jane" em Contacto Principal e escolher "Jane Doe"` |

### fields.clear

Clears the value of a field.

*Limpa o valor de um campo.*

| English | Português |
| --- | --- |
| `Clear Main Phone` | `Limpar Telefone Principal` |

### fields.set

Sets a field, found by its label or logical name. Works like a user: hidden or locked fields make it fail. Options are set by their label, lookups by the name of the record, dates as 2026-12-31, 31/12/2026, today, tomorrow or today + 7 days. Use empty for clearing.

*Define um campo, encontrado pela etiqueta ou nome lógico. Funciona como um utilizador: campos ocultos ou bloqueados fazem-no falhar. As opções são indicadas pela etiqueta, os lookups pelo nome do registo e as datas como 2026-12-31, 31/12/2026, hoje, amanhã ou hoje + 7 dias. Use vazio para limpar.*

| English | Português |
| --- | --- |
| `Set Account Name to "Contoso"` | `Definir Nome da Conta como "Contoso"` |
| `Enter "Contoso" in Account Name` | `Escrever "Contoso" em Nome da Conta` |
| `Select "Customer" in Relationship Type` | `Selecionar "Cliente" em Tipo de Relação` |
| `Set Credit Limit to 50000` | `Colocar Limite de Crédito a 50000` |
| `Set Primary Contact to "Jane Doe"` | `Definir Contacto Principal como "Jane Doe"` |

## Record / Registo

### process.move

Moves the business process flow to the next or previous stage, or finishes it. The record has to be saved.

*Avança o fluxo do processo de negócio para a fase seguinte ou anterior, ou finaliza-o. O registo tem de estar guardado.*

| English | Português |
| --- | --- |
| `Move to the next stage` | `Passar para a fase seguinte` |
| `Go back to the previous stage` | `Voltar para a fase anterior` |
| `Finish the process` | `Finalizar o processo` |

### process.moveTo

Moves the business process flow forward or back until a stage is active. The record has to be saved, and the required steps in between need values.

*Avança ou recua no fluxo do processo de negócio até uma fase estar ativa. O registo tem de estar guardado.*

| English | Português |
| --- | --- |
| `Move to the stage "Propose"` | `Passar para a fase "Propor"` |

### process.switch

Switches the record to another business process flow.

*Muda para outro fluxo do processo de negócio.*

| English | Português |
| --- | --- |
| `Switch to the process "Fast Track"` | `Mudar para o processo "Via rápida"` |

### record.save

Saves the record. Duplicate warnings make it fail, unless you ask to ignore them.

*Guarda o registo. Os avisos de duplicados fazem falhar o passo, salvo se pedir para os ignorar.*

| English | Português |
| --- | --- |
| `Save` | `Guardar` |
| `Save the record` | `Guardar o registo` |
| `Save the record ignoring duplicates` | `Guardar o registo ignorando duplicados` |

### record.delete

Deletes the record which is open, using the delete button and confirming the dialog.

*Elimina o registo aberto, com o botão eliminar e confirmando o diálogo.*

| English | Português |
| --- | --- |
| `Delete the record` | `Eliminar o registo` |

### record.deactivate

Deactivates the record which is open.

*Desativa o registo aberto.*

| English | Português |
| --- | --- |
| `Deactivate the record` | `Desativar o registo` |

### record.activate

Activates the record which is open.

*Ativa o registo aberto.*

| English | Português |
| --- | --- |
| `Activate the record` | `Ativar o registo` |

### timeline.add

Adds a note, a task or a phone call to the timeline of the record. It is created through the Web API. The record has to be saved.

*Adiciona uma nota, uma tarefa ou uma chamada à cronologia do registo. É criada através da Web API. O registo tem de estar guardado.*

| English | Português |
| --- | --- |
| `Add a note "Called back"` | `Adicionar uma nota "Chamada devolvida"` |
| `Add a task "Send the offer" to the timeline` | `Adicionar uma tarefa "Enviar a proposta" à cronologia` |
| `Add a phone call "First contact"` | `Adicionar uma chamada "Primeiro contacto"` |

### record.refresh

Reloads the data of the form without saving.

*Recarrega os dados do formulário sem guardar.*

| English | Português |
| --- | --- |
| `Refresh the form` | `Atualizar o formulário` |

## Buttons and dialogs / Botões e caixas de diálogo

### dialog.closeHints

Closes hints on new features and other messages of Microsoft which cover the app. Waits some seconds for them, and does nothing if there are none.

*Fecha as novidades e outros avisos da Microsoft que cobrem a aplicação. Espera alguns segundos por eles e não faz nada se não houver nenhum.*

| English | Português |
| --- | --- |
| `Close the messages of Microsoft` | `Fechar os avisos da Microsoft` |

### keys.press

Presses a key or a combination such as Control+S, wherever the cursor is.

*Prime uma tecla ou uma combinação como Ctrl+S, onde estiver o cursor.*

| English | Português |
| --- | --- |
| `Press the key Enter` | `Premir a tecla Enter` |

### dialog.confirm

Confirms the dialog which is currently open (OK / Yes).

*Confirma a caixa de diálogo que está aberta (OK / Sim).*

| English | Português |
| --- | --- |
| `Confirm the dialog` | `Confirmar o diálogo` |

### dialog.cancel

Cancels the dialog which is currently open.

*Cancela a caixa de diálogo que está aberta.*

| English | Português |
| --- | --- |
| `Cancel the dialog` | `Cancelar o diálogo` |

### buttons.click

Clicks a command bar button by its label. Buttons inside of the "more commands" menu are found as well.

*Clica num botão da barra de comandos pela etiqueta. Também encontra os botões do menu "mais comandos".*

| English | Português |
| --- | --- |
| `Click the button "Check Credit"` | `Clicar no botão "Verificar Crédito"` |
| `Click on Refresh` | `Clicar em Atualizar` |

## Subgrids / Subgrelhas

### subgrid.openRecord

Opens a record of a subgrid. Counting starts at 1.

*Abre um registo de uma subgrelha. A contagem começa em 1.*

| English | Português |
| --- | --- |
| `Open record 1 of the subgrid Contacts` | `Abrir o registo 1 da subgrelha Contactos` |
| `Open the first record of Contacts` | `Abrir o primeiro registo de Contactos` |

### subgrid.newRecord

Clicks the add new button of a subgrid.

*Clica no botão de novo registo de uma subgrelha.*

| English | Português |
| --- | --- |
| `Add a new record in the subgrid Contacts` | `Adicionar um novo registo na subgrelha Contactos` |

### subgrid.refresh

Refreshes a subgrid.

*Atualiza uma subgrelha.*

| English | Português |
| --- | --- |
| `Refresh the subgrid Contacts` | `Atualizar a subgrelha Contactos` |

## Checks / Verificações

### data.count

Checks via Web API how many records of a table belong to a remembered record, also if no subgrid shows them. They are found through the usual lookup, such as the customer.

*Verifica via Web API quantos registos de uma tabela pertencem a um registo memorizado.*

| English | Português |
| --- | --- |
| `{{customer}} has 2 contacts via API` | `{{cliente}} tem 2 contactos por API` |
| `{{customer}} has no opportunities via API` | `{{cliente}} não tem oportunidades por API` |

### checks.quickCreate

Checks whether the quick create form of a table is open, and waits for it. Use it after a button which opens one, or the next steps change the form behind it.

*Verifica se a criação rápida de uma tabela está aberta, e espera por ela.*

| English | Português |
| --- | --- |
| `The quick create for contact is open` | `A criação rápida de contacto está aberta` |

### record.saveFails

Tries to save and expects that saving is refused, e.g. by a required field or a validation. Optionally checks the error message.

*Tenta guardar e espera que a gravação seja recusada, p. ex. por um campo obrigatório ou uma validação. Opcionalmente verifica a mensagem de erro.*

| English | Português |
| --- | --- |
| `Saving fails` | `Guardar falha` |
| `Saving fails with "Account Name"` | `Guardar falha com "Nome da Conta"` |

### checks.dialog

Checks whether a dialog is open, and optionally what it says.

*Verifica se há uma caixa de diálogo aberta e, opcionalmente, o que diz.*

| English | Português |
| --- | --- |
| `The dialog says "Do you want to delete this record?"` | `O diálogo diz "Deseja eliminar este registo?"` |
| `A dialog is open` | `Aparece um diálogo` |
| `No dialog is open` | `Não aparece nenhum diálogo` |

### checks.notification

Checks whether an error, warning or other notification is shown: above the form, at a field, for the whole app, as a toast, or as the error dialog of a plug-in.

*Verifica se é mostrado um erro, um aviso ou outra notificação: por cima do formulário, num campo, para toda a aplicação, como notificação pop-up ou como diálogo de erro de um plug-in.*

| English | Português |
| --- | --- |
| `The notification "Credit limit exceeded" is shown` | `Aparece a notificação "Limite de crédito excedido"` |
| `An error with the text "refused" is shown` | `Aparece um erro com o texto "recusado"` |
| `Main Phone shows the error "Invalid number"` | `Telefone Principal mostra o erro "Número inválido"` |
| `No notification is shown` | `Não aparece nenhuma notificação` |

### checks.stage

Checks the active stage of the business process flow.

*Verifica a fase ativa do fluxo do processo de negócio.*

| English | Português |
| --- | --- |
| `The active stage is "Qualify"` | `A fase ativa é "Qualificar"` |

### checks.loadTime

Loads the open record or list again and checks how long it takes until D365 is idle.

*Volta a carregar o registo ou a lista e verifica quanto tempo o D365 demora a ficar inativo.*

| English | Português |
| --- | --- |
| `The form loads within 5 seconds` | `O formulário carrega em menos de 5 segundos` |

### checks.accessibility

Checks the form or the page with axe for accessibility problems. With "serious" or "critical" only problems of this impact or above count, which helps as D365 has some of its own. Needs the package axe-core.

*Verifica a acessibilidade do formulário ou da página com o axe. Com "graves" ou "críticos" só contam os problemas desse nível ou superior. Precisa do pacote axe-core.*

| English | Português |
| --- | --- |
| `The form has no critical accessibility violations` | `O formulário não tem problemas críticos de acessibilidade` |
| `The page has no accessibility violations` | `A página não tem problemas de acessibilidade` |

### checks.looksLike

Compares the form or the page with a picture. The first run takes it, and later runs fail if more than 1% differs. Use records with fixed values, as dates and names are part of the picture.

*Compara o formulário ou a página com uma imagem. A primeira execução captura-a, as seguintes falham se mais de 1% for diferente.*

| English | Português |
| --- | --- |
| `The form looks like "new account"` | `O formulário parece-se com "nova conta"` |
| `The page looks like "dashboard" with a tolerance of 5%` | `A página parece-se com "painel" com uma tolerância de 5%` |

### checks.timeline

Checks whether an entry of the timeline contains a text. Only the entries which are loaded count, the latest ones.

*Verifica se uma entrada da cronologia contém um texto. Só contam as entradas carregadas, ou seja, as mais recentes.*

| English | Português |
| --- | --- |
| `The timeline contains "Called back"` | `A cronologia contém "Chamada devolvida"` |

### checks.lookupOffers

Checks which records a lookup offers, e.g. because it is filtered. The lookup has to be empty.

*Verifica que registos um lookup oferece, p. ex. porque está filtrado. O lookup tem de estar vazio.*

| English | Português |
| --- | --- |
| `The lookup Primary Contact offers "Jane Doe"` | `O lookup Contacto Principal oferece "Jane Doe"` |
| `The lookup Primary Contact does not offer "Contoso"` | `O lookup Contacto Principal não oferece "Contoso"` |

### checks.cell

Checks the text of a cell in the list, exactly as it is shown. Counting starts at 1.

*Verifica o texto de uma célula da lista, tal como é apresentado. A contagem começa em 1.*

| English | Português |
| --- | --- |
| `The column Main Phone of row 1 is "555-0100"` | `A coluna Telefone Principal da linha 1 é "555-0100"` |

### checks.listContains

Checks whether the list shows a text in any cell. Only the rows which fit on screen count, so search for the record first in long lists.

*Verifica se a lista mostra um texto em alguma célula. Só contam as linhas que cabem no ecrã, por isso em listas longas convém pesquisar primeiro o registo.*

| English | Português |
| --- | --- |
| `The list contains "Contoso"` | `A lista contém "Contoso"` |
| `The list does not contain "Fabrikam"` | `A lista não contém "Fabrikam"` |

### checks.quickView

Checks the value of a field in a quick view, found by its name or label.

*Verifica o valor de um campo de uma vista rápida, encontrada pelo nome ou etiqueta.*

| English | Português |
| --- | --- |
| `Email of the quick view "Contact Card" is "jane.doe@example.com"` | `E-mail da vista rápida "Cartão de Contacto" é "jane.doe@example.com"` |

### checks.recordSaved

Checks whether the record is saved, i.e. it exists and has no unsaved changes.

*Verifica se o registo está guardado, ou seja, existe e não tem alterações por guardar.*

| English | Português |
| --- | --- |
| `The record is saved` | `O registo está guardado` |
| `The form has unsaved changes` | `O formulário tem alterações por guardar` |

### checks.listCount

Checks how many records the list shows which is currently open.

*Verifica quantos registos mostra a lista que está aberta.*

| English | Português |
| --- | --- |
| `The list shows at least 3 records` | `A lista mostra pelo menos 3 registos` |

### checks.subgridCount

Checks how many records a subgrid contains.

*Verifica quantos registos contém uma subgrelha.*

| English | Português |
| --- | --- |
| `The subgrid Contacts has 2 records` | `A subgrelha Contactos tem 2 registos` |
| `Contacts has at least 1 record` | `Contactos tem pelo menos 1 registo` |
| `The subgrid Opportunities is empty` | `A subgrelha Oportunidades está vazia` |

### checks.tabState

Checks whether a tab is visible, hidden, expanded or collapsed.

*Verifica se um separador está visível, oculto, expandido ou recolhido.*

| English | Português |
| --- | --- |
| `The tab Administration is hidden` | `O separador Administração está oculto` |
| `The Details tab is visible` | `O separador Detalhes está visível` |

### checks.sectionState

Checks whether a section is visible or hidden.

*Verifica se uma secção está visível ou oculta.*

| English | Português |
| --- | --- |
| `The section "Partner Details" is hidden` | `A secção "Detalhes do Parceiro" está oculta` |
| `The section Billing of tab Details is visible` | `A secção Faturação do separador Detalhes está visível` |

### checks.buttonState

Checks whether a command bar button is available.

*Verifica se um botão da barra de comandos está disponível.*

| English | Português |
| --- | --- |
| `The button "Deactivate" is visible` | `O botão "Desativar" está visível` |
| `The button "Activate" is not visible` | `O botão "Ativar" não está visível` |

### checks.options

Checks whether a choice field offers certain options.

*Verifica se um campo de opções oferece determinadas opções.*

| English | Português |
| --- | --- |
| `Shipping Method has the options "DHL", "FedEx"` | `Método de Envio tem as opções "DHL", "FedEx"` |
| `Shipping Method does not have the option "UPS"` | `Método de Envio não tem a opção "UPS"` |

### checks.fieldState

Checks the state of a field: visible, hidden, locked, editable, required, recommended, optional, empty or filled.

*Verifica o estado de um campo: visível, oculto, bloqueado, editável, obrigatório, recomendado, opcional, vazio ou preenchido.*

| English | Português |
| --- | --- |
| `Credit Limit is locked` | `Limite de Crédito está bloqueado` |
| `Credit Limit is required` | `Limite de Crédito é obrigatório` |
| `Main Phone is empty` | `Telefone Principal está vazio` |
| `Check that Credit Limit is not visible` | `Verificar que Limite de Crédito não está visível` |

### checks.compare

Compares a number or date field with a value.

*Compara um campo numérico ou de data com um valor.*

| English | Português |
| --- | --- |
| `Credit Limit is greater than 1000` | `Limite de Crédito é maior que 1000` |
| `Last On Hold Time is on or before today` | `Última Suspensão é menor ou igual a hoje` |

### checks.text

Checks whether the text of a field contains, starts with or ends with a text. Ignores case.

*Verifica se o texto de um campo contém, começa ou termina com um texto. Não distingue maiúsculas.*

| English | Português |
| --- | --- |
| `Description contains "credit"` | `Descrição contém "crédito"` |
| `Account Name starts with "Con"` | `Nome da Conta começa por "Con"` |

### checks.value

Checks the value of a field. Options are compared by their label, lookups by the name of the record, dates by day. The check waits a few seconds for the value to show up.

*Verifica o valor de um campo. As opções são comparadas pela etiqueta, os lookups pelo nome do registo e as datas por dia. A verificação espera alguns segundos até o valor aparecer.*

| English | Português |
| --- | --- |
| `Account Name is "Contoso"` | `Nome da Conta é "Contoso"` |
| `Check that Relationship Type is "Customer"` | `Verificar que Tipo de Relação é "Cliente"` |
| `Credit Limit should be 50000` | `Limite de Crédito deve ser 50000` |
| `Primary Contact is not "John Smith"` | `Contacto Principal não é "John Smith"` |

## Test data / Dados de teste

### data.create

Creates a record directly via Web API, which is much faster than the UI. Ideal for preparing test data. Columns are logical names. Add "as <name>" to use the record later as {{name}}.

*Cria um registo diretamente via Web API, muito mais rápido do que pela interface. Ideal para preparar dados de teste. As colunas são nomes lógicos. Acrescente "como <nome>" para usar o registo depois como {{nome}}.*

| English | Português |
| --- | --- |
| `Create an account via API as customer` | `Criar uma conta por API como cliente` |

Needs a table or a nested list below it.

### data.prepare

Creates a record with related records via Web API. They are named after {{random}}, their table and a number: "{{random}} account", "{{random}} contact 1". Columns of the first record can be given below the step.

*Cria pela API Web um registo com registos relacionados. O nome é composto por {{random}}, a tabela e um número: "{{random}} account", "{{random}} contact 1". As colunas do primeiro registo podem ser indicadas por baixo do passo.*

| English | Português |
| --- | --- |
| `Prepare an account with 3 contacts and an opportunity as customer` | `Preparar uma conta com 3 contactos e uma oportunidade como cliente` |

### data.update

Changes columns of a remembered record via Web API, e.g. to do what another system or user would do. Columns are logical names. A form which is open does not show the change before it is refreshed.

*Altera via Web API colunas de um registo memorizado. As colunas são nomes lógicos. Um formulário aberto só mostra a alteração depois de atualizado.*

| English | Português |
| --- | --- |
| `Update {{customer}} via API` | `Atualizar {{cliente}} por API` |

Needs a table or a nested list below it.

### data.check

Checks columns of a remembered record via Web API, also those which are not on a form. Columns are logical names. Nothing or "empty" as value means that the column has none. Choices can be given by label or number.

*Verifica via Web API colunas de um registo memorizado, mesmo que não estejam num formulário. Nenhum valor ou "vazio" significa que a coluna está vazia.*

| English | Português |
| --- | --- |
| `Check {{customer}} via API` | `Verificar {{cliente}} por API` |

Needs a table or a nested list below it.

### data.link

Links two remembered records of a many-to-many relationship via Web API, by the name of the relationship.

*Associa pela Web API dois registos memorizados de uma relação de muitos para muitos, com o nome da relação.*

| English | Português |
| --- | --- |
| `Link {{account}} with {{lead}} through accountleads_association` | `Associar {{conta}} com {{lead}} através de accountleads_association` |

### data.cleanup

Deletes all records which the scenario created, via API or by saving a form, the last one first. Ideal as cleanup.

*Elimina todos os registos que o cenário criou pela API ou num formulário, começando pelo último. Ideal para a limpeza.*

| English | Português |
| --- | --- |
| `Delete all test data` | `Eliminar todos os dados de teste` |

### data.delete

Deletes a remembered record via Web API. Ideal for cleaning up. Does not fail if the record is already gone.

*Elimina via Web API um registo memorizado. Ideal para a limpeza. Não falha se o registo já não existir.*

| English | Português |
| --- | --- |
| `Delete {{customer}} via API` | `Eliminar {{cliente}} por API` |

## Dialogs, screen, websites and custom pages / Caixas de diálogo, ecrã, sites e páginas personalizadas

### website.openPage

Opens a custom page of the current app, by its name. Sentences starting with "On the custom page" act on it.

*Abre uma página personalizada da aplicação atual pelo nome.*

| English | Português |
| --- | --- |
| `Open the custom page "Overview"` | `Abrir a página personalizada "Resumo"` |

### website.signIn

Signs in to the Power Pages site with a local account. User and password come from D365_UI_TEST_PORTAL_USERNAME and D365_UI_TEST_PORTAL_PASSWORD, for "as Partner" with _PARTNER at the end. Use one user per web role.

*Inicia sessão no site do Power Pages com uma conta local. Utilizador e palavra-passe vêm de D365_UI_TEST_PORTAL_USERNAME e D365_UI_TEST_PORTAL_PASSWORD, para "como Parceiro" com _PARCEIRO no fim.*

| English | Português |
| --- | --- |
| `Sign in to the website` | `Iniciar sessão no site` |
| `Sign in to the website as Partner` | `Iniciar sessão no site como Parceiro` |

### website.open

Opens the Power Pages site of the configuration, one of its pages by path, or any address. It stays open next to D365 until the scenario ends.

*Abre o site do Power Pages da configuração, uma das suas páginas ou qualquer endereço. Fica aberto ao lado do D365 até ao fim do cenário.*

| English | Português |
| --- | --- |
| `Open the website` | `Abrir o site` |
| `Open the website "/support"` | `Abrir o site "/suporte"` |

### website.shows

Checks whether the website, custom page, dialog or anything else on the screen shows a text.

*Verifica se o site ou a página personalizada mostra um texto.*

| English | Português |
| --- | --- |
| `On the website, "Thank you" is shown` | `No site, "Obrigado" é mostrado` |
| `On the custom page, "Error" is not shown` | `Na página personalizada, "Erro" não é mostrado` |
| `"Send" is shown in the dialog` | `"Enviar" é mostrado na caixa de diálogo` |
| `The page contains "Approved"` | `A página contém "Aprovado"` |

### website.upload

Uploads a file with a button or field of the website, custom page, dialog or screen. The path of the file starts at the folder of the tests.

*Carrega um ficheiro com um botão ou campo do site, da página personalizada, da caixa de diálogo ou do ecrã. O caminho do ficheiro começa na pasta dos testes.*

| English | Português |
| --- | --- |
| `In the dialog, upload "files/offer.pdf" with "Choose file"` | `Na caixa de diálogo, carregar "ficheiros/proposta.pdf" com "Escolher ficheiro"` |

### website.click

Clicks a button, link or text on the website or custom page, in the dialog or anywhere on the screen, also inside of web resources. Controls of custom pages are also found by their name in Power Apps Studio.

*Clica num botão, ligação ou texto do site ou da página personalizada.*

| English | Português |
| --- | --- |
| `On the website, click "Submit"` | `No site, clicar em "Enviar"` |
| `On the custom page, click "IconButton_Accept1"` | `Na página personalizada, clicar em "IconButton_Accept1"` |
| `Click "Send" in the dialog` | `Clicar em "Enviar" na caixa de diálogo` |
| `On the screen, click "Calculate"` | `No ecrã, clicar em "Calcular"` |

### website.set

Fills in a field of the website, custom page, dialog or screen: text, list or check box.

*Preenche um campo do site ou da página personalizada: texto, lista ou caixa de verificação.*

| English | Português |
| --- | --- |
| `On the website, set "Email" to "jane@example.com"` | `No site, definir "Email" como "ana@example.com"` |
| `On the custom page, enter "Contoso" in "Account Name"` | `Na página personalizada, escrever "Contoso" em "Nome"` |
| `In the dialog, set "Reason" to "Too expensive"` | `Na caixa de diálogo, definir "Motivo" como "Demasiado caro"` |

### website.hasValue

Checks the value of a field of the website, custom page, dialog or screen.

*Verifica o valor de um campo do site ou da página personalizada.*

| English | Português |
| --- | --- |
| `On the website, "Country" is "Spain"` | `No site, "País" é "Espanha"` |

## Variables, waiting and screenshots / Variáveis, esperas e capturas de ecrã

### variables.define

Defines a variable which can be used in later steps as {{name}}.

*Define uma variável que pode ser usada em passos posteriores como {{nome}}.*

| English | Português |
| --- | --- |
| `Define variable company as "Contoso {{random}}"` | `Definir a variável empresa como "Contoso {{random}}"` |

### variables.rememberRecord

Remembers the record which is currently open, or which a quick create form just saved, for opening it again, using it in lookups or deleting it during cleanup.

*Memoriza o registo atualmente aberto, para o voltar a abrir, usar em lookups ou eliminar na limpeza.*

| English | Português |
| --- | --- |
| `Remember the record as customer` | `Memorizar o registo como cliente` |

### variables.rememberValue

Remembers the current value of a field as variable.

*Memoriza o valor atual de um campo como variável.*

| English | Português |
| --- | --- |
| `Remember the value of Account Name as company` | `Memorizar o valor de Nome da Conta como empresa` |

### other.screenshot

Takes a screenshot of the whole page.

*Faz uma captura de ecrã de toda a página.*

| English | Português |
| --- | --- |
| `Take a screenshot` | `Fazer uma captura de ecrã` |
| `Take a screenshot as "account-saved"` | `Fazer uma captura de ecrã como "conta-guardada"` |

### wait.time

Waits for a fixed time. Rarely needed, as every step already waits until D365 is idle.

*Espera um tempo fixo. Raramente é necessário, pois cada passo já espera até o D365 estar inativo.*

| English | Português |
| --- | --- |
| `Wait 2 seconds` | `Esperar 2 segundos` |

### wait.idle

Waits until D365 has finished all pending work.

*Espera até o D365 terminar todo o trabalho pendente.*

| English | Português |
| --- | --- |
| `Wait until the form is ready` | `Esperar que o formulário esteja pronto` |

### wait.until

Waits until a check holds, e.g. for flows, workflows and asynchronous plug-ins. Any sentence of the category checks can be used. The form or list is loaded again between the attempts, unless the form has unsaved changes. Waits up to one minute if no time is given.

*Espera até que uma verificação se cumpra, p. ex. por fluxos, fluxos de trabalho e plug-ins assíncronos. Serve qualquer frase da categoria de verificações. Entre tentativas o formulário ou a lista é carregado de novo, salvo se o formulário tiver alterações por guardar. Sem tempo indicado espera até um minuto.*

| English | Português |
| --- | --- |
| `Wait until Status is "Approved" (up to 2 minutes)` | `Esperar que o Estado seja "Aprovado" (até 2 minutos)` |
| `Wait until the subgrid Contacts has 2 records` | `Esperar que a subgrelha Contactos tenha 2 registos` |

## Variables

Always available: `{{today}}`, `{{tomorrow}}`, `{{yesterday}}`, `{{now}}`, `{{random}}`, `{{timestamp}}`, `{{guid}}`, `{{env.NAME}}`, `{{hoy}}`, `{{mañana}}`, `{{ayer}}`, `{{ahora}}`, `{{aleatorio}}`

