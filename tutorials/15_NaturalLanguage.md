# Natural language scenarios

Tests can be written as Markdown files in plain English or Spanish. A scenario file is the test: there are no selectors, no code and no waiting logic in it.

The engine behind it is deterministic. Every sentence is matched against a fixed catalog (see [16_StepCatalog.md](./16_StepCatalog.md)), and the same file always does the same thing. A sentence which matches nothing fails, nothing is guessed. No AI is involved when a test runs.

## A first file

Scenario files end with `.d365.md`. Put them in a folder, by default `scenarios/`.

```markdown
---
app: Sales Hub
tags: regression
---
# Accounts

Notes below the title are ignored. Use them to explain what the file is about.

## Background
- Create a new account

## The credit limit is locked while the account is on credit hold @smoke
- Open the Details tab
- Set Credit Hold to Yes
- Credit Limit is locked

## Create an account @smoke
- Fill in the form:
  - Account Name: Contoso {{random}}
  - Relationship Type: Customer
- Save
- The record is saved
- Remember the record as customer
- Account Name is "Contoso {{random}}"

### Cleanup
- Delete {{customer}} via API
```

Run it with `npx d365-test run`. Check it without a browser with `npx d365-test check`. Both are described in [17_CommandLine.md](./17_CommandLine.md).

## The structure of a file

| Part | What it is |
| --- | --- |
| Front matter | Optional, between two `---` lines at the very top. `app:` is the app to open (name, unique name or id). `tags:` are tags for all scenarios of the file. |
| `# Title` | The first first-level heading is the name of the feature. Without it, the file name is used. `Feature:` / `Funcionalidad:` in front of the name is dropped. Tags may follow the name. |
| Text below the title | Description, ignored by the engine. |
| `## Name` | Starts a scenario. A prefix like `Scenario:` or `Escenario:` is dropped. |
| `## Background` | Steps which run before every scenario of the file. |
| `### Cleanup` | Inside a scenario: steps which always run after it, also when it failed. |
| `## Cleanup` | At the second level, its steps run after every scenario of the file. |
| List items | One item is one step. |

