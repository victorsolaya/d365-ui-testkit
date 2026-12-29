# The command line

`d365-test` runs scenario files, checks them, describes forms, saves your sign in, and starts the MCP server for AI agents. It is installed with the package:

```bash
npm install --save-dev d365-ui-testkit playwright
npx playwright install chromium
npx d365-test --help
```

Use it as `npx d365-test <command> [options]`. `d365-test --version` prints the version.

## Commands

| Command | What it does |
| --- | --- |
| `ui [folder]` | Opens a window for connecting, signing in, creating, editing and running scenarios. `d365-test` without a command does the same in a terminal. Without a folder: the current one if it has a config file, or else `d365-tests` in your home folder. `--no-open` only prints the address, `--port` sets the port. See [21_App.md](./21_App.md). |
| `run [files\|folders...]` | Runs scenarios (`*.d365.md`). Without paths: the `scenarios` setting, by default the folder `scenarios`. |
| `check [files\|folders...]` | Checks scenarios without opening a browser: is every sentence understood? |
| `steps` | Lists all sentences which are understood. |
| `describe [table]` | Shows fields, tabs, sections, subgrids and buttons of a form, with the names to use in scenarios. |
| `login` | Opens a browser, you sign in by hand once (MFA works), the session is saved. |
| `record [file]` | Opens a browser and writes the scenario while you use the app. |
| `repl` | Tries sentences one by one in an open browser. |
| `init` | Creates a config file, an example scenario and the setup for AI agents. |
| `demo` | Runs the example scenarios against the simulated environment which ships with the package. |
| `fake` | Serves the simulated environment, to try things out. |
| `generate "<description>"` | Lets Claude write a scenario. See [19_AIAgents.md](./19_AIAgents.md). |
| `import <file>` | Lets Claude write a scenario for each use case of an Excel or CSV file. See [19_AIAgents.md](./19_AIAgents.md). |
| `report [folder]` | Saves the HTML report of a run as PDF. |
| `mcp` | Starts the MCP server for AI agents. See [19_AIAgents.md](./19_AIAgents.md). |

### run

```bash
npx d365-test run
npx d365-test run scenarios/accounts.d365.md
npx d365-test run scenarios/accounts.d365.md:12
npx d365-test run scenarios --tags smoke --headed --slow-mo 300
npx d365-test run --name "credit hold"
npx d365-test run --exclude-tags slow
```

What happens:

1. All files are read and checked first. If a sentence is not understood, or a variable is used before it is defined, the problems are printed with "did you mean" and **nothing is run**. This saves the time of starting a browser.
2. A browser is started. If the session file exists (`.auth/d365.json`), it is used. User and password from the environment are used if the sign in page asks for them.
3. For every file, the app named in its front matter (`app:`) is opened. If a file has none, the `app` of the configuration is used.
4. Scenarios run one after the other. Every step is printed. A failed step stops its scenario, the cleanup runs, a screenshot is saved.
5. The summary and the JUnit file are written.

A number behind a file runs the scenario at this line.

Selecting scenarios:

| Option | Selects |
| --- | --- |
| `--tags a,b` | Scenarios having one of these tags (tags of the file count too). `smoke` and `@smoke` are the same. |
| `--exclude-tags a,b` | Skips scenarios having one of these tags. |
| `--name <text>` | Scenarios whose name contains this text, case does not matter. |
| `--tables a,b` | Scenarios which use one of these tables, by logical name or label. |
| `--solution <name>` | Scenarios which use a table that this solution contains, or of which it contains columns, forms, views or processes. The unique name of the solution is needed. |

`@skip` scenarios are reported as skipped. If a file has scenarios tagged `@only`, only those run in that file.

`--tables` and `--solution` look at the tables which sentences name, as in "Create a new account". Tables which are only reached through a subgrid or lookup don't count. Scenarios which name no table always run, and if a solution contains scripts, plug-ins or other components without a table, all scenarios run. If none is left, the run succeeds.

While writing, `--watch` keeps the browser open and runs a file again whenever it is saved.

