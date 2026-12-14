# Buttons

Buttons of the command bar can be clicked, and checked for their visibility. Buttons which do not fit into the command bar are in the "more commands" menu (the three dots). The library opens this menu for you, if it does not find the button first.

This also works for the command bars of subgrids.

## Click

A button is found by its label, by its data-id, or by a CSS selector which you write yourself. If several buttons match, the first one which is **visible** is clicked.

### By label

The label is the text which you see in the Dynamics 365 UI. It depends on the language of the user.

```ts
await xrmTest.Button.click({ byLabel: "Create Document" });
```

A label also matches if the button adds a keyboard shortcut to it, like `Save (CTRL+S)`, so `{ byLabel: "Save" }` finds the save button.

### By data-id

Data-ids do not depend on the language. You find them in the DOM with the developer tools of your browser:

```ts
await xrmTest.Button.click({ byDataId: "account|NoRelationship|Form|mscrmaddons.am.form.createworkingitem.account" });
```

### By a selector of your own

```ts
await xrmTest.Button.click({ custom: "button[data-id*='DeletePrimaryRecord']" });
```

### Without the more commands menu

By default the menu is opened if a button is not found. To turn this off, pass `false` as second parameter:

```ts
await xrmTest.Button.click({ byLabel: "Save" }, false);
```

If the button is not found, the error names what was searched and what to check: the label or data-id, the permissions of the user, and the display rules of the button.

## Is a button visible

```ts
const canDeactivate = await xrmTest.Button.isVisible({ byLabel: "Deactivate" });
```

## Which buttons exist

If you do not know how a button is called, list the buttons which are visible right now:

```ts
const buttons = await xrmTest.Button.list();
// [{ label: "Save (CTRL+S)", dataId: "..." }, ...]
```

`npx d365-test describe account` prints them too.

## In plain language

```markdown
## Buttons
- Open the account "Contoso"
- The button "Deactivate" is visible
- The button "Activate" is not visible
- Click on Refresh
- Click the button "Check Credit"
- Click the button "Delete"
- Cancel the dialog
```

Buttons are found by their label, also inside the more commands menu. If the button is not found, the message lists the buttons which are visible.

In Spanish:

```markdown
## Botones
- Abrir la cuenta "Contoso"
- El botón "Desactivar" es visible
- El botón "Activar" no es visible
- Hacer clic en Actualizar
- Pulsar el botón "Comprobar crédito"
- Pulsar el botón "Eliminar"
- Cancelar el diálogo
```
