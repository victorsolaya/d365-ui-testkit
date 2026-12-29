---
name: d365-test-writer
description: Write, try out and fix end-to-end tests for Dynamics 365 / Power Apps model-driven apps as plain-language scenario files (*.d365.md) run by d365-ui-testkit. Use when the user asks to test a Dynamics 365 or Dataverse form, business rule, button, subgrid or process, to create or repair a scenario, or mentions d365-test, d365-ui-testkit or a .d365.md file.
---

# Writing Dynamics 365 tests in plain language

d365-ui-testkit runs scenarios written as Markdown against a real browser. A scenario file looks like this:

```markdown
---
app: Sales Hub
---
# Accounts

## Background
- Create a new account

## The credit limit is locked while the account is on credit hold @smoke
- Fill in the form:
  - Account Name: Contoso {{random}}
  - Relationship Type: Customer
- Open the Details tab
- Set Credit Hold to Yes
- Credit Limit is locked
- Save
- The record is saved
- Remember the record as customer

### Cleanup
- Delete {{customer}} via API
```

`##` starts a scenario, every list item is a step, `## Background` runs before each scenario, `### Cleanup` always runs afterwards. Tags like `@smoke` go behind the scenario name. Spanish works the same way (`## Antecedentes`, `### Limpieza`, `- Guardar`). German, French and Portuguese need `language: de`, `fr` or `pt` in the front matter, between two `---` lines at the top.

## The one rule that matters

Steps are **not** interpreted by a language model. A deterministic engine matches each sentence against a fixed catalog, and a sentence which matches nothing fails. So never invent a wording: look the sentence up first.

- With the MCP server: `d365_list_steps` (arguments `language`, `search`).
- Without it: `npx d365-test steps`, `npx d365-test steps --search subgrid`, `npx d365-test steps --lang es` (or `de`, `fr`, `pt`).

## How to work

1. **Learn the sentences**: list the steps as described above.
2. **Learn the form**: never guess labels. Open the environment and describe the form.
   - MCP: `d365_open` (use `fake: true` if the user has no environment at hand), then `d365_describe_form` with `table`.
   - CLI: `npx d365-test describe account` (add `--fake` for the simulated environment).
   The description lists every field with label, logical name, type, state and options, plus tabs, sections, subgrids and buttons. Use these labels verbatim.
3. **Try the steps** one at a time with `d365_run_steps`. When a step fails, read the message: it names the closest field, option or sentence. `d365_screenshot` shows what the browser shows.
4. **Save** with `d365_save_scenario` (or write the file into `scenarios/` yourself) and **run** it from the start with `d365_run_scenario` or `npx d365-test run scenarios/<file>.d365.md`.
5. Without a browser, `d365_check_scenario` / `npx d365-test check` still tells whether every sentence is understood.

## What makes a scenario good

- Each scenario checks one behaviour and has a name which says which one.
- Scenarios do not depend on each other. Each creates the data it needs and deletes it in `### Cleanup` (`Remember the record as x` after saving, `Delete {{x}} via API` in the cleanup).
- Names of created records contain `{{random}}`, so that runs do not collide. The value stays the same within a scenario, so it can be checked later.
- Put field names and values in double quotes when they have several words or contain words of the sentence itself (to, in, is, a, en, es).
- Prefer creating preconditions through the API (`Create an account via API as customer` with a table of columns) over clicking through forms: it is faster and more stable. `Prepare an account with 3 contacts as customer` creates related records whose values don't matter. Remembered records can be used for lookups (`parentcustomerid: {{customer}}`), and `Delete all test data` in the cleanup removes everything which was created this way.
- Columns which no form shows, and what plug-ins or flows change, are checked with `Check {{customer}} via API` and rows of columns and values. `Update {{customer}} via API` changes a record like another system would, `{{customer}} has 2 contacts via API` counts related records.
- Dialogs, web resources and other parts of the screen without a field of the form have sentences of their own: `In the dialog, set "Reason" to "Too expensive"`, `Click "Send" in the dialog`, `On the screen, click "Calculate"`.
- If the same label exists several times on a form, open the tab of the field first, or use its logical name.
- After acting, always check something: a value, a state (locked, required, visible), a message, a count.

## Credentials

Never ask the user for a password and never put one into a file, a command or a tool call. The environment URL and the credentials live in `d365-test.config.json`, `.env` and environment variables (`D365_UI_TEST_URL`, `D365_UI_TEST_USERNAME`, `D365_UI_TEST_PASSWORD`, `D365_UI_TEST_MFA_SECRET`). If signing in fails, tell the user to run `npx d365-test login` once: it opens a browser for signing in by hand (also with MFA) and saves the session.

## When the catalog is not enough

If a behaviour can't be expressed with the catalog, say so instead of inventing a sentence. The options are a custom step (`defineStep` from `d365-ui-testkit`), or a Playwright test which mixes sentences and TypeScript (`import { test } from "d365-ui-testkit/playwright"` with the fixtures `steps`, `xrm` and `page`).