`--workers 3` runs three files at the same time, each in its own browser. Only the first one signs in, the others take over its session. The scenarios of a file still run one after the other. Workers share the environment and the user, so give records unique names with `{{random}}`.

`--propose-fixes` looks at failures which a renamed field, option or button explains, and writes the corrected sentences to `reports/fixes.patch`. Nothing is changed and the run still fails: a missing name can also be a bug of the app.

If no scenario matches the filters, the run fails with "No scenario matched the filters."

### check

```bash
npx d365-test check
npx d365-test check scenarios/accounts.d365.md
```

```text
✓ 6 scenario(s) in 2 file(s): every sentence is understood.
```

`check` finds sentences which are not understood, table steps without rows, and variables which are used before they are defined. It needs no browser, no network and no sign in, so it runs in a second. Run it in your editor, in a pre-commit hook and at the start of a pipeline.

It does not know your forms. A wrong field label is only found when the step runs. For this, use `describe`.

### steps

```bash
npx d365-test steps
npx d365-test steps --search subgrid
npx d365-test steps --lang es
npx d365-test steps --json
npx d365-test steps --markdown
```

`--lang es` shows the Spanish sentences, `--search` filters by a word, `--json` prints the catalog of both languages as JSON, `--markdown` prints it as Markdown (this is how [16_StepCatalog.md](./16_StepCatalog.md) is made).

### describe

```bash
npx d365-test describe account
npx d365-test describe account --record "Contoso"
npx d365-test describe account --app "Sales Hub" --json
npx d365-test describe account --fake
```

It opens the create form of a table (or, with `--record`, the record with that name) and prints what it finds, with exactly the names to use in a scenario (shortened here):

```text
Form: account · "Account" · create

Fields (label · logical name · type · state · value):
  - "Account Name" · name · string · editable, required · empty  [Summary › Account Information]
  - "Relationship Type" · customertypecode · optionset · editable · empty  [Summary › Account Information]
      options: "Competitor", "Customer", "Partner", "Preferred Customer"
  - "Primary Contact" · primarycontactid · lookup · editable · empty  [Summary › Account Information]
      lookup to: contact
  - "Credit Hold" · creditonhold · boolean · editable · "No"  [Details › Billing]
  - "Credit Limit" · creditlimit · money · editable · empty  [Details › Billing]

Tabs and sections:
  - "Summary" · SUMMARY_TAB · open
      - "Account Information" · ACCOUNT_INFORMATION
  - "Details" · DETAILS_TAB
      - "Billing" · BILLING

Subgrids:
  - "Contacts" · Contacts · contact

Buttons:
  - "Save (CTRL+S)"
  - "New"
```

The table can be given by logical name or by display name. `--json` prints the same as data.

### login

```bash
npx d365-test login --url https://yourorg.crm4.dynamics.com
```

A browser opens the environment. Sign in as the test user, with MFA if needed. As soon as Dynamics 365 has loaded, the session is saved to `.auth/d365.json` (change it with `--session`) and the browser closes. You have up to ten minutes.

`login --as "Sales Manager"` saves the session of a further test user, for the step `As "Sales Manager"`.

`run`, `describe` and the other commands use this file automatically. The file grants access as this user: keep it out of git (`init` adds `.auth/` to `.gitignore`). When the session expires, run `login` again.

### record

```bash
npx d365-test record scenarios/new-account.d365.md --url https://yourorg.crm4.dynamics.com
```

Use the app as usual: open lists and records, fill in fields, save, click buttons. Every sentence is printed as it is written. Effects of what you do, such as a field which gets locked, become checks. Press Ctrl+C when you are done, then read the file: remove what does not matter, and add a cleanup for records which it creates.

You work in the real environment while recording. Everything you save is saved.

### repl

```bash
npx d365-test repl --headed
```

Type a sentence and see what it does.

### init

```bash
npx d365-test init
npx d365-test init --lang es --url https://yourorg.crm4.dynamics.com --app "Sales Hub"
```

