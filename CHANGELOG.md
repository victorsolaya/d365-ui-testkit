# Changelog

## Unreleased

### Added

- The config key `timezone` (e.g. `America/Lima`) for test users whose time zone in Dynamics 365 differs from the one of the computer. Dates were off by a day.

### Fixed

- Creating records via API sends digits in text columns, e.g. phone numbers, as text. Dataverse refused them.
- "Click the button ..." waits for the button if Dynamics 365 draws the command bar again, e.g. right after saving.
- The new hints of Microsoft ("Fill in forms faster with AI") are no longer taken for dialogs.

## 2.0.0-beta.2 (2026-12-28)

### Added

- **`npx d365-ui-testkit@beta ui`** opens a window for connecting to an environment, signing in, recording, editing and running scenarios, without installing anything first.

### Fixed

- The `.mcp.json` of `init` names the package, so that it also works if the testkit is not installed in the folder.

## 2.0.0-beta.1 (2026-12-28)

First release of the fork. `d365-ui-test` 1.x had not been updated for four years; this release brings it up to date and adds a way of writing tests without code.

### Added

- Scenarios no longer depend on the language of the user. Tables, fields, options and subgrids are found by their label in any language of the environment, standard buttons by their command. Messages list the schema names of tabs, sections and subgrids, which work in every language. `Metadata.translateForm` does the same for your own code.

- **More of Dynamics 365 in plain language**, in English and Spanish:
  - lists: "Open the view ...", "Search for ... in the list", "Sort the list by ...", "Select records 1, 2 and 3", "Select all records", "The column ... of row 1 is ...", "The list contains ...". Views and columns are found by their name in any language.
  - lookups like a user: "Search for "Ja" in Primary Contact and select "Jane Doe"", "The lookup ... offers ...", which respects the filters of the lookup.
  - notifications of the form, of fields, of the app, toasts and error dialogs of plug-ins: "An error with the text ... is shown", "Main Phone shows the error ...", "No notification is shown".
  - timeline: "Add a note / task / phone call ...", "The timeline contains ...".
  - business process flows: "Move to the next stage", "The active stage is ...", "Finish the process".
  - fields of quick views: "Email of the quick view ... is ...".
- "Wait until Status is Approved (up to 2 minutes)" repeats any check for flows, workflows and asynchronous plug-ins, and loads the form or list again in between.
- Scenario outlines: `## Scenario Outline: ...` with `<placeholders>` and a table below `### Examples` runs once per row.
- "As Salesperson" continues as another test user, also several times in one scenario. Save their sessions with `d365-test login --as Salesperson`.
- `defineControl` teaches the sentences how to set and read a PCF control with its own markup.
- New API: `Process`, `Timeline`, `Navigation.openView`, `Grid.getContent`, `search`, `sortBy`, `selectAll` and `getEntityName`, `Attribute.searchLookup` and `pickFromLookup`, `Form.getNotifications` and `reload`, `Form.describe(quickView)`, `Metadata.resolveView` and `findAttributes`, `XrmUiTest.useSession`.

