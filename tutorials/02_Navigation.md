# Navigation

There is support for opening apps, create forms, update forms, quick create forms, lists, and for anything else which the Xrm client API can navigate to.

All of these calls use the client API of Dynamics 365 instead of clicking, and wait until the page is fully loaded and idle again before they return. This is what makes tests fast and robust.

## Open apps

By name, as it is shown in the app switcher, or by its unique name:

```ts
const appId = await xrmTest.Navigation.openAppByName("Sales Hub");
```

It returns the id of the app. Names are matched without regard to case and accents. If the name is not found, the error lists the closest names.

By id, which you find in the URL of the app, in the parameter `appid`:

```ts
await xrmTest.Navigation.openAppById("3a5ff736-45a5-4318-a05e-c8a98761e64a");
```

You can also open an app while signing in, with the `appId` property of `open`.

## Open create forms

Opening a create form needs the logical name of the table:

```ts
await xrmTest.Navigation.openCreateForm("account");
```

To open a specific form of the table, pass its id:

```ts
await xrmTest.Navigation.openCreateForm("account", { formId: "9f3e3b4f-0f6f-4c3f-9d4f-2a1c1f0a7c11" });
```

## Open update forms

Opens a form with an existing record. It works like `openCreateForm`, with the id of the record as second parameter:

```ts
await xrmTest.Navigation.openUpdateForm("account", "83702a07-d3eb-4774-bdab-1d768a2f94d6");
```

If you only know the name of the record, let the library look it up. The name has to be unique:

```ts
const reference = await xrmTest.Navigation.openRecordByName("account", "Contoso");
// reference is { entityType: "account", id: "...", name: "Contoso" }
```

The table can be given by logical name or by display name (`"account"`, `"Account"`, `"Accounts"`).

### Unsaved changes

If the form which is open has unsaved changes, Dynamics 365 asks whether to leave the page. All navigation functions handle this dialog and discard it by default. Pass `popUpAction: "confirm"` as the last parameter to confirm it instead:

```ts
await xrmTest.Navigation.openUpdateForm("account", id, { popUpAction: "confirm" });
```

**Auto save:** if it is on in the organization, which is the default of D365, changes to an existing record are saved without asking when you leave the form. `popUpAction` has no effect then.

If you do not want to save and do not want a dialog at all, call `await xrmTest.Form.noSubmit()` before you leave.

## Open quick create

The quick create form is opened like a create form, with the logical name of the table:

```ts
await xrmTest.Navigation.openQuickCreate("account");

// This executes inside the quick create form
await xrmTest.Attribute.setValue("name", "Test name");

// For quick create forms, save returns the id of the record which was created
const id = await xrmTest.Entity.save();
```

## Open lists

```ts
await xrmTest.Navigation.openEntityList("account");

// A specific view
await xrmTest.Navigation.openEntityList("account", "00000000-0000-0000-00aa-000010001001");
```

Records of the list are opened or selected with the `Grid` module, see [06_Subgrids.md](./06_Subgrids.md).

## Other navigation options

`navigateTo` gives you everything which `Xrm.Navigation.navigateTo` offers: entity lists, entity records, HTML web resources, custom pages and dashboards.

```ts
await xrmTest.Navigation.navigateTo({
    pageType: "entitylist",
    entityName: "account"
});

await xrmTest.Navigation.navigateTo({
    pageType: "entityrecord",
    entityName: "account",
    entityId: id
});
```

The second parameter takes the navigation options of Xrm, the third one the `popUpAction` as above. If you open a dialog (`target: 2`), `navigateTo` returns as soon as the dialog is open, as Dynamics 365 only finishes the call when the dialog is closed.

## In plain language

```markdown
## Navigation
- Open the app "Sales Hub"
- Create a new account
- Open a new contact form
- Open the quick create for contact
- Open the list of accounts
- Show all accounts
- Select record 2 of the list
- Open record 2 of the list
- Open the list of accounts
- Open the first record
- Open the contact named "Jane Doe"
- Open the account "Contoso"
- Switch to the form "Account for Interactive experience"
- Open the tab Details
```

Counting starts at 1 in sentences. An app is opened by its name, unique name or id. The names of tables can be logical or display names. A remembered record is opened with `Open the record {{customer}}`, see [15_NaturalLanguage.md](./15_NaturalLanguage.md).

In Spanish:

```markdown
## Navegación
- Abrir la aplicación "Centro de ventas"
- Crear una nueva cuenta
- Abrir un nuevo contacto
- Abrir la lista de cuentas
- Mostrar todas las cuentas
- Abrir el primer registro
- Abrir el contacto llamado "Jane Doe"
- Abrir la cuenta "Contoso"
- Ir a la pestaña Detalles
```
