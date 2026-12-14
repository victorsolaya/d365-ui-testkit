# Entity

These are functions for dealing with the record on the form which is open.

## Save

Saves the record and returns its id. This works for normal forms and for quick create forms.

```ts
const id = await xrmTest.Entity.save();
```

> This does not click the save button. It calls the save function of the client API, so business rules and plugins run as usual.

If Dynamics 365 finds duplicates, the duplicate detection dialog is closed and an error is thrown. To ignore duplicates and save anyway, pass `true`:

```ts
const id = await xrmTest.Entity.save(true);
```

## Get the id

Gets the id of the record. Xrm returns it as it is, usually with curly braces.

```ts
const id = await xrmTest.Entity.getId();
```

## Get the table name

Gets the logical name of the table of the record.

```ts
const logicalName = await xrmTest.Entity.getEntityName();
```

## Get an entity reference

Gets a reference to the record.

```ts
const { entityType, id, name } = await xrmTest.Entity.getEntityReference();
```

The returned object has the shape `{ entityType: string, id: string, name: string }`. `name` is the value of the primary name column.

## Refresh

Reloads the data of the form. Pass `true` to save unsaved changes first:

```ts
await xrmTest.Entity.refresh(false);
```

The second parameter is `ignoreDuplicateCheck`, as for `save`.

## Delete

Deletes the record.

```ts
await xrmTest.Entity.delete();
```

> This uses the delete button of the form and confirms the dialog. The user needs permission to delete.

To delete without the form, for example in a cleanup, use the Web API: `await xrmTest.WebApi.deleteRecord("account", id)`.

## Activate and deactivate

```ts
await xrmTest.Entity.deactivate();
await xrmTest.Entity.activate();
```

> These use the buttons of the form and accept the dialog which asks for confirmation.

## No submit

If you only open a create form and type data, you may not want to save it. When you then navigate away, Dynamics 365 asks whether to leave the page with unsaved data.

```ts
await xrmTest.Form.noSubmit();
```

This sets the submit mode of all attributes to `never`, so nothing would be saved and Dynamics 365 shows no prompt. `xrmTest.Entity.noSubmit()` does the same, but is deprecated. The navigation functions also handle the prompt, see [02_Navigation.md](./02_Navigation.md).

## The form

The `Form` module knows more about the form which is open:

```ts
// Is there unsaved data?
const dirty = await xrmTest.Form.isDirty();

// Which forms does the table have, and which is open?
const forms = await xrmTest.Form.getAvailableFormSelectorItems();
const current = await xrmTest.Form.getCurrentFormSelectorItem();

// Switch to another form, by name or by id
await xrmTest.Form.switch({ byName: "Account for Interactive experience" });

// Everything on the form: attributes with types, values and options, controls, tabs and sections
const description = await xrmTest.Form.describe();
```

`Form.describe` is what the plain language steps use for finding fields by their label.

## In plain language

```markdown
## Records
- Create a new account
- Set Account Name to "Contoso {{random}}"
- The form has unsaved changes
- Save
- The record is saved
- Remember the record as customer
- Refresh the form
- Deactivate the record
- Activate the record
- Open the record {{customer}}
- Delete the record
```

Saving while ignoring duplicates, and expecting that saving is refused:

```markdown
## Saving
- Create a new account
- Saving fails with "Account Name"
- Set Account Name to "Contoso {{random}}"
- Save the record ignoring duplicates
- The record is saved
- Remember the record as customer

### Cleanup
- Delete {{customer}} via API
```

In Spanish:

```markdown
## Registros
- Crear una nueva cuenta
- Establecer Nombre de cuenta a "Contoso {{aleatorio}}"
- El formulario tiene cambios sin guardar
- Guardar
- El registro está guardado
- Recordar el registro como cliente
- Actualizar el formulario
- Desactivar el registro
- Activar el registro
- Eliminar el registro
```
