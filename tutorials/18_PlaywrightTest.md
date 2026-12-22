# Playwright Test

[Playwright Test](https://playwright.dev/docs/intro) is the test runner of Playwright, with parallel workers, retries, an HTML report and a trace viewer. `d365-ui-testkit/playwright` connects it to Dynamics 365:

- `defineScenarios` turns scenario files (`*.d365.md`) into Playwright tests. Every sentence is a step in the report.
- The `test` of this package has fixtures: the signed in `xrm` API, `steps` for sentences, and the plain Playwright `page`. You can mix all three in one test.

It needs `@playwright/test` in addition to `playwright`:

```bash
npm install --save-dev d365-ui-testkit playwright @playwright/test
npx playwright install chromium
```

## Scenario files as tests

```ts
// tests/scenarios.spec.ts
import * as path from "node:path";
import { defineScenarios } from "d365-ui-testkit/playwright";

defineScenarios(path.join(__dirname, "..", "scenarios"));
```

`defineScenarios` takes a file, a folder, or an array of them. Folders are searched for `*.d365.md`. Paths which are not absolute are relative to the working directory.

| In the file | In Playwright Test |
| --- | --- |
| A scenario file | A `describe` block named after its title |
| A scenario | A test |
| A step | A `test.step`, with the sentence as its name |
| `app:` in the front matter | The fixture `d365App` of that block, so the app is opened once |
| Tags (`@smoke`) | Playwright tags: `npx playwright test --grep @smoke` |
| `@skip` | `test.skip` |
| `@only` | `test.only` |
| `## Background`, `### Cleanup` | Run around every scenario, shown as steps marked `(background)` and `(cleanup)` |

A scenario with a sentence which is not understood, or a variable which is not defined, fails right away with the list of problems and does not open a browser. If you set variables with `use.d365.variables`, name them for `defineScenarios`, so they are not reported as mistakes:

```ts
defineScenarios("scenarios", { knownVariables: ["company"] });
```

When a scenario fails, a screenshot is attached to the test under the name `failure`. It is in the HTML report.

## Mixing sentences and code

```ts
import { expect, test } from "d365-ui-testkit/playwright";

test.describe("Account form", () => {
    test.use({ d365App: "Sales Hub" });

    test("credit hold locks the credit limit", { tag: "@smoke" }, async ({ xrm, steps }) => {
        await steps(`
            Create a new account
            Set Account Name to "Mixed {{random}}"
            Open the Details tab
            Set Credit Hold to Yes
            Credit Limit is locked
        `);

        expect(await xrm.Attribute.getValue("creditonhold")).toBe(true);
        expect(await xrm.Control.get("creditlimit")).toMatchObject({ isDisabled: true });

        await xrm.Form.noSubmit();
    });
});
```

Import `test` and `expect` from `d365-ui-testkit/playwright`, not from `@playwright/test`. This `test` is the one of Playwright Test, extended with the fixtures below. The `page` fixture of Playwright is available as well, for everything which is not Dynamics 365 specific.

Rows for table steps are written as a nested list, indented deeper than the step:

```ts
test("fill in a form", async ({ steps }) => {
    await steps(`
        Create a new account
        Fill in the form:
          - Account Name: Contoso {{random}}
          - Main Phone: 555 0100
        Save
        The record is saved
    `);
});
```

## Fixtures and options

| Name | Kind | What it is |
| --- | --- | --- |
| `xrm` | Fixture | The `XrmUiTest` API (see the other tutorials), signed in, with the app opened, working on the `page` of the test. |
| `steps` | Fixture | Runs sentences, one per line, or an array of sentences. Each one is a step in the report. |
| `naturalRunner` | Fixture | The `NaturalRunner` behind `steps`. Use it for `runScenario`, or for reading `variables`. Usually `steps` is all you need. |
| `page` | Fixture of Playwright | The browser page. |
| `d365` | Option | How to connect, see below. Set it in `playwright.config.ts` under `use`. |
| `d365App` | Option | The app to open for a file or a `describe` block. Wins over `d365.app`. Set it with `test.use({ d365App: "Sales Hub" })`. |

`xrm` closes nothing at the end of a test: the page belongs to Playwright Test, the fixture only detaches from it.

The option `d365`:

| Key | Meaning | Default |
| --- | --- | --- |
| `url` | URL of the environment | `baseURL` of the config, then `D365_UI_TEST_URL` |
| `app` | Name, unique name or id of the app | `D365_UI_TEST_APP` |
| `userName` | User for signing in. Not needed with a saved session. | `D365_UI_TEST_USERNAME` |
| `password` | Password | `D365_UI_TEST_PASSWORD` |
| `mfaSecret` | TOTP secret of the user, if MFA is enforced | `D365_UI_TEST_MFA_SECRET` |
| `settings` | Timeouts and more, see `TestSettings` in [01_Startup.md](./01_Startup.md) | |
| `assertTimeout` | How long checks wait, in ms | `5000` |
| `variables` | Variables for all sentences, as `{{name}}` | |
| `users` | Saved sessions of further test users for `As Salesperson`, as `{ "Salesperson": "file" }` | `.auth/<user>.json` |
| `portalUrl` | Address of the Power Pages site | `D365_UI_TEST_PORTAL_URL` |

Pictures of "The form looks like ..." are saved in the snapshot folder of the test file. Take them again with `npx playwright test --update-snapshots=all`.

Do not write the password or the secret into the config file. Leave them out, the environment variables are read. Without a URL, tests fail with a message which says where to set it.

## playwright.config.ts

```ts
import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import type { D365Options } from "d365-ui-testkit/playwright";

const session = ".auth/d365.json";

export default defineConfig<{ d365: D365Options }>({
    testDir: "./tests",
    // Loading an app takes up to a minute, every save some seconds
    timeout: 300_000,
    // Scenarios share one test user
    workers: 1,
    retries: process.env.CI ? 1 : 0,
    reporter: [
        ["list"],
        ["html", { open: "never" }],
        ["junit", { outputFile: "reports/junit_e2e.xml" }]
    ],
    use: {
        baseURL: process.env.D365_UI_TEST_URL,
        // The session which "npx d365-test login" saved. In a pipeline user, password and MFA secret are used instead.
        ...(existsSync(session) ? { storageState: session } : {}),
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
        d365: {
            app: "Sales Hub",
            assertTimeout: 5000,
            variables: { company: "Contoso" }
        }
    }
});
```

Run it with `npx playwright test`. `--headed` shows the browser, `--debug` opens the inspector.

### Signing in

| Way | How |
| --- | --- |
| Saved session | Run `npx d365-test login` once. Then `storageState: ".auth/d365.json"` makes every test start signed in. |
| User and password | Environment variables `D365_UI_TEST_USERNAME` and `D365_UI_TEST_PASSWORD`, or the options in `d365`. |
| MFA | Also `D365_UI_TEST_MFA_SECRET`. |

If `storageState` points to a file which does not exist, Playwright fails, which is why the config above only sets it when the file is there. Keep the session file out of git.

### The browser

The environment variables `D365_UI_TEST_BROWSER_CHANNEL` and `D365_UI_TEST_BROWSER_PATH` are read by `XrmUiTest.launch` and by the `d365-test` command, not by Playwright Test. In Playwright Test use its own options:

```ts
use: {
    channel: "msedge",
    // or: launchOptions: { executablePath: "/usr/bin/chromium" }
}
```

## Tags and --grep

Tags from scenario files are real Playwright tags (the file's tags and the scenario's tags, without `@skip` and `@only`):

```bash
npx playwright test --grep @smoke
npx playwright test --grep-invert @slow
npx playwright test --grep "@smoke|@regression"
```

In tests written in code, add them as a test option:

```ts
test("credit hold locks the credit limit", { tag: ["@smoke", "@sales"] }, async ({ steps }) => {
    await steps(`
        Create a new account
        Credit Limit is editable
    `);
});
```

## Traces and reports

Every sentence is a step. In the HTML report (`npx playwright show-report`) and in the trace viewer (`npx playwright show-trace test-results/<test>/trace.zip`) you see which sentence did what, with screenshots, DOM snapshots and network calls at each point. Use `trace: "retain-on-failure"` to keep traces of failed tests only, or `"on"` while you write tests.

## Your own sentences

Custom sentences have to be registered before `defineScenarios` reads the files:

```ts
// tests/custom-steps.ts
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

```ts
// tests/scenarios.spec.ts
import "./custom-steps";
import { defineScenarios } from "d365-ui-testkit/playwright";

defineScenarios("scenarios");
```

The syntax of patterns is in [15_NaturalLanguage.md](./15_NaturalLanguage.md).

If you extend `test` with fixtures of your own (`test.extend(...)`), hand your version to `defineScenarios`: `defineScenarios("scenarios", { test: myTest })`.

## Trying it without an environment

The example project in `examples/playwright` of the repository runs without any Dynamics 365: its config starts the simulated environment with the `webServer` option of Playwright and points `baseURL` to it:

```ts
webServer: {
    command: "npx d365-test fake --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI
}
```

That is a good way to try your setup, and to test your own custom sentences, before using a real environment.

## Next

- The sentences: [16_StepCatalog.md](./16_StepCatalog.md)
- Pipelines: [10_DevOps.md](./10_DevOps.md)