| File | Content |
| --- | --- |
| `d365-test.config.json` | `url`, `app`, `language`, `scenarios`, `artifactsDir` |
| `.env.example` | The environment variables, to copy to `.env` |
| `scenarios/accounts.d365.md` | An example scenario (`cuentas.d365.md` with `--lang es`) |
| `.mcp.json` | Registers the MCP server for AI agents |
| `.claude/skills/d365-test-writer/SKILL.md` | The skill which teaches agents to write scenarios |

Files which exist are left alone unless you pass `--force`. `.env`, `.auth/` and `reports/` are added to `.gitignore`.

### demo and fake

```bash
npx d365-test demo
npx d365-test demo --lang es --headed --slow-mo 300
npx d365-test fake --port 4173
```

`demo` runs the example scenarios against a simulated Dynamics 365, so no environment is needed. Pass your own files to run them against it. A JUnit file is only written if you pass `--junit <file>`.

`fake` serves the simulated environment until you press Ctrl+C. It is useful for trying scenarios, or as the target of a Playwright Test project. `--port` defaults to 4173.

`run`, `describe`, `generate` and `import` also accept `--fake` to use the simulated environment instead of a real one.

## Options

| Option | Meaning | Default |
| --- | --- | --- |
| `--url <url>` | Environment to test, e.g. `https://contoso.crm4.dynamics.com` | |
| `--app <name>` | App to open, by name, unique name or id | |
| `--user <name>` | User for signing in. The password is only read from `D365_UI_TEST_PASSWORD` | |
| `--fake` | Use the simulated environment | |
| `--headed` | Show the browser | |
| `--headless` | Hide the browser, to override `headless: false` of the config file | headless |
| `--slow-mo <ms>` | Slow down every browser action, for watching | |
| `--browser <name>` | `chromium`, `firefox` or `webkit` | `chromium` |
| `--channel <name>` | Use an installed browser, e.g. `msedge` or `chrome` | |
| `--tags <a,b>` | Only run scenarios with one of these tags | |
| `--exclude-tags <a,b>` | Skip scenarios with one of these tags | |
| `--name <text>` | Only run scenarios whose name contains this text | |
| `--tables <a,b>`, `--solution <name>` | Only run scenarios which use these tables, or those of a solution | |
| `--workers <n>` | Number of files which run at the same time | `1` |
| `--watch` | Run a file again whenever it is saved | |
| `--propose-fixes` | Write a patch if names were renamed | |
| `--html` | Write a report with a screenshot of each step | |
| `--video` | Film each scenario. The videos are in the folder `videos` next to the report, which shows them. Needs `npx playwright install ffmpeg` once, the window does that by itself. | |
| `--trace` | Record a Playwright trace of each scenario | |
| `--skip-invalid` | Run the other files if sentences of a file are not understood. Its scenarios count as failed | |
| `--update-screenshots` | Take the pictures of "The form looks like ..." again | |
| `--publish` | Send the results to the test plan in Azure DevOps | |
| `--artifacts <folder>` | Folder for screenshots and reports | `reports` |
| `--junit <file>` | JUnit report file | `reports/junit_d365.xml` |
| `--no-junit` | Write no JUnit report | |
| `--session <file>` | Saved session to use, and to write with `login` | `.auth/d365.json` |
| `--timeout <ms>` | Timeout for navigation and for waiting until D365 is idle | `60000` |
| `--assert-timeout <ms>` | How long checks wait for the expected state | `5000` |
| `--lang <en\|es\|de\|fr\|pt>` | Language of messages and examples, of `steps`, and of generated scenarios | `en` |
| `--config <file>` | Config file | `d365-test.config.json` |
| `-h`, `--help` | Show the help | |
| `-v`, `--version` | Show the version | |

Options of single commands:

