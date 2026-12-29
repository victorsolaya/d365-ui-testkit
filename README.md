# D365 UI Testkit

[![CI](https://github.com/victorsolaya/d365-ui-testkit/actions/workflows/main.yml/badge.svg)](https://github.com/victorsolaya/d365-ui-testkit/actions/workflows/main.yml) ![License](https://img.shields.io/badge/license-MIT-blue)

End-to-end UI tests for **Dynamics 365 CE / Power Apps model-driven apps** and Power Pages, written in **plain language** (English or Spanish) or TypeScript, and run in a real browser with [Playwright](https://playwright.dev).

[Versión en español](./README.es.md)

```markdown
# Accounts

## The credit limit is locked while the account is on credit hold
- Create a new account
- Fill in the form:
  - Account Name: Contoso {{random}}
  - Relationship Type: Customer
- Open the Details tab
- Set Credit Hold to Yes
- Credit Limit is locked
- Save
- The record is saved
```

That file is the test. No selectors, no code, no waiting logic. The same in Spanish:

```markdown
## El límite de crédito se bloquea mientras la cuenta está en suspensión de crédito
- Crear una nueva cuenta
- Abrir la pestaña Detalles
- Establecer Suspensión de crédito a Sí
- Límite de crédito está bloqueado
```

> [!NOTE]
> This is a modernised fork of [XRM-OSS/D365-UI-Test](https://github.com/XRM-OSS/D365-UI-Test), which had not been updated for four years. Version 2 is a beta: everything is covered by automated tests against a simulated Dynamics 365, validation against real environments is in progress. See [Status](#status).

## The easy way: one command, one window

```bash
npx d365-ui-testkit@beta ui
```

A window opens in which you do everything: paste the address of your Dynamics 365, sign in once, then run tests and create new ones. You can tell the AI what to test, give it an Excel file with your use cases, record a test by using the app, or write it from a list of sentences. Each run keeps a report with a picture of every step, and a video if you want one. Only [Node.js](https://nodejs.org) 22.12 or newer is needed. On Windows the installed Chrome is used, otherwise a browser is downloaded the first time. Without an environment, tick "Try without an environment".

For the AI you need [Claude Code](https://claude.com/claude-code), signed in, or credentials for the Claude API. What you describe, the text of the Excel file and the names on the form are sent to Claude.

To have it as a command of its own, install it once with `npm install -g d365-ui-testkit@beta`. Then `d365-test` opens the window. For people without Node.js, the folder `desktop` builds the same as a program for Windows. [How to use the app](./tutorials/21_App.md)

Your tests are in the folder `d365-tests` of your home folder, or in the current one if it has a `d365-test.config.json`. They are the same files which the command line below uses.

## Try it in two minutes

No Dynamics 365 environment is needed for a first look, a simulated one ships with the package.

```bash
npm install --save-dev d365-ui-testkit playwright
npx playwright install chromium
npx d365-test demo            # or: npx d365-test demo --lang es --headed
```

## Test your own environment

```bash
npx d365-test init            # creates d365-test.config.json, scenarios/ and the setup for AI agents (--lang es for Spanish)
npx d365-test login           # opens a browser, you sign in once by hand (MFA works), the session is saved
npx d365-test run             # runs every *.d365.md file in scenarios/
```

Useful while writing:

| Command | What it does |
| --- | --- |
| `npx d365-test steps` | Lists every sentence which is understood. `--search subgrid` filters, `--lang es` shows Spanish. |
| `npx d365-test describe account` | Shows the fields, tabs, sections, subgrids and buttons of a form with the exact names to use. |
| `npx d365-test check` | Checks all scenarios in a second, without a browser: typos come with a "did you mean". |
| `npx d365-test run --headed --slow-mo 300` | Lets you watch. `--tags smoke` and `--name "credit"` select scenarios. |

Reports land in `reports/`: a JUnit file for your pipeline and a screenshot for every failed scenario.

## Scenario files

A scenario file is Markdown with the extension `.d365.md`.

```markdown
---
app: Sales Hub
---
# Accounts

## Background
- Create a new account

## Create an account @smoke
- Set Account Name to "Contoso {{random}}"
- Select "Customer" in Relationship Type
- Set Primary Contact to "Jane Doe"
- Save
- Remember the record as customer
- Account Name is "Contoso {{random}}"

### Cleanup
- Delete {{customer}} via API
```

- `## Heading` starts a scenario, every list item is one step. `@tags` go behind the name, `@skip` and `@only` do what they say.
- `## Background` runs before every scenario, `### Cleanup` after it, also when it failed.
- Fields, tabs, sections, subgrids and buttons are addressed by their **label** as the user sees it, or by logical name. Case and accents do not matter.
- Values are converted by field type: numbers, yes/no, option labels, multi-select lists, dates (`2026-01-31`, `31/01/2026`, `today`, `tomorrow`, `today + 7 days`) and lookups by record name.
- `{{random}}`, `{{today}}`, `{{timestamp}}`, `{{guid}}`, `{{env.NAME}}` are always available, `Remember ... as name` creates your own variables.
- Checks wait until the expected state is reached, so there are no sleeps.
- Gherkin keywords (`Given`, `When`, `Then`, `Dado`, `Cuando`, `Entonces`) are accepted and ignored.

All sentences: [tutorials/16_StepCatalog.md](./tutorials/16_StepCatalog.md). More about the format: [tutorials/15_NaturalLanguage.md](./tutorials/15_NaturalLanguage.md).

The engine is deterministic: the same file always does the same thing, and no AI is involved in running a test. AI helps with *writing* them:

## Let AI write the tests

### With a coding agent (Claude Code, VS Code, Cursor, ...)

`npx d365-test init` already created `.mcp.json` and a skill in `.claude/skills`. Open your agent in the project and say what you want in your own words:

> Test that an account on credit hold can't get a credit limit, and that preferred customers need one.

The agent looks up the sentences, opens the form to read the real labels, tries the steps in a browser, fixes what fails and saves the scenario file. The MCP server behind it can be registered anywhere:

```bash
claude mcp add d365 -- npx d365-test mcp
```

The environment URL and the credentials are read from your configuration. They can't be passed to or read by the agent through the tools.

### From the command line

```bash
npx d365-test generate "An account on credit hold can't get a credit limit" --table account --out scenarios/credit.d365.md
```

This calls the Claude API (`npm install --save-dev @anthropic-ai/sdk`, then `ant auth login` or set `ANTHROPIC_API_KEY`). With `--table` the form is opened first, so that real labels are used. The description can also come from a file (`--file`) or an Azure DevOps work item (`--work-item 123`), and `--from-form --table account` proposes tests for a form. The result is checked against the step catalog and corrected automatically if a sentence is not understood.

## With Playwright Test

Scenarios become Playwright tests, with every sentence as a step in the HTML report and the trace viewer:

```ts
// tests/scenarios.spec.ts
import { defineScenarios } from "d365-ui-testkit/playwright";

defineScenarios("scenarios");
```

Plain language, the TypeScript API and Playwright itself can be mixed in one test:

```ts
import { expect, test } from "d365-ui-testkit/playwright";

test("credit hold locks the credit limit", async ({ steps, xrm, page }) => {
    await steps(`
        Create a new account
        Set Credit Hold to Yes
        Credit Limit is locked
    `);

    expect(await xrm.Attribute.getValue("creditonhold")).toBe(true);
    await expect(page.getByRole("heading", { name: "New Account" })).toBeVisible();
});
```

A complete project is in [examples/playwright](./examples/playwright). Details: [tutorials/18_PlaywrightTest.md](./tutorials/18_PlaywrightTest.md).

## TypeScript API

The original API of D365-UI-Test is still there, for use with any test runner:

```ts
import { XrmUiTest } from "d365-ui-testkit";

const xrmTest = new XrmUiTest();

await xrmTest.launch("chromium", { headless: true }, { storageState: ".auth/d365.json" });
await xrmTest.open("https://yourorg.crm4.dynamics.com");
await xrmTest.Navigation.openAppByName("Sales Hub");

await xrmTest.Navigation.openCreateForm("account");
await xrmTest.Attribute.setValues({ name: "Contoso", creditonhold: true });
const id = await xrmTest.Entity.save();

// Sentences work here too
await xrmTest.runSteps(`Credit Limit is locked`);

await xrmTest.close();
```

Your own sentences are a few lines:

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

## Signing in and secrets

| Way | How |
| --- | --- |
| Saved session (recommended) | `npx d365-test login` once. The session is stored in `.auth/d365.json` and reused. |
| User and password | Environment variables `D365_UI_TEST_USERNAME` and `D365_UI_TEST_PASSWORD`, e.g. from a `.env` file or pipeline secrets. |
| MFA | Additionally `D365_UI_TEST_MFA_SECRET` with the TOTP secret of the test user. Codes are generated locally. |

Passwords and secrets are only read from environment variables, never from the config file or command line flags. `.env` and `.auth/` are added to `.gitignore` by `init`. Treat the session file like a password.

All settings of `d365-test.config.json`: [tutorials/17_CommandLine.md](./tutorials/17_CommandLine.md). Pipelines for GitHub Actions and Azure DevOps: [tutorials/10_DevOps.md](./tutorials/10_DevOps.md).

## Status

- **Tested**: 200+ automated tests run the whole stack (API, sign in with MFA, natural language in all languages, CLI, MCP server, Playwright Test) in Chromium against a simulated Dynamics 365 which implements the `Xrm` client API and the relevant UCI markup.
- **Verified against a real environment**: forms, lists, filters, lookups, process flows and the recorder in the Sales Hub, with an English user and Spanish labels. Not yet: users with another language, custom apps, Power Pages, custom pages and Azure DevOps test plans. Microsoft changes the user interface from time to time. If something does not work in your environment, please open an issue with the step and the error message.
- Requires Node.js 22.12 or newer and Playwright 1.51 or newer.

What comes next is in the [roadmap](./ROADMAP.md), what changed in the [changelog](./CHANGELOG.md). Coming from `d365-ui-test` 1.x? See [tutorials/20_Migration.md](./tutorials/20_Migration.md).

## En español

Todo funciona igual en español: los escenarios (`Crear una nueva cuenta`, `Guardar`, `El registro está guardado`), los títulos de sección (`## Antecedentes`, `### Limpieza`), las variables (`{{aleatorio}}`, `{{hoy}}`) y los valores (`Sí`/`No`, `31/12/2026`, `50000,5`).

```bash
npx d365-test demo --lang es      # ver los ejemplos en marcha, sin entorno
npx d365-test init --lang es      # crear el proyecto con un escenario de ejemplo en español
npx d365-test steps --lang es     # todas las frases disponibles
```

Guía completa en español: [README.es.md](./README.es.md). Los ejemplos están en [examples/scenarios/es](./examples/scenarios/es).

## Development

```bash
npm install
npx playwright install chromium
npm run lint && npm run build && npm test && npm run test:e2e
```

See [AGENTS.md](./AGENTS.md) for the layout of the code base and its rules.

## License and credits

MIT. Based on [D365-UI-Test](https://github.com/XRM-OSS/D365-UI-Test) by Florian Krönert and its contributors.
