# Controls

A control is how an attribute is shown on the form. Controls can be checked for their disabled state, their hidden state and their choices (to check if filtering works).

## Hidden and disabled state

```ts
const { isVisible, isDisabled, label } = await xrmTest.Control.get("creditlimit");
```

`isVisible` is only true if the control, its section and its tab are visible. `isDisabled` is true for locked controls. `label` is the label as shown on the form. The parameter is the **name of the control**, which is usually the logical name of the attribute. If the form has no such control, an error says so.

## Options

The options which a control offers now, which may be fewer than the attribute has if a script filters them:

```ts
const options = await xrmTest.Control.getOptions("industrycode");
// [{ text: "Accounting", value: 1 }, ...]
```

`value` is a number. All options of the attribute, regardless of filters, come from `xrmTest.Attribute.getOptions`.

## In plain language

```markdown
## Control states
- Create a new account
- Open the Details tab
- Credit Limit is editable
- Set Credit Hold to Yes
- Credit Limit is locked
- Main Phone is visible
- Main Phone is not locked
- Account Name is required
- Main Phone is optional
- Shipping Method has the options "DHL", "FedEx"
- Shipping Method does not have the option "UPS"

## Required levels
- Create a new contact
- Last Name is required
- First Name is recommended
- Email is optional
```

All checks wait until the expected state is reached, see [15_NaturalLanguage.md](./15_NaturalLanguage.md).

In Spanish:

```markdown
## Estados de controles
- Crear una nueva cuenta
- Límite de crédito es editable
- Establecer Suspensión de crédito a Sí
- Límite de crédito está bloqueado
- Nombre de cuenta es obligatorio
- Teléfono principal es opcional
- Método de envío tiene las opciones "DHL", "FedEx"
- Método de envío no tiene la opción "UPS"
```
