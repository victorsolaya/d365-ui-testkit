# Attributes

When interacting with Dynamics 365, one of the core tasks is to set values on records.

The library makes this easy by passing plain values to the `setValue` function of the client API, the same way your form scripts do it. This has some advantages over typing into the controls:

- There are no problems with new or custom controls. The values are set as in all of your form scripts.
- The localization of choice controls does not matter, as you pass values and not labels.
- PCF controls do not need special handling.

> Before a value is set, the SDK is asked whether the attribute has at least one visible and unlocked control. If not, an error is thrown, as a user could not set the value either. Pass `forceValue: true` to skip this check.

The names in this tutorial are logical names (`name`, `creditlimit`). In plain language you can use the labels.

## Get the required level

```ts
// Either "none", "recommended" or "required"
const requiredLevel = await xrmTest.Attribute.getRequiredLevel("name");
```

## Get a value

```ts
const value = await xrmTest.Attribute.getValue("name");
```

Date values come back as `Date` objects. Lookups come back as arrays of `{ id, name, entityType }`. An empty field is `null`. If the attribute is not on the form, an error says so.

## Get the options

```ts
const options = await xrmTest.Attribute.getOptions("customertypecode");
// [{ text: "Customer", value: 3 }, ...]
```

These are all options of the attribute. A script may hide some of them in the control, see [04_Controls.md](./04_Controls.md).

## Set values

A single value:

```ts
await xrmTest.Attribute.setValue("name", "Test name");
```

Several at once. The keys are the logical names:

```ts
await xrmTest.Attribute.setValues({
    // Text or memo field
    name: "Test name",
    // Choice
    customertypecode: 3,
    // Two options
    creditonhold: true,
    // Decimal, number or currency
    creditlimit: 123.12,
    // Date
    lastonholdtime: new Date(),
    // Lookup
    primarycontactid: [{ entityType: "contact", id: contactId, name: "Jane Doe" }]
});
```

To clear a field, set `null`.

After each value the library waits for a settle time, so that `onChange` handlers can run. It is 500 ms. Pass another time in milliseconds, or an object, as last parameter:

```ts
await xrmTest.Attribute.setValue("name", "Test name", 1000);
await xrmTest.Attribute.setValue("name", "Test name", { settleTime: 1000, forceValue: true });
await xrmTest.Attribute.setValues({ name: "Test name", creditlimit: 5000 }, { settleTime: 1000 });
```

### Lookups by name

Lookups need the id of the record. If you only know its name, let the library find it, like a user would do it:

```ts
const reference = await xrmTest.Attribute.setLookupByName("primarycontactid", "Jane Doe");
```

The name has to be unique. It returns the reference which was set. For lookups which point to several tables, pass the table as third parameter: `setLookupByName("customerid", "Contoso", "account")`.

### Values from a file

If you want to change values without changing the test, keep them in a JSON file and pass the parsed object.

`accountValues.json`:

```json
{
    "name": "Test name",
    "customertypecode": 3,
    "creditonhold": false,
    "creditlimit": 123.12
}
```

`account.spec.ts`:

```ts
import { readFile } from "node:fs/promises";

const values = JSON.parse(await readFile("accountValues.json", "utf8"));

await xrmTest.Attribute.setValues(values);
```

## In plain language

You use the label of the field, and the value in the way you would say it:

```markdown
## Set values
- Create a new account
- Set Account Name to "Contoso {{random}}"
- Enter "555 0100" in Main Phone
- Select "Customer" in Relationship Type
- Set Credit Limit to 50000
- Set Primary Contact to "Jane Doe"
- Open the Details tab
- Set Credit Hold to Yes
- Set Last On Hold Time to today + 7 days
- Clear Main Phone
```

Many fields at once, as a nested list or a table:

```markdown
## Fill in a form
- Create a new account
- Fill in the form:
  - Account Name: Contoso {{random}}
  - Main Phone: 555 0100
  - Relationship Type: Customer
  - Primary Contact: Jane Doe
```

Checking and remembering values:

```markdown
## Check values
- Create a new account
- Set Account Name to "Contoso"
- Account Name is "Contoso"
- Credit Limit is required
- Main Phone is empty
- Account Name is not "Fabrikam"
- Remember the value of Account Name as company
```

Values are converted to what the field expects: numbers, yes/no, option labels, lists for multi-select fields, dates and lookups by the name of the record. The rules are in [15_NaturalLanguage.md](./15_NaturalLanguage.md).

In Spanish:

```markdown
## Establecer valores
- Crear una nueva cuenta
- Establecer Nombre de cuenta a "Contoso {{aleatorio}}"
- Escribir "555 0100" en Teléfono principal
- Seleccionar "Cliente" en Tipo de relación
- Poner Límite de crédito a 50000
- Establecer Contacto principal a "Jane Doe"
- Vaciar Teléfono principal
- Nombre de cuenta es "Contoso {{aleatorio}}"
- Límite de crédito es obligatorio
```