- **German, French and Portuguese** sentences. Name the language of a file in its front matter (`language: de`), see the step catalogs in `tutorials`.
- "Filter the column ... by ..." and "Clear the filter of ..." for text, choices, dates and numbers, and picking records in the advanced lookup.
- **`d365-test record`** writes the scenario while you use the app, **`d365-test repl`** tries sentences in an open browser, `run --watch` runs a file again whenever it is saved, and `run --propose-fixes` writes a patch if names were renamed.
- `generate` takes its description from a file (`--file`), from a work item or test case of Azure DevOps (`--work-item`), or proposes tests for a form (`--from-form`).
- A **VS Code extension** in the folder `vscode`: highlighting, completion, checks on save, and scenarios in the test view with errors shown at the step which failed.
- "Prepare an account with 3 contacts and an opportunity as customer" creates related records in one sentence.
- `run scenarios/accounts.d365.md:12` runs the scenario at a line, `run --json` reports to other programs with one JSON object per line. `check --json` lists the scenarios next to the problems.
- `run --html` writes a report with a screenshot of each step into a single file, `--trace` records Playwright traces, `--workers` runs files in parallel.
- `run --solution` and `--tables` only run the scenarios which use certain tables.
- `run --publish` sends results to an Azure DevOps test plan (tags like `@TC123`). The JUnit report names the test of Xray (tags like `@SALES-123`).
- Test data: remembered records can be used for lookups in "Create ... via API", "Link ... with ... through ...", "Delete all test data".
- Checks: "The form loads within 5 seconds", "The form has no critical accessibility violations", "The form looks like "new account"".
- **Power Pages and custom pages**: "Open the website "/support"", "Sign in to the website as Partner", "On the website, click "Submit"", "On the custom page, set ... to ...".
- New API: `Grid.filterBy` and `clearFilter`, `Attribute.pickFromAdvancedLookup`, `Navigation.openCustomPage`, `WebApi.associate`, `Metadata.getLookupBinding`, `resolveCustomPage` and `getSolutionTables`, `ScenarioRecorder`, `proposeFixes`, `writeHtml`, `selectByTables`.

- `trustedLoginHosts` (environment variable `D365_UI_TEST_TRUSTED_LOGIN_HOSTS`) for signing in with ADFS, Okta and the like.
- A nightly canary workflow against a real environment, and a workflow which publishes the documentation.
- **Tests in plain language.** Scenario files (`*.d365.md`) in English or Spanish, run by a deterministic engine: fields, tabs, sections, subgrids and buttons are addressed by their label, values are converted by field type, checks wait for the expected state, variables carry values between steps, cleanup always runs. Failures name the closest field, option or sentence ("did you mean").
- **Command line `d365-test`**: `run`, `check`, `steps`, `describe`, `login`, `init`, `demo`, `fake`, `generate`, `mcp`. Configuration through `d365-test.config.json`, environment variables and a `.env` file. JUnit report and a screenshot per failed scenario. Passwords and MFA secrets are only read from the environment: a `password` or `mfaSecret` in the config file stops every command with a message.
- **Playwright Test integration** (`d365-ui-testkit/playwright`): fixtures `xrm`, `steps` and `naturalRunner`, and `defineScenarios`, which turns scenario files into Playwright tests with one report step per sentence.
- **For AI agents**: an MCP server without dependencies (`d365-test mcp`) with tools for listing sentences, describing forms, trying steps in a browser, checking, saving and running scenarios; a skill which `init` copies into the project; `generate` and `generateScenario` (`d365-ui-testkit/ai`), which let Claude write a scenario and validate it against the step catalog.
- **Simulated Dynamics 365** (`d365-ui-testkit/testing`, `--fake`, `demo`): a local server which implements the `Xrm` client API and the UCI markup the testkit relies on, including a sign in flow with MFA. The testkit's own tests run against it.
- **Sign in**: saved sessions (`saveSession`, `storageState`, `d365-test login`), account picker, "stay signed in" prompt, MFA codes generated locally, clear errors for wrong or missing credentials without retrying into an account lock.
- New API: `XrmUiTest.fromPage` / `attach` (use an existing Playwright page), `isIdle`, `runSteps`, `Metadata` (apps, tables, records by name), `Form.describe` and `isDirty`, `Attribute.getOptions`, `setLookupByName` and `entityTypes`, `Button.list`, `isVisible` and `expandMoreCommands`, `Dialog.get`, `confirm` and `cancel`, `Entity.activate` and `deactivate`, `Grid.openNthRecord`, `selectNthRecord` and `getRenderedRecordCount`, `SubGrid.createNewRecord`, `openNthRecord`, `getRecordCount` and `refresh`, `Navigation.openAppByName`, `openAppById`, `openEntityList` and `openRecordByName`.
- Everything is exported from the package root, including the classes and their option types.
- `ROADMAP.md`, `AGENTS.md`, tutorials for the new features, examples in English and Spanish.

### Changed

