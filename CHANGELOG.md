# Changelog

## Unreleased

### Added

- The window writes tests with AI, from a description or from an Excel or CSV file with use cases.
- `import <file>` does the same on the command line, one scenario for each use case.
- `run --video` films each scenario, the videos are part of the HTML report. In the window each run keeps its own report.
- `generate` works without an API key if Claude Code is installed and signed in.
- `d365-test` without a command opens the window.
- **The window is an app now**, with tests, results and settings of its own:
  - tests are put together step by step, with the names of the real form to choose from, or edited as text. The AI proposes changes, which are shown before anything is written.
  - a run shows the browser live, and can be paused, continued step by step and stopped. The cleanup always runs.
  - results are kept with pictures, videos and the reason of each failure, can be saved as PDF or opened in Excel, and wrong names can be corrected with a click.
  - reports, pictures and videos go to any folder.
  - it signs in by itself with a user and a password which are kept encrypted for your Windows account, and prefers the password if Microsoft asks for an approval on the phone. With the key of an authenticator app it types the codes as well.
- **A desktop app for Windows** in the folder `desktop`, for people without Node.js.
- Sentences for any dialog and any part of the screen, e.g. "In the dialog, set ... to ...", "On the screen, click ...", for uploading files, for pressing keys, and for the stages of a process.
- **New look of the window**, made with Tailwind CSS: icons, cards, the way from connecting to testing at the start, and the numbers of each run. It follows the light or dark mode of the computer.
- **The window also shows tests in code**: files of Playwright Test (`*.spec.ts`, `*.test.ts`) of the project, and tests of other folders with "Load tests of another folder". Their code can be read and changed, and they run with their steps, errors, pictures and videos under the results. `run tests/login.spec.ts:12` does the same on the command line.
- `report <folder>` saves the report of a run as PDF, `closeHints` closes the hints of Microsoft on new features.
- Recordings end with "Delete all test data", which only deletes what the run itself created.
- Messages, reports and the Excel file of the window are in Spanish if the project is. Reports tell the environment, the app and the user.
- Results tell which records a test left behind, and the editor offers to delete them at the end.
- `run --skip-invalid` runs the other files if sentences of a file are not understood, and counts its scenarios as failed.
- Recordings also write down what is done in dialogs and in quick create forms, and new records of subgrids.
- "Cancel the quick create", and "The quick create for contact is open", which also waits for a form which a button opens late.
- Block quotes below the heading of a scenario, where the AI says what it could not express, are shown in the steps, the results and the report.
- The config key `timezone` (e.g. `America/Lima`) for test users whose time zone in Dynamics 365 differs from the one of the computer. Dates were off by a day.
- "The page contains ..." finds a text anywhere on the screen, also without a form. "Page" was taken for the name of a field.
- "Update {{customer}} via API", "Check {{customer}} via API" and "{{customer}} has 2 contacts via API" change, check and count records without a form.

### Changed

- **Numbers like "1.500" and dates which do not exist are refused** instead of being taken for 1.5 or for a day of the next month. The message says how to write them. "1.500.000" and "1.500,00" are still understood.
- Quotes inside of a value are a part of it, e.g. Set Name to "Pipe "XL" red".
- "Delete all test data" also deletes the records which the scenario created by saving a form.
- `run --propose-fixes` only changes a name where a sentence uses it as one, not where the same word is a value.
- A cleanup step whose variable got no value, as the scenario failed before, is skipped instead of failing as well.
- `d365-test ui` says what to do next and highlights that button. The app is chosen from a list after signing in, tests can also be written by hand, with a list of sentences to pick from, and the language can be changed at any time.

### Fixed

- "Remember the record" and the cleanup after saving a quick create form mean the new record, and never the one which was open behind it.
- "Delete all test data" never takes a record which a script opened while saving failed for a new one.
- Several quoted words in a row are written as they are into text fields. Only fields for choices take them as a list.
- Notes above the first scenario of a file are shown with the results of all of its scenarios.
- Recording: hold Alt and click the name of a field to check its value. The window asks for the name of the test afterwards.
- Recordings do not lose "Create a new account" any more if "New" is clicked right after another button or a dialog.
- Results are shown at once, and not only when Chrome has ended, which could take more than ten seconds.
- Recordings keep every step however fast somebody works: each click brings the form as it was in that moment, and quick create forms which follow each other are told apart.
- `{{env.NAME}}` refuses the passwords, secrets and keys of the testkit, as they would end up in reports. `\{{name}}` is a normal text, and recordings write it for texts of records.
- The window shows what looks different if "The form looks like ..." fails, and accepts the new look with a click.
- Recordings know on which page each click happened. A click right after opening or saving a record could be recorded without opening it, or for another record of the same name.
- Recording did not see any field of a form if it was read while Dynamics 365 was still loading it.
- `login` saves the session as soon as somebody has signed in. It waited until D365 stopped loading, for up to a minute, and lost the session if the window was closed meanwhile. It also says where it waits for you to sign in.
- Names and values below "Fill in the form" can be in quotes, as in every other sentence. The quotes were taken as a part of the name.
- Signing in with user and password works with the current sign in page of Microsoft, which has a second password field outside of the screen.
- The window uses Chrome or the browser of Playwright. Edge closes itself while a work account signs in for the first time.
- "Delete {{customer}} via API" does not fail for records which are already gone if Dynamics 365 is not in English.
- "Se muestra la notificación ..." checks the notifications of the form. "Se" was taken for the name of a field.
- A field whose label exists several times, e.g. "Phone", is the one on the open tab.
- If a dialog of Dynamics 365 covers a form, the message tells what it says.
- Creating records via API sends digits in text columns, e.g. phone numbers, as text. Dataverse refused them.
- "Click the button ..." waits for the button if Dynamics 365 draws the command bar again, e.g. right after saving.
- The new hints of Microsoft ("Fill in forms faster with AI") are no longer taken for dialogs.
- `closeHints` also closes hints which have a button with a text ("Got it") besides the icon.
- If a button is missing while Dynamics 365 asks to sign in ("Some components of this app require you to sign in"), the message says so. Nobody is signed in there automatically.
- Subgrids below the visible part of a form are scrolled to before their records are counted or opened. Dynamics 365 says that they have none until then.
- "No notification is shown" ignores the banner of the app which asks to sign in ("Some components of this app require you to sign in"). It is still found by its text.
- Several notifications are folded again after they were read, as the open list covers the command bar.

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