One scenario for several sets of values: see [Scenario outlines](#scenario-outlines).

### Front matter

```yaml
---
app: Sales Hub
tags: smoke, regression
---
```

`tags:` takes tags separated by commas or spaces, with or without `@`. `language:` is `en`, `es`, `de`, `fr` or `pt`. Values may be put in quotes. Other keys are accepted and ignored.

### Tags

Tags are written behind the name of a scenario, or behind the title for the whole file: `## Create an account @smoke @sales`. They are case-insensitive and may contain letters, digits, `_` and `-`.

| Tag | Effect |
| --- | --- |
| `@skip` | The scenario (or all scenarios of the file) is not run and is reported as skipped. |
| `@only` | Only the scenarios with this tag run in the file, the others are skipped. Put it on scenarios. |
| anything else | Used for selecting: `npx d365-test run --tags smoke`, `--exclude-tags slow`. With Playwright Test: `npx playwright test --grep @smoke`. |

With Playwright Test, `@only` works like `test.only`, so it applies to the whole run, not only to its file.

### Background and cleanup

`## Background` runs before each scenario. Its English names are `Background`, `Setup`, `Preconditions`, `Before each`, `Before each scenario`. In Spanish: `Antecedentes`, `Contexto`, `Preparación`, `Precondiciones`, `Antes de cada escenario`.

Cleanup runs after the scenario, even if a step failed, and each cleanup step gets its chance even if an earlier one fails. English names: `Cleanup`, `Clean up`, `Teardown`, `After each`, `After each scenario`. Spanish: `Limpieza`, `Después de cada escenario`.

The cleanup of the scenario runs first, then the cleanup of the file. Variables of the scenario are still available in both, so `Delete {{customer}} via API` works.

If the background fails, the steps of the scenario are skipped and the cleanup still runs.

### What counts as a step

- List items with `-`, `*`, `+`, or numbered (`1.`, `1)`). A leading check box (`[ ]`, `[x]`) is ignored.
- Lines in the style of Gherkin, even without a list marker: lines which start with `Given`, `When`, `Then`, `And`, `But` (Spanish: `Dado`, `Dada`, `Cuando`, `Entonces`, `Y`, `Pero`).
- Those keywords are also dropped from the start of a sentence. So are `I`, `we`, `the user` (Spanish: `yo`, `el usuario`). Trailing dots and semicolons are dropped too.
- Block quotes (`>`) in a scenario do nothing either, but are shown with its result. The AI writes there what it could not express.
- Everything else is a note and ignored: plain paragraphs, HTML comments (`<!-- -->`) and fenced code blocks.

```markdown
## Gherkin style
Given I create a new account
When I set Account Name to "Contoso"
And I save the record
Then the record is saved
```

Use headings below the second level (`###`) to group steps. They have no effect, except for `### Cleanup`.

## Tables and nested lists

Some steps need rows of data: `Fill in the form`, and `Create ... via API`, `Update ... via API` and `Check ... via API`. Give the rows as a nested list of `name: value`:

```markdown
## Rows as a nested list
- Create a new account
- Fill in the form:
  - Account Name: Contoso {{random}}
  - Main Phone: 555 0100
  - Primary Contact: Jane Doe
```

Or as a Markdown table below the step. Add the header and the separator row:

```markdown
## Rows as a table
- Create a new account
- Fill in the form

  | Field | Value |
  | --- | --- |
  | Account Name | Contoso {{random}} |
  | Main Phone | 555 0100 |
```

Nested list items are read as rows when the step ends with a colon, or when it is a step which needs rows. A `:` or `=` separates name and value, and the value may contain further colons (`Last On Hold Time: 2026-01-31 14:30`). To write a `|` inside a table cell, escape it as `\|`.

For `Create ... via API`, the names are logical column names, because the Web API does not know labels:

```markdown
## Test data through the API
- Create an account via API as customer:
  - name: Fabrikam {{random}}
  - creditonhold: false
  - numberofemployees: 25
- Open the record {{customer}}
```

In these rows, `true` and `false` are written as booleans, plain numbers as numbers, `null` or nothing as null, and everything else as text. Put a value in quotes to force text. A remembered record sets a lookup, so related records are created one after the other:

```markdown
## Related records
- Create an account via API as company:
  - name: Fabrikam {{random}}
- Create a contact via API as person:
  - lastname: Doe
  - parentcustomerid: {{company}}
- Open the record {{person}}

### Cleanup
- Delete all test data
```

A remembered record can be changed and checked without a form, also for columns which no form shows. Checks wait for plug-ins and flows, up to `assertTimeout`:

```markdown
## What happens behind the form
- Create an account via API as customer:
  - name: Fabrikam {{random}}
- Update {{customer}} via API:
  - creditonhold: true
- Check {{customer}} via API:
  - creditonhold: true
  - creditlimit: empty
- {{customer}} has no contacts via API

### Cleanup
- Delete all test data
```

Often the values don't matter, only that the records are there. One sentence is enough for that:

```markdown
## A customer with contacts
- Prepare an account with 3 contacts and an opportunity as customer
- Open the record {{customer}}
- The subgrid Contacts has 3 records

### Cleanup
- Delete all test data
```

The records are named after `{{random}}`, the logical name of their table and a number: `{{random}} account`, `{{random}} contact 1`, `{{random}} contact 2`. Columns of the first record can be listed below the step, as above. They are related through the usual lookup, such as the customer. If a table has several lookups and none of them is the usual one, the step fails and lists them instead of guessing.

"Delete all test data" removes everything the scenario created via API, the last record first. Records of a many-to-many relationship are linked with `Link {{account}} with {{lead}} through accountleads_association`.

## Quoting

Write names and values in double quotes when they have several words next to words of the sentence, or contain words like `to`, `in`, `is`, `a`, `en`, `es`. Without quotes the engine can not tell where a name ends.

```markdown
## Quotes
- Create a new account
- Set "Number of Employees" to 25
- Set Description to "Prefers delivery to the warehouse"
- Select "Preferred Customer" in Relationship Type
- Enter "Contoso" in Account Name
```

All these quotes work: `"..."`, `“...”`, `«...»` and `` `...` ``. Single quotes count only when they enclose whole words, so apostrophes (`can't`) are safe.

In tables and lists of values, quotes around the whole value are no part of it. For a value which has quotes of its own around it, use others outside: `«"All"»`.

A quoted value is always taken literally. An unquoted `empty` clears a field, but `"empty"` writes the word.

Several values in a row are a list: `"DHL", "FedEx"`. A text field has only one value, so there they are written and compared as they are, with their quotes. Steps "via API" always join them: `DHL, FedEx`.

## How things are found

Every name in a sentence is the **label as the user sees it**, or the logical name. Case and accents do not matter, so `account name`, `Account Name` and `name` all find the same field.

| What | Found by | Notes |
| --- | --- | --- |
| Field | Label of its control, logical name, or control name | If a label exists more than once, the visible one wins. If it is still ambiguous, the message lists the logical names to use. |
| Tab | Label or name | `Open the tab Details`, `Go to the Details tab` |
| Section | Label or name | Add the tab if several sections have the same label: `The section Billing of tab Details is visible` |
| Subgrid | Label or control name | `Open the first record of Contacts` |
| Button | Label of a command bar button, also inside the "more commands" menu, or its data-id | A shortcut in the label, like `Save (CTRL+S)`, is ignored. |
| Table | Logical name, display name or plural name | `account`, `Account` and `Accounts` work. Display names work in all languages of the environment. |
| App | Name, unique name or id | |
| Record | By its primary name (has to be unique), by id, or as a remembered `{{variable}}` | |

If a name is not found, the message says so with a "did you mean". The exact names of a form come from the command line:

```bash
npx d365-test describe account
```

## Values by field type

The value in the sentence is converted to what the field expects, depending on the type of the field.

| Field type | What you can write | Notes |
| --- | --- | --- |
| Text, multiple lines | Any text | |
| Whole number, decimal, currency | `50000`, `1500.75`, `1500,75`, `1.234,56`, `1,234.56` | Currency signs, spaces and `%` are ignored. A whole number field refuses decimals. `1.500` and `1,500` are refused, as they can mean 1500 or 1.5. |
| Two options (yes/no) | `Yes`, `No`, `true`, `false`, `on`, `off`, `1`, `0`; in Spanish `Sí`, `No`, `verdadero`, `falso` | The labels of the two options work too. |
| Choice | The label of the option, or its number | An unknown option lists the available ones. If two options have the same label, use the number. |
| Choices (multi-select) | `"Retail", "Finance"`, or `Retail, Finance`, or `Retail and Finance` (Spanish `y`) | Order does not matter when checking. |
| Date and time | See below | |
| Lookup | The name of the record, its id, or a remembered record | See below. |
| Clear | `empty`, `blank`, `nothing`, `none`, `null`; in Spanish `vacío`, `vacía`, `nada`, `nulo` | Only unquoted. |

### Dates

| Written as | Means |
| --- | --- |
| `2026-12-31` | The day |
| `2026-12-31 14:30` or `2026-12-31T14:30` | Day and time |
| `31/12/2026`, `31.12.2026`, `31-12-2026` | The day, day first |
| `31/12/2026 14:30` | Day and time, day first |
| `today`, `tomorrow`, `yesterday`, `now` | Relative to the machine which runs the test. Spanish: `hoy`, `mañana`, `ayer`, `ahora`. |
| `today + 7 days`, `today - 3`, `hoy + 7 días` | Days added or taken away |

A date without a time is midnight in the time zone of the machine, or in the `timezone` of the [configuration file](./17_CommandLine.md#the-configuration-file). Checks compare only the day when no time is given. With a time, they accept a difference of under a minute.

```markdown
## Dates
- Create a new account
- Set Last On Hold Time to 2026-12-31
- Last On Hold Time is "31/12/2026"
- Set Last On Hold Time to today + 7 days
- Last On Hold Time is after today
```

### Lookups

```markdown
## Lookups
- Create a new account
- Set Primary Contact to "Jane Doe"
- Primary Contact is "Jane Doe"
- Primary Contact is not "John Smith"
```

The lookup is filled like a user would: the engine searches the record by its primary name in the table the lookup points to. The name has to be unique, otherwise the step fails and says how many records it found. For lookups which point to several tables, the name has to exist in only one of them.

Use a remembered record if names are not unique. An id works too, for lookups which point to one table:

```markdown
## Lookups with remembered records
- Create a contact via API as person:
  - lastname: Lovelace {{random}}
- Create a new account
- Set Primary Contact to {{person}}
- Primary Contact is {{person}}

### Cleanup
- Delete {{person}} via API
```

## Variables

A variable is written `{{name}}` and can be used inside any sentence, quoted or not, and inside table cells. Names may contain letters, digits, `_` and `.`.

### Built in variables

| English | Spanish | Value |
| --- | --- | --- |
| `{{today}}` | `{{hoy}}` | Today as `2026-12-31` |
| `{{tomorrow}}` | `{{mañana}}` | Tomorrow |
| `{{yesterday}}` | `{{ayer}}` | Yesterday |
| `{{now}}` | `{{ahora}}` | Now, as ISO timestamp |
| `{{random}}` | `{{aleatorio}}` | Six random letters and digits |
| `{{timestamp}}` | | Milliseconds since 1970 |
| `{{guid}}` | | A new GUID. `{{uuid}}` is the same |
| `{{env.NAME}}` | | The environment variable `NAME` (case-sensitive). The passwords, secrets and keys of the testkit are refused, as they would end up in reports |

A backslash in front makes it a normal text: `Set Website to "\{{name}}"` enters `{{name}}`.

`{{random}}`, `{{timestamp}}` and `{{guid}}` are sticky: they have one value for the whole scenario. That is why this works, the name is written and later checked with the same value:

```markdown
## Sticky random
- Create a new account
- Set Account Name to "Contoso {{random}}"
- Save
- Account Name is "Contoso {{random}}"
```

Every scenario gets its own value, so repeated runs do not collide. `{{random}}` and `{{aleatorio}}` are two different names with two different values, so do not mix them in one scenario.

### Your own variables

| Step | What it stores |
| --- | --- |
| `Define variable company as "Contoso {{random}}"` | A text |
| `Remember the record as customer` | The open record (it has to be saved) |
| `Remember the value of Account Name as company` | The current value of a field |
| `Create an account via API as customer` | The new record |

A remembered record has the properties `id`, `name` and `entityType`: `{{customer.id}}`, `{{customer.name}}`. Used as text it is its name. Used in a lookup, in `Open the record {{customer}}` or `Delete {{customer}} via API`, it is the record itself.

```markdown
## Own variables
- Define variable company as "Contoso {{random}}"
- Create a new account
- Set Account Name to {{company}}
- Save
- Remember the record as customer
- Remember the value of Account Name as name
- Open the record {{customer}}
- Account Name is {{name}}

### Cleanup
- Delete {{customer}} via API
```

Variables start empty in every scenario. `npx d365-test check` reports a variable which is used before it is defined. Variables for all scenarios can be set in `d365-test.config.json` (`variables`) or, with Playwright Test, in `use.d365.variables`.

## Checks wait

Every check waits until the expected state is reached, or until `assertTimeout` has passed (5 seconds by default). Business rules, scripts and plugins need a moment, so there is no need for `Wait 2 seconds`.

```markdown
## Checks
- Create a new account
- Open the Details tab
- Set Credit Hold to Yes
- Credit Limit is locked
- Credit Limit is not required
- Main Phone is empty
- Set "Number of Employees" to 25
- Number of Employees is at least 20
- The tab Details is expanded
- The section Billing of tab Details is visible
- The button "Save" is visible
- Shipping Method has the options "DHL", "FedEx"
- The subgrid Contacts is empty
```

Change the time with `--assert-timeout 15000`, `assertTimeout` in the config file, or `use.d365.assertTimeout` in Playwright Test. Actions (`Set`, `Save`, `Click`) do not use it, they wait for Dynamics 365 to be idle, which is limited by `timeout`.

What can be checked:

| Check | Sentences |
| --- | --- |
| Field state | `is` / `is not` + visible, hidden, locked, editable, required, recommended, optional, empty, filled |
| Field value | `is`, `is not`, `should be`; `is greater than`, `is at least`, `is less than`, `is at most`, `is on or after`, `is on or before`, `is after`, `is before`; `contains`, `starts with`, `ends with` |
| Choices | `has the options "A", "B"`, `does not have the option "C"` |
| Record | `The record is saved`, `The form has unsaved changes`, `Saving fails with "text"` |
| Lists and subgrids | `has 2 records`, `has at least 1 record`, `has at most`, `has more than`, `has less than`, `is empty` |
| Tab, section, button | `is visible`, `is hidden`, tabs also `is expanded`, `is collapsed` |
| Dialogs | `A dialog is open`, `No dialog is open`, `The dialog says "text"` |

The full list with all wordings is in [16_StepCatalog.md](./16_StepCatalog.md).

## What a failure looks like

A failed step stops the scenario, the cleanup runs, and a screenshot of the page is saved:

```text
Failing  scenarios/accounts.d365.md

  Credit limit check
    ✓ Create a new account 0.5s
    ✓ Set Account Name to "Contoso" 0.8s
    ✗ Credit Limit is locked
      Expected "Credit Limit" to be locked, but it is editable
      Screenshot: reports/Failing--Credit_limit_check.png

Failed scenarios:
  ✗ Failing › Credit limit check  (scenarios/accounts.d365.md:6)
      Credit Limit is locked
      Expected "Credit Limit" to be locked, but it is editable

1 scenario(s): 0 passed, 1 failed, 0 skipped  (2.5s)
JUnit report: reports/junit_d365.xml
```

The file and the line of the step are in the message. Messages say what was expected and what was found, and name the closest field, option or sentence when something was not found:

```text
Field "Account Nam" was not found on the account form, neither by label nor by logical name. Did you mean: "Account Name"?
```

A sentence which is not understood is found before any browser is started:

```text
scenarios/accounts.d365.md:5  Step is not understood: Open the moon
      did you mean: Open the app "Sales Hub"
```

## Load time, accessibility and looks

```markdown
## Quality of the form
- Create a new account
- The form loads within 10 seconds
- The form has no critical accessibility violations
- The form looks like "new account"
```

- The load time is measured by loading the open record or list again, until D365 is idle.
- Accessibility is checked with axe (`npm install --save-dev axe-core`). D365 has some problems of its own, for example in its lists. Start with `critical` or `serious` and the form instead of the page.
- The first run takes the picture and fails, so that you look at it. It is saved in `__screenshots__`, commit it. Later runs fail if more than 1% of the picture differs, and write a picture of the differences to the artifacts. Take the pictures on the machine which compares them, as fonts differ between systems. `--update-screenshots` takes them again.

## Power Pages and custom pages

A website is open next to D365 until the scenario ends, with visitors of its own:

```markdown
## A request from the website arrives in D365
- Sign in to the website as Partner
- Open the website "/support"
- On the website, set "Subject" to "Broken {{random}}"
- On the website, click "Submit"
- On the website, "Thank you" is shown
- Open the list of cases
- The list contains "Broken {{random}}"
```

Set `portalUrl` in `d365-test.config.json`. Users sign in with local accounts, whose names and passwords are read from the environment: `D365_UI_TEST_PORTAL_USERNAME_PARTNER` and `D365_UI_TEST_PORTAL_PASSWORD_PARTNER` for "as Partner". Use one user per web role.

Custom pages work the same way: `Open the custom page "Overview"`, then `On the custom page, ...`. Fields and buttons are found by their label, or by the name of the control in Power Apps Studio.

## Other languages

Sentences exist in English, Spanish, [German](./16_StepCatalog.de.md), [French](./16_StepCatalog.fr.md) and [Portuguese](./16_StepCatalog.pt.md). English and Spanish always work. For the others, name the language in the front matter:

```markdown
---
language: de
---
# Firmen

## Firma anlegen
- Erstelle eine neue Firma
- Setze "Firmenname" auf "Contoso {{random}}"
- Speichern
```

## In Spanish

Everything works the same in Spanish: the section names, the sentences, the variables and the values. Both languages can be mixed in one file, as every sentence is matched against both catalogs.

```markdown
---
app: Centro de ventas
---
# Cuentas

## Antecedentes
- Crear una nueva cuenta

## El límite de crédito se bloquea con la suspensión de crédito @smoke
- Abrir la pestaña Detalles
- Establecer Límite de crédito a "1.500,50"
- Establecer Suspensión de crédito a Sí
- Límite de crédito está bloqueado

## Crear una cuenta
- Rellenar el formulario:
  - Nombre de cuenta: Contoso {{aleatorio}}
  - Tipo de relación: Cliente
  - Contacto principal: Jane Doe
- Guardar
- El registro está guardado
- Recordar el registro como cliente
- Nombre de cuenta es "Contoso {{aleatorio}}"
- Establecer Última suspensión a hoy + 7 días

### Limpieza
- Eliminar {{cliente}} por API
```

### Labels and languages

The language of the scenario, of the user and of the environment don't have to be the same. A scenario with Spanish labels also runs for a user who has D365 in English, as long as both languages are installed in the environment.

| What | Names which work |
| --- | --- |
| Tables, fields, options | Logical name, or label in any language of the environment |
| Subgrids | Schema name, label in the language of the user, or name of the listed table in any language if there is only one such subgrid |
| Buttons | Label in the language of the user, `data-id`, or its last part (`Deactivate`). Save, save & close, new, delete, activate, deactivate, assign and refresh also work in English and Spanish. |
| Tabs, sections | Schema name (`SUMMARY_TAB`), or label in the language of the user. D365 does not offer other languages for these. |
| Texts of dialogs and messages | Language of the user |

Schema names work in every language and survive relabeling. `npx d365-test describe account` lists them next to the labels.

If a label exists in several languages with different meanings, the language of the user wins.

## Scenario outlines

One scenario, several sets of values: write the values as `<placeholders>` and list them below a heading "Examples". Every row is a run of its own, with its own result in the reports.

```markdown
## Scenario Outline: Credit limit of a <type>
- Create a new account
- Set Relationship Type to "<type>"
- Open the Details tab
- Credit Limit is <state>

### Examples
| type | state |
| --- | --- |
| Customer | optional |
| Preferred Customer | required |
```

In Spanish: `## Esquema del escenario: ...` and `### Ejemplos`.

## Waiting for flows, workflows and asynchronous plug-ins

Checks wait for a few seconds. For everything which happens later in the background, put "Wait until" in front of a check:

```markdown
- Wait until Status is "Approved" (up to 2 minutes)
- Wait until the subgrid Tasks has 1 record
```

Between the attempts, the form or list is loaded again. A form with unsaved changes is not, so save first. Without a time, one minute is the limit.

## Several users

Sign in once per test user, which saves their session next to the default one:

```bash
npx d365-test login
npx d365-test login --as "Sales Manager"
```

Then switch in the middle of a scenario. Everyone stays on the page where they were:

```markdown
## A discount needs an approval
- Open the account {{customer}}
- Set Description to "Please approve"
- Save
- As "Sales Manager"
- Open the account {{customer}}
- Click the button "Approve"
```

Every scenario starts as the default user. If the files are somewhere else, name them in `users` of `d365-test.config.json`, or in `use.d365.users` for Playwright Test. They grant access as these users, so keep them out of git like the default one.
With `--fake`, the app is only loaded again: the simulated environment has a single user who may do everything.

## Controls with their own markup

Setting a field sets its column, which updates most PCF controls as well. For the others, tell the sentences how the control is used:

```ts
import { defineControl } from "d365-ui-testkit";

defineControl("new_rating", {
    set: (control, value) => control.getByRole("radio", { name: value }).click(),
    get: control => control.locator("[aria-checked='true']").getAttribute("aria-label")
});
```

## Your own sentences

If the catalog is not enough, add a sentence with `defineStep`. It takes the same parts as the built in steps:

```ts
import { defineStep } from "d365-ui-testkit";

defineStep({
    id: "custom.approve",
    category: "other",
    description: { en: "Approves the open quote", es: "Aprueba la oferta abierta" },
    patterns: { en: ["approve ~quote"], es: ["aprobar ~oferta"] },
    examples: { en: ["Approve the quote"], es: ["Aprobar la oferta"] },
    run: async ({ xrm }) => {
        await xrm.Button.click({ byLabel: "Approve" });
        await xrm.Dialog.confirm();
    }
});
```

Call `defineStep` before the scenarios are loaded. Your sentences are tried before the built in ones, so they can replace a built in sentence. The `id` has to be unique.

A step with values takes them from slots in the pattern:

```ts
defineStep({
    id: "custom.discount",
    category: "other",
    description: { en: "Applies a discount to a quote", es: "Aplica un descuento a una oferta" },
    patterns: {
        en: ["(apply|applies) a {percent#} percent discount to ~quote [named ]{name+}"],
        es: ["aplicar un {percent#} por ciento de descuento a la oferta {name+}"]
    },
    examples: {
        en: ["Apply a 10 percent discount to the quote Spring"],
        es: ["Aplicar un 10 por ciento de descuento a la oferta Primavera"]
    },
    run: async ({ xrm }, { percent, name }) => {
        await xrm.Navigation.openRecordByName("quote", name.text);
        await xrm.Attribute.setValue("discountpercentage", Number(percent.text));
    }
});
```

Both sentences then work in a scenario:

```md
## Custom sentences
- Approve the quote
- Apply a 10 percent discount to the quote Spring
- Aplicar un 10 por ciento de descuento a la oferta "Primavera"
```

The scenario above can only be checked and run in a process which has called `defineStep`, see below.

### Pattern syntax

Patterns are matched without regard to case and accents, after the leading `Given`/`When`/`And` and subjects like `I` have been taken off.

| Syntax | Meaning |
| --- | --- |
| `word` | The word, a space matches any amount of white space |
| `(a\|b)` | One of the alternatives. Put longer words first if one is the start of another. |
| `[ optional]` | Optional text, spaces inside belong to it |
| `~` | An optional article (`the`, `a`, `my`; `el`, `la`, `un`, `mi`, ...) |
| `{name}` | One word, or a quoted text |
| `{name+}` | As few words as possible, or a quoted text. This is what names of fields and tabs use. |
| `{name*}` | The rest of the sentence |
| `{name!}` | Only a quoted text or a variable |
| `{name#}` | A number |

The arguments of `run` are objects with `text` (the value, with quotes removed and variables replaced), `quoted` (whether it was in quotes), `items` (the parts of a list like `"A", "B"`) and `variable` (what a `{{variable}}` held, if the value was nothing but a variable).

More fields of a step definition:

| Field | Meaning |
| --- | --- |
| `needsTable: true` | The step needs rows below it. They arrive as `context.table.rows`. |
| `rawArgs: ["name"]` | These slots hold a name, not a value, so `{{ }}` is not replaced in them. |
| `patterns` as `{ pattern, with }` | Sets constant arguments for a pattern, e.g. `with: { state: "locked" }`. |

The context passed to `run` has `xrm` (the whole API, see the other tutorials), `variables`, `table`, `assertTimeout` and `log`. For a check which has to wait, poll until `context.assertTimeout` has passed and throw an error if the state is not reached.

### Where custom sentences work

`defineStep` changes the default registry of the process it runs in.

- With **Playwright Test** import the file with your steps in the spec file, before `defineScenarios`. See [18_PlaywrightTest.md](./18_PlaywrightTest.md).
- With **`xrmTest.runSteps`** in your own code, call `defineStep` before.
- The **`d365-test` command line** and the MCP server only know the built in sentences. They have no option for loading your own.

## Next

- All sentences: [16_StepCatalog.md](./16_StepCatalog.md)
- Running them: [17_CommandLine.md](./17_CommandLine.md) and [18_PlaywrightTest.md](./18_PlaywrightTest.md)
- Letting an AI agent write them: [19_AIAgents.md](./19_AIAgents.md)