- `{{random}}` and `{{aleatorio}}` are the same value within a scenario.
- A remembered record in the rows of "Create ... via API" sets the lookup instead of becoming its bare id, which the Web API refused.
- A refused sign in to a portal fails at once instead of after the timeout.
- **The password and MFA codes are only typed on sign in pages of Microsoft and on the organization itself.** Other identity providers have to be listed in `trustedLoginHosts`.
- **The package is called `d365-ui-testkit`.**
- **Node.js 22.12 or newer** is required.
- **Playwright is a peer dependency** (1.51 or newer): install `playwright` next to the testkit. `@playwright/test` is only needed for `d365-ui-testkit/playwright`.
- TypeScript is no longer a runtime dependency. `speakeasy` was replaced by a built in TOTP implementation, `TestUtils.generateOtp` keeps working.
- `launch` takes the browser context options as third parameter; the viewport is no longer forced.
- `TestUtils.trackTimedOutRequest` returns the result of the function it wraps and always removes its listeners. `takeScreenShotOnFailure` returns an async function.
- Tooling: TypeScript 6, ESLint 10 with type aware rules (replaces TSLint), Vitest (replaces Jest), typedoc 0.28, GitHub Actions for Node 22 and 24 with npm provenance on release. The generated API reference is no longer committed (`npm run docs`).

### Fixed

- Errors of the `Xrm` client API arrive with their message. D365 rejects with plain objects, which used to end up as `page.evaluate: Object`, for example for errors of plugins and of the Web API.
- `Entity.save` fails with the text of the error dialog ("Business Process Error") if a plugin refuses the record, and closes the dialog. `Dialog.confirm` closes error dialogs as well.
- `Entity.save` no longer returns the id of an earlier quick create, before the record was even saved, while the notification of that one is still shown.
- Opening an organization without an app works if D365 shows its list of apps. An app in the url (`main.aspx?appid=...`) is no longer dropped, and an app which is configured by its id is opened right away instead of loading D365 twice.
- Subgrids open their tab before their records are counted or opened. A total which D365 does not know (-1) is reported as an error instead of being compared.
- Loading an app gets twice the configured timeout. D365 is busy for about 40 seconds if nothing is cached, which left little of the default 60.
- Existing records open from start pages which refuse that, such as the work list of the sales accelerator in the Sales Hub.
- Navigating away from an open quick create form closes it. D365 stayed on the page, and `openEntityList` didn't even report it.
- `Entity.save` returns the id of quick create records in current versions of D365, where the notification has changed, and names the required fields without a value if saving fails.
- Buttons are found by their label if D365 appends the tooltip to it, and "New" is the one of the form or list instead of the one in the header. `Button.list` returns labels without tooltip, and `isGlobal` for buttons of the header.
- `Dialog.get` no longer takes hints on new features and quick create forms for dialogs, and returns the text of error dialogs without their details.
- Error messages no longer contain the stack trace of the page.
- Scenarios return to the app of their file if a previous scenario switched to another one.
- Checking whether a button is visible no longer presses Escape without need, which closed dialogs.
- The "Work or school account" question of the sign in page is answered.
- A blank line above the front matter of a scenario file no longer makes it being ignored.
- Errors inside `try`/`catch` blocks were returned as unhandled rejections instead of being wrapped with context, because promises were returned without `await`. All of these are awaited now and a lint rule keeps it that way.
- Modules kept using the page of the first `launch` after a relaunch.
- Waiting for the app to be idle could hang or return too early; it now polls with a settle time and a timeout which says what was being waited for.
- Saving, deleting, navigation with unsaved changes, duplicate detection and confirmation dialogs are handled explicitly instead of through fixed sleeps.
- Buttons in the overflow menu ("More commands") are found, on forms and on subgrids.
- Date values are passed to and from the browser without losing their type; clearing a field with `null` or `undefined` works for all field types.
- Portal sign in reports wrong credentials instead of timing out.
- `settings` passed as `undefined` no longer overwrite defaults.

### Removed

- The committed `docs/` folder, `tslint.json`, `jest.config.js`, the Jest based example specs and `typedoc-plugin-pages`.
