# Roadmap

Where the testkit is heading. The order inside a block is the planned order, nothing here is a promise of a date.
Ideas and votes are welcome in the [issues](https://github.com/victorsolaya/d365-ui-testkit/issues).

## Now: 2.0 stable

The beta is feature complete. What is missing for dropping the "beta":

- [ ] **Validation against real environments.** Done for the Sales Hub with an English user and Spanish labels; a user with a Spanish interface and a custom app are open. Run the example scenarios against a Dynamics 365 Sales trial and a custom model-driven app, in English and Spanish, and fix the selectors which differ (command bar, dialogs, grids, quick create, sign in pages).
- [x] **A scheduled "canary" pipeline** which runs a smoke scenario against a real environment every night, so that UI changes by Microsoft are noticed within a day instead of by users.
- [ ] **Publish to npm** as `d365-ui-testkit` with provenance, so that `npm install d365-ui-testkit` replaces the install from GitHub.
- [x] **Credential entry only on trusted hosts**: type the password only on Microsoft sign in hosts, plus a setting for federated identity providers (ADFS, Okta, ...).
- [x] Publish the API reference and the tutorials as a documentation site (GitHub Pages).

## Next: 2.1, more of Dynamics 365 in plain language

- [x] **Business process flows**: "Move to the next stage", "The active stage is Qualify", "Finish the process".
- [x] **Views and lists**: switch view, sort, search in a list, check the value of a cell, select several rows and run a command.
- [x] Filters of columns: text, choices, dates and numbers.
- [ ] Editable grids.
- [x] **Lookups like a user**: type into the lookup and pick from the results, check which records a filtered lookup offers.
- [x] **Notifications and messages**: form notifications, field notifications, toast and global notifications, error dialogs of plug-ins ("An error with the text ... is shown").
- [x] **Timeline and activities**: add a note, a task, a phone call, "The timeline contains ...".
- [x] **Security roles in a sentence**: "As Salesperson" runs the scenario with the saved session of another test user. Several users in one scenario for approval processes.
- [x] **Scenario outlines**: one scenario, a table of examples, one run per row.
- [x] **Asynchronous logic**: "Wait until Status is Approved (up to 2 minutes)" for flows, workflows and asynchronous plug-ins, which repeats any check and loads the form again.
- [x] **More languages**: German, French and Portuguese sentence patterns. The engine is language independent, each language is a set of patterns. Reviews by native speakers are welcome.
- [x] Quick view forms, form headers, PCF controls with their own markup (a way to register how a custom control is set and read).
- [x] "Advanced lookup".
- [ ] Card forms.

## Next: 2.2, writing tests even faster

- [x] **Recorder**: `npx d365-test record` opens a browser, you click through the app and the scenario file is written while you do. Based on `Xrm` events instead of raw clicks, so that the result is readable sentences and not selectors.
- [x] **Scenario from requirements**: `generate` from a user story or an Azure DevOps work item, including acceptance criteria as scenarios. `generate --from-form` proposes a test suite for a form from its business rules and required fields.
- [x] **Self-repair proposals**: when a run fails because a label or an option was renamed, propose the corrected scenario as a diff (opt in, never applied silently, the run still fails).
- [x] **VS Code extension** (folder `vscode`): syntax highlighting, completion of sentences, field names and options, "run scenario" lenses.
- [ ] Results of a run inline in the editor, publishing the extension to the marketplace.
- [x] **Interactive mode**: `npx d365-test repl` for trying sentences against an open browser from the terminal.
- [x] Watch mode: rerun a scenario whenever its file is saved.

## Later: 3.0, the platform around the tests

- [x] **HTML report** with screenshots per step and a Playwright trace, which contains the film of the scenario, for sharing with people who do not open a pipeline.
- [ ] Declarative fixtures ("an account with three contacts and an open opportunity") as one sentence.
- [x] **Test data**: related records which are created through the Web API and removed afterwards, including many-to-many relationships (these are not yet verified against a real environment).
- [x] **Parallel runs**, each worker with its own browser.
- [ ] Different test users and isolated test data per worker.
- [ ] **Authentication without a user interface**: service principal and certificate flows where the scenario allows it, token injection for skipping the sign in pages.
- [x] **Azure DevOps Test Plans and Xray integration**: results linked to test cases, scenarios generated from the steps of a test case. Not yet verified against a real project.
- [x] **Power Pages in plain language**: sign in with local accounts, forms, texts, a user per web role. Not yet verified against a real site.
- [ ] Power Pages: sign in with Microsoft Entra ID, lists.
- [x] **Custom pages** inside model-driven apps. Follows the documentation of Microsoft, not yet verified against a real page.
- [ ] Standalone canvas apps, galleries.
- [x] **Accessibility and performance checks** as sentences: "The form has no accessibility violations" (axe), "The form loads within 3 seconds".
- [x] **Visual comparison** of forms and dashboards between releases.
- [x] **Solution aware test selection**: run only the scenarios which touch the tables changed by a solution, or a list of tables.
- [ ] Selection by changed forms, and from the files of a pull request.
- [ ] Dynamics 365 Customer Service, Field Service and Project Operations specifics (schedule board, case resolution, ...), driven by demand.

## Done

- [x] Dependencies, tooling and CI brought up to date; bugs of version 1 fixed (2.0.0-beta.1)
- [x] Tests in plain English and Spanish, as Markdown files (2.0.0-beta.1)
- [x] Command line: run, check, steps, describe, login, init, demo (2.0.0-beta.1)
- [x] Playwright Test fixtures and scenarios as Playwright tests (2.0.0-beta.1)
- [x] MCP server and skill for AI agents, scenario generation with Claude (2.0.0-beta.1)
- [x] Simulated Dynamics 365 for demos and for testing the testkit itself (2.0.0-beta.1)
- [x] Sign in with saved sessions, MFA codes generated locally (2.0.0-beta.1)
