# Tabs

Tabs do not have to be opened for getting or setting values. However, you may want to open them for your IFrames to load correctly, as hidden tabs are not loaded when a form starts.

The name of a tab is its **name** on the form (for example `SUMMARY_TAB`), not its label. `npx d365-test describe account` lists both.

## Open

Expands the tab:

```ts
await xrmTest.Tab.open("DETAILS_TAB");
```

If the tab does not exist, an error says so.

## State

```ts
const { isVisible, isExpanded, label } = await xrmTest.Tab.get("SUMMARY_TAB");
```

`isVisible` tells whether the tab is shown, `isExpanded` whether it is the open one, and `label` is how the tab is called on the form.

## In plain language

Here tabs are found by their label or their name:

```markdown
## Tabs
- Create a new account
- Open the tab Details
- Go to the Details tab
- The Details tab is visible
- The tab Details is expanded
- The tab Summary is collapsed
- The tab Administration is hidden
```

In Spanish:

```markdown
## Pestañas
- Crear una nueva cuenta
- Abrir la pestaña Detalles
- Ir a la pestaña Detalles
- La pestaña Detalles es visible
- La pestaña Administración está oculta
```