| Option | Command | Meaning |
| --- | --- | --- |
| `--search <text>` | `steps` | Only show sentences which contain the text |
| `--json` | `steps`, `describe`, `check`, `run` | Print data instead of text. `run` prints one JSON object per line: `scenarioStart`, `step` and `scenarioEnd`. |
| `--markdown` | `steps` | Print the catalog as Markdown |
| `--record <name>` | `describe` | Open the record with this name instead of a new form |
| `--table <name>` | `describe`, `generate` | The table, instead of the argument |
| `--as <name>` | `login` | The test user whose session is saved |
| `--file <file>` | `generate` | Take the description from a file |
| `--work-item <id>` | `generate` | Take it from a work item or test case in Azure DevOps |
| `--with-form` | `generate` | Find out from the description which form it is about, and use its real labels |
| `--from-form` | `generate` | Propose tests for the form of `--table` |
| `--port <n>` | `fake` | Port of the simulated environment (4173) |
| `--force` | `init` | Replace files which exist |
| `--out <file>` | `generate`, `import` | Write the scenario to a file. For `import` the folder for the scenarios, or with `--list` the file for the use cases |
| `--list` | `import` | Only show the use cases which were found |
| `--only <ids>` | `import` | Only these use cases, e.g. `TC-1,TC-2` |
| `--model <name>` | `generate`, `import` | The Claude model |

Passwords, MFA secrets and API keys have no option. They are only read from environment variables, so they do not end up in the shell history or in process lists.

## The configuration file

`d365-test.config.json` in the working directory is read if it exists. All keys are optional.

```json
{
    "url": "https://yourorg.crm4.dynamics.com",
    "app": "Sales Hub",
    "userName": "tester@yourorg.onmicrosoft.com",
    "browser": "chromium",
    "channel": "msedge",
    "headless": true,
    "slowMo": 0,
    "scenarios": ["scenarios"],
    "artifactsDir": "reports",
    "junit": "reports/junit_d365.xml",
    "session": ".auth/d365.json",
    "timeout": 60000,
    "settleTime": 2000,
    "assertTimeout": 5000,
    "language": "en",
    "viewport": { "width": 1600, "height": 900 },
    "variables": { "company": "Contoso" }
}
```

