# Sections

Sections are used for getting their visibility state.

## Hidden state

You need the name of the tab and the name of the section. `npx d365-test describe account` lists them (for example `SUMMARY_TAB` and `ACCOUNT_INFORMATION`).

```ts
const { isVisible } = await xrmTest.Section.get("SUMMARY_TAB", "ACCOUNT_INFORMATION");
```

`isVisible` is only true if the section **and** its tab are visible. If the tab or the section does not exist, an error says so.

## In plain language

Sections are found by label or name. If two sections have the same label, name the tab as well:

```markdown
## Sections
- Create a new account
- The section "Partner Details" is hidden
- The section Billing of tab Details is visible
- The section Billing is visible
```

In Spanish:

```markdown
## Secciones
- Crear una nueva cuenta
- La sección "Detalles de socio" está oculta
- La sección Facturación de la pestaña Detalles es visible
```
