# Troubleshooting

## A step is not understood

```text
scenarios/accounts.d365.md:5  Step is not understood: Open the moon
      did you mean: Open the app "Sales Hub"
```

Only sentences of the catalog work. Nothing is guessed.

- `npx d365-test steps` lists them, `npx d365-test steps --search subgrid` filters, `--lang es` shows the Spanish ones.
- `npx d365-test check` checks all files in a second, without a browser, and suggests the closest sentences.
- Put names in quotes if they contain words like `to`, `in`, `is`, `a`, `en`, `es`: `Set "Number of Employees" to 25`.
- If the catalog really can not say what you need, write your own sentence with `defineStep`, see [15_NaturalLanguage.md](./15_NaturalLanguage.md).

## A field, tab, button or option is not found

```text
Field "Account Nam" was not found on the account form, neither by label nor by logical name. Did you mean: "Account Name"?
```

`check` can not find this, as it does not know your forms. Look at the real names:

```bash
npx d365-test describe account
```

Use the labels of any language which is installed in the environment, and for tabs and sections the ones which the test user sees. Logical names work in every language. If a name matches several fields, the message lists their logical names.

## "Attribute has no unlocked and visible control"

A user could not set this value, so the library refuses. Typical causes: the field is on another tab (open it first with `Open the tab Details`), a business rule locks it, or the user has no permission. From code, `forceValue: true` skips the check:

```ts
await xrmTest.Attribute.setValue("creditlimit", 5000, { forceValue: true });
```

## A check fails, although the value is right

Checks wait for the expected state. The wait is 5 seconds by default. If a plugin or a business rule is slower, raise it: `--assert-timeout 15000`, `assertTimeout` in `d365-test.config.json`, or `use.d365.assertTimeout` in Playwright Test.

Also look at the message. It says what was found: `Expected "Credit Limit" to be locked, but it is editable`. Options are compared by their label, lookups by the name of the record, dates by day.

## Signing in fails

```bash
npx d365-test login
```

It opens a browser, you sign in by hand (MFA works), and the session is saved to `.auth/d365.json`. Later runs use it. If tests worked before and suddenly fail at the sign in, the session has expired: run `login` again.

Other causes:

- A wrong password stops the sign in at once with `Sign in failed: ...`, it is not retried, so the account is not locked.
- `The sign in page asks for a MFA code, but no 'mfaSecret' was passed`: set `D365_UI_TEST_MFA_SECRET`.
- MFA codes are not accepted: the clock of your machine is off. Synchronize it.
- The page which shows up is not the one of Microsoft: pass the selectors of your sign in page, see [01_Startup.md](./01_Startup.md).
- "No user is configured": set `D365_UI_TEST_USERNAME` and `D365_UI_TEST_PASSWORD`, or use `login`.

## No browser is installed

```text
browserType.launch: Executable doesn't exist at ...
```

Install the browser of Playwright:

```bash
npx playwright install chromium
```

On Linux build agents add `--with-deps`. If you can not download a browser, use one which is on the machine:

```bash
export D365_UI_TEST_BROWSER_CHANNEL=msedge
# or
export D365_UI_TEST_BROWSER_PATH=/usr/bin/chromium
```

## The browser closes itself while signing in

Edge does this in a new profile once Dynamics 365 has accepted a work account. Use Chrome or the browser of Playwright for `d365-test login`, i.e. remove `"channel": "msedge"` and `D365_UI_TEST_BROWSER_CHANNEL`. The window of `d365-test ui` chooses the right one.

## I want to see what the test does

```bash
npx d365-test run --headed --slow-mo 300
```

`--slow-mo 300` waits 300 ms between actions. For a trace with screenshots of every step, use Playwright Test ([18_PlaywrightTest.md](./18_PlaywrightTest.md)).

## Navigation timeouts lead to test failures

Most navigation functions wait until the page has been idle for 2 seconds in a row (`settleTime`). If it gets busy during that time, the 2 seconds start again. When it never settles, a timeout error says so, with the current URL.

To find out which requests are still running, wrap the call in `TestUtils.trackTimedOutRequest`:

```ts
await TestUtils.trackTimedOutRequest(xrmTest.page, () => xrmTest.Navigation.openAppById("3a5ff736-45a5-4318-a05e-c8a98761e64a"));
```

If it times out, the URLs of the requests which did not finish are printed to the console. You can also raise the timeout, `timeout` in the settings of `XrmUiTest` or in `d365-test.config.json`, and turn on `debugMode` to see more.

## A button is not found

```text
Button "Check Credit" was not found. Did you mean: "Check credit"? Visible buttons: ...
```

Buttons are found by their label, also in the more commands menu. The user needs the permission, and the display rules of the button have to show it. `npx d365-test describe account` lists the buttons of the form. In code, `xrmTest.Button.list()` does.

## "Variable ... is used before it is defined"

A `{{name}}` has to come from a step before it, such as `Remember the record as customer`, `Define variable ...` or `Create ... via API as name`. Built in variables like `{{random}}` and `{{today}}` are always there. Variables of the configuration file are known to `check` and `run`; with Playwright Test, name them in `defineScenarios("scenarios", { knownVariables: [...] })`.

## Duplicates stop the save

`Save` fails if Dynamics 365 finds duplicates. Use `Save the record ignoring duplicates`, or `xrmTest.Entity.save(true)`. Better: give records unique names with `{{random}}`.

## A scenario leaves data behind

Cleanup steps run after every scenario, also when it failed. Remember the record after saving it, and delete it in `### Cleanup`:

```markdown
## Create an account
- Create a new account
- Set Account Name to "Contoso {{random}}"
- Save
- Remember the record as customer

### Cleanup
- Delete {{customer}} via API
```

If a scenario fails before the record is remembered, there is nothing to delete. Create the record with `Create an account via API as customer` instead, which remembers it at once.

## Still stuck

Run with `--headed --slow-mo 300`, look at the screenshot in `reports/`, and open an issue with the step and the full error message.