| Key | Meaning | Default | Environment variable |
| --- | --- | --- | --- |
| `url` | URL of the environment | | `D365_UI_TEST_URL` |
| `app` | Name, unique name or id of the app to open | | `D365_UI_TEST_APP` |
| `userName` | User for signing in | | `D365_UI_TEST_USERNAME` |
| `browser` | `chromium`, `firefox` or `webkit` | `chromium` | |
| `channel` | Installed browser, e.g. `msedge`, `chrome` | | |
| `headless` | Run without showing the browser | `true` | `D365_UI_TEST_HEADLESS` (`false`, `0`, `no`, `off` mean false) |
| `slowMo` | Slows every browser action down by this many ms | | |
| `scenarios` | Files or folders with scenarios | `["scenarios"]` | |
| `artifactsDir` | Folder for screenshots and reports | `reports` | |
| `junit` | JUnit file, or `false` for none | `<artifactsDir>/junit_d365.xml` | |
| `session` | File with the saved sign in session | `.auth/d365.json` | |
| `timeout` | Navigation timeout, in ms | `60000` | |
| `settleTime` | How long D365 has to stay idle after an action, in ms | `2000` | |
| `assertTimeout` | How long checks wait for the expected state, in ms | `5000` | |
| `language` | `en`, `es`, `de`, `fr` or `pt` | `en` | |
| `viewport` | Size of the browser window | `1600` x `900` | |
| `timezone` | Time zone of the test user in Dynamics 365, e.g. `America/Lima`. Set it if it differs from the one of the computer, as dates are off by a day otherwise. | the one of the computer | |
| `variables` | Variables for all scenarios, as `{{name}}` | | |
| `portalUrl` | Address of the Power Pages site | | `D365_UI_TEST_PORTAL_URL` |
| `azureDevOps` | `{ "url": "https://dev.azure.com/contoso/Sales", "testPlan": 42 }`, see [Azure DevOps](#azure-devops-and-xray) | | |

The password and the MFA secret are not keys of this file. The file is meant to be committed, so they are read from the environment only. If the file contains `password` or `mfaSecret`, every command stops with a message which says so:

| Environment variable | Meaning |
| --- | --- |
| `D365_UI_TEST_PASSWORD` | Password of the test user |
| `D365_UI_TEST_MFA_SECRET` | TOTP secret of the test user, if MFA is enforced. Codes are generated locally. |
| `D365_UI_TEST_PORTAL_USERNAME`, `D365_UI_TEST_PORTAL_PASSWORD` | Local account of the Power Pages site. For `as Partner`, the names end with `_PARTNER`. |
| `AZURE_DEVOPS_PAT` | Personal access token for `--publish` and `--work-item` |

Two more variables are read when a browser is launched, by every command and by `XrmUiTest.launch`:

| Environment variable | Meaning |
| --- | --- |
| `D365_UI_TEST_BROWSER_CHANNEL` | Use an installed browser, e.g. `msedge` |
| `D365_UI_TEST_BROWSER_PATH` | Path of a browser executable |

The order is: defaults, then the config file, then environment variables, then command line options. The last one wins.

### The .env file

If a `.env` file exists in the working directory, it is read at the start. A variable which is already set in the environment is not overwritten.

```text
D365_UI_TEST_URL=https://yourorg.crm4.dynamics.com
D365_UI_TEST_APP=Sales Hub
D365_UI_TEST_USERNAME=tester@yourorg.onmicrosoft.com
D365_UI_TEST_PASSWORD=
D365_UI_TEST_MFA_SECRET=
D365_UI_TEST_HEADLESS=true
```

Never commit this file. Leave user and password empty if you sign in once with `d365-test login`.

## Reports

Everything goes to the `artifactsDir` (`reports/`):

| File | Content |
| --- | --- |
| `junit_d365.xml` | One test suite per file, one test case per scenario. Failures carry the failed step and the message, `system-out` lists all steps. Azure DevOps, GitHub Actions, GitLab and Jenkins read it. |
| `report.html` | With `--html`: all scenarios with a screenshot of each step, in a single file which can be sent to anybody. The screenshots show the data of the environment. |
| `traces/*.zip` | With `--trace`: open one with `npx playwright show-trace`. **A trace contains the requests of the browser with its session. Whoever has it can act as the test user, so don't publish it.** |
| `fixes.patch` | With `--propose-fixes` |
| `<feature>--<scenario>.png` | A screenshot of the whole page at the moment a scenario failed. |
| `<name>.png` | Screenshots taken with the step `Take a screenshot as "name"`. |

The console shows every step with its time, the error of the failed one, and a summary:

```text
1 scenario(s): 0 passed, 1 failed, 0 skipped  (2.5s)
JUnit report: reports/junit_d365.xml
```

Pipelines which publish these files: [10_DevOps.md](./10_DevOps.md).

## Azure DevOps and Xray

Give a scenario the number of its test case as a tag, set `azureDevOps` in the config file and the variable `AZURE_DEVOPS_PAT` (scope "Test Management (Read & write)"), then run with `--publish`:

```markdown
## The credit limit is locked while the account is on credit hold @TC123
```

A test run is created in the test plan. If several scenarios belong to a test case, all of them have to pass.

`npx d365-test generate --work-item 123` writes scenarios from a user story with its acceptance criteria, or from the steps of a test case (scope "Work Items (Read)"). The text of the work item is sent to the Claude API.

For Xray, tag scenarios with the key of the test (`@SALES-123`) and import `junit_d365.xml`. The key is in the property `test_key`.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Everything passed, or the command finished (`steps`, `describe`, ...). |
| `1` | Scenarios failed, sentences were not understood, no scenario matched the filters, or an error such as a failed sign in happened. |
| `2` | Wrong usage: unknown command or option, an option value which is not valid (`--lang xx`, `--timeout abc`), or no scenario files found. The message ends with `Run "d365-test --help" for usage.` |

## Next

- Plain language: [15_NaturalLanguage.md](./15_NaturalLanguage.md)
- In Playwright Test: [18_PlaywrightTest.md](./18_PlaywrightTest.md)
- Troubleshooting: [13_Troubleshooting.md](./13_Troubleshooting.md)
