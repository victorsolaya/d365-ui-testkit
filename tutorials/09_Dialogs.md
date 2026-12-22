# Dialogs

This module handles the default dialogs of Dynamics 365, such as confirm and alert dialogs.

The duplicate detection dialog is handled by `xrmTest.Entity.save`, and the dialog which asks about unsaved changes by the navigation functions, so you rarely need to deal with them yourself.

## Is a dialog open

```ts
const { isOpen, title, text } = await xrmTest.Dialog.get();
```

`isOpen` is false if there is no dialog. `title` and `text` are what the dialog shows.

## Confirm and cancel

```ts
await xrmTest.Dialog.confirm();
await xrmTest.Dialog.cancel();
```

Both wait for the dialog to appear. The time is the `timeout` of the settings, or the one you pass in milliseconds: `await xrmTest.Dialog.confirm(5000)`. If no matching button shows up in time, an error is thrown.

## Your own dialogs

For custom dialogs, use the `page` object of Playwright, which you get from `launch`, or as `xrmTest.page`. It allows you to work with the browser directly:

```ts
await xrmTest.page.getByRole("button", { name: "Continue" }).click();
```

## In plain language

```markdown
## Dialogs
- Open the account "Contoso"
- Click the button "Delete"
- A dialog is open
- The dialog says "Do you want to delete this record?"
- Cancel the dialog
- No dialog is open
- Click the button "Delete"
- Confirm the dialog
```

In Spanish:

```markdown
## Diálogos
- Abrir la cuenta "Contoso"
- Pulsar el botón "Eliminar"
- Aparece un diálogo
- El diálogo dice "¿Desea eliminar este registro?"
- Cancelar el diálogo
- No aparece ningún diálogo
- Pulsar el botón "Eliminar"
- Confirmar el diálogo
```
