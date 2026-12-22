# Subgrids

There are functions for interacting with subgrids on a form. The name of a subgrid is the **name of its control** on the form. `npx d365-test describe account` lists them.

The module is called `SubGrid`, with a capital G: `xrmTest.SubGrid`.

## Get the record count

Gets the number of records of the subgrid. Its tab is opened if needed, as D365 does not load the records before. If there is no such subgrid, it returns `undefined`.

```ts
const count = await xrmTest.SubGrid.getRecordCount("Contacts");
```

## Open the n-th record

Opens the form of the record at position `n`. Counting starts at **0**. If the subgrid or the position does not exist, an error says so.

```ts
await xrmTest.SubGrid.openNthRecord("Contacts", 0);
```

## Refresh

```ts
await xrmTest.SubGrid.refresh("Contacts");
```

## Create a new record

Opens the tab of the subgrid, and clicks its "Add New" default button. If the button is in the overflow menu, the menu is searched as well.

```ts
await xrmTest.SubGrid.createNewRecord("Contacts");
```

> If the button is not found, check the permissions of the user, the hide rules of the button, and whether you use your own create buttons, as the default create button is the one which is searched.

## Lists

The records of a list (a view of a table) are handled by the `Grid` module. It works with the Power Apps grid and with the read-only grid. Counting starts at **0** here too.

```ts
await xrmTest.Navigation.openEntityList("account");

const rendered = await xrmTest.Grid.getRenderedRecordCount();
await xrmTest.Grid.selectNthRecord(1);
await xrmTest.Grid.openNthRecord(0);
```

`getRenderedRecordCount` counts the rows which are drawn. A big list draws only the rows which fit on the screen, so this is not the total number of records.

## In plain language

Counting starts at **1** in sentences:

```markdown
## Subgrids
- Open the account "Contoso"
- The subgrid Contacts has at least 1 record
- The subgrid Contacts has 2 records
- Contacts has at least 1 record
- The subgrid Opportunities is empty
- Refresh the subgrid Contacts
- Open record 2 of the subgrid Contacts
- Open the account "Contoso"
- Open the first record of Contacts
- Open the account "Contoso"
- Add a new record in the subgrid Contacts
```

Use the label of the subgrid, or its control name. For lists:

```markdown
## Lists
- Show all accounts
- The list shows at least 3 records
- Select record 2 of the list
- Open record 1 of the list
```

The other ways to count are `at most`, `more than`, `less than`, `exactly`, and `no records`. See [16_StepCatalog.md](./16_StepCatalog.md).

In Spanish:

```markdown
## Subcuadrículas
- Abrir la cuenta "Contoso"
- La subcuadrícula Contactos tiene 2 registros
- Contactos tiene al menos 1 registro
- La subcuadrícula Oportunidades está vacía
- Actualizar la subcuadrícula Contactos
- Abrir el primer registro de Contactos
- Abrir la cuenta "Contoso"
- Añadir un nuevo registro en la subcuadrícula Contactos
```
