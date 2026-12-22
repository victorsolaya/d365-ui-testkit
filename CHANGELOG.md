# Changelog

## 2.0.0-beta.1

First release of the fork. `d365-ui-test` 1.x had not been updated for four years; this release brings it up to date and adds a way of writing tests without code.

### Added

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

- **The package is called `d365-ui-testkit`.**
- **Node.js 22.12 or newer** is required.
- **Playwright is a peer dependency** (1.51 or newer): install `playwright` next to the testkit. `@playwright/test` is only needed for `d365-ui-testkit/playwright`.
- TypeScript is no longer a runtime dependency. `speakeasy` was replaced by a built in TOTP implementation, `TestUtils.generateOtp` keeps working.
- `launch` takes the browser context options as third parameter; the viewport is no longer forced.
- `TestUtils.trackTimedOutRequest` returns the result of the function it wraps and always removes its listeners. `takeScreenShotOnFailure` returns an async function.
- Tooling: TypeScript 6, ESLint 10 with type aware rules (replaces TSLint), Vitest (replaces Jest), typedoc 0.28, GitHub Actions for Node 22 and 24 with npm provenance on release. The generated API reference is no longer committed (`npm run docs`).

### Fixed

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
