# DevOps

Once you have working tests, run them automatically in a pipeline. Both pipelines below do the same:

1. Install Node.js and your dependencies.
2. Install the browser.
3. Run `npx d365-test run` with the environment and the credentials taken from secret pipeline variables.
4. Publish the JUnit file `reports/junit_d365.xml` and the screenshots in `reports/`, also when tests failed.

`d365-test run` ends with exit code `1` if a scenario failed, so the pipeline step fails. See [17_CommandLine.md](./17_CommandLine.md) for the exit codes and the reports.

## Credentials

**Never check credentials into your repository.** The library reads them from environment variables:

| Variable | Content | Secret? |
| --- | --- | --- |
| `D365_UI_TEST_URL` | `https://yourorg.crm4.dynamics.com` | no |
| `D365_UI_TEST_USERNAME` | The test user | no |
| `D365_UI_TEST_PASSWORD` | Its password | **yes** |
| `D365_UI_TEST_MFA_SECRET` | The TOTP secret of the user, only if it needs MFA. Codes are generated on the agent. | **yes** |
| `D365_UI_TEST_APP` | Optional: the app to open | no |

Store the password and the MFA secret as secrets of the pipeline, never in the YAML file. Use a test user which exists for this purpose. One time passwords depend on the clock of the agent, so it has to be correct.

Pipelines run without a display, so the browser is headless. This is the default. `D365_UI_TEST_HEADLESS=false` shows it, which only makes sense on your own machine.

## GitHub Actions

Create the secrets under *Settings > Secrets and variables > Actions*: `D365_URL`, `D365_USERNAME`, `D365_PASSWORD` and, if needed, `D365_MFA_SECRET`.

```yaml
# .github/workflows/ui-tests.yml
name: UI tests

on:
  push:
    branches: [main]
  schedule:
    # Every night at 03:17 UTC
    - cron: "17 3 * * *"
  workflow_dispatch:

jobs:
  ui-tests:
    runs-on: ubuntu-latest
    timeout-minutes: 60

    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm

      - run: npm ci

      - name: Install the browser
        run: npx playwright install --with-deps chromium

      - name: Check the scenarios
        run: npx d365-test check

      - name: Run the scenarios
        run: npx d365-test run
        env:
          D365_UI_TEST_URL: ${{ secrets.D365_URL }}
          D365_UI_TEST_USERNAME: ${{ secrets.D365_USERNAME }}
          D365_UI_TEST_PASSWORD: ${{ secrets.D365_PASSWORD }}
          D365_UI_TEST_MFA_SECRET: ${{ secrets.D365_MFA_SECRET }}

      - name: Publish the reports
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: ui-test-reports
          path: |
            reports/junit_d365.xml
            reports/*.png
          if-no-files-found: ignore
```

`npx d365-test check` comes first on purpose: typos in sentences are found in a second, without a browser and without signing in.

A secret which does not exist is an empty string, so leaving out `D365_MFA_SECRET` is fine.

To run only some scenarios, add options: `npx d365-test run --tags smoke`.

## Azure DevOps

Create the pipeline variables `crmUrl`, `userName`, `userPassword` and `mfaSecret` (*Pipelines > Edit > Variables*). Mark `userPassword` and `mfaSecret` as secret. **Create `mfaSecret` even if you do not use MFA and leave it empty:** Azure DevOps keeps the text `$(mfaSecret)` for a variable which does not exist, and this text would be used as the secret.

Secret variables are not passed to scripts automatically, so they are mapped in `env`:

```yaml
# azure-pipelines.yml
trigger:
  branches:
    include:
      - main

schedules:
  - cron: "17 */2 * * *"
    displayName: Every two hours
    branches:
      include:
        - main
    always: true

pool:
  vmImage: ubuntu-latest

steps:
  - task: NodeTool@0
    inputs:
      versionSpec: "22.x"
    displayName: Install Node.js

  - script: |
      npm ci
      npx playwright install --with-deps chromium
    displayName: Install dependencies and the browser

  - script: npx d365-test check
    displayName: Check the scenarios

  - script: npx d365-test run
    displayName: Run the scenarios
    env:
      D365_UI_TEST_URL: $(crmUrl)
      D365_UI_TEST_USERNAME: $(userName)
      D365_UI_TEST_PASSWORD: $(userPassword)
      D365_UI_TEST_MFA_SECRET: $(mfaSecret)

  - task: PublishTestResults@2
    displayName: Publish the test results
    condition: always()
    inputs:
      testResultsFormat: JUnit
      testResultsFiles: reports/junit_d365.xml
      failTaskOnFailedTests: false

  - task: PublishBuildArtifacts@1
    displayName: Publish the screenshots
    condition: always()
    inputs:
      PathtoPublish: reports
      ArtifactName: Reports
      publishLocation: Container
```

`PublishTestResults@2` shows every scenario as a test in the *Tests* tab of the run. `PublishBuildArtifacts@1` uploads the whole `reports` folder: the JUnit file and a screenshot of every scenario which failed. `failTaskOnFailedTests: false` is fine here, because the step which runs the scenarios already fails the pipeline.

## With Playwright Test

If you run your tests with Playwright Test ([18_PlaywrightTest.md](./18_PlaywrightTest.md)), replace the line which runs the scenarios by `npx playwright test`, with the same environment variables. Publish `playwright-report/` and the folder of the JUnit reporter you configured instead of `reports/`.

## Remarks

- Use the same major version of Node.js as on your machine, at least 22.12.
- Give the job a generous timeout. Scenarios should create their own data, so that a failed run does not disturb the next one. A `### Cleanup` section removes what a scenario created, also when it failed.
- If the browser fails to start, see [13_Troubleshooting.md](./13_Troubleshooting.md).
