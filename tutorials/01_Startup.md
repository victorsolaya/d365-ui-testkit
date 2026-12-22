# Startup

This tutorial shows how to start a browser, sign in to Dynamics 365 and get a first test running.

## Install

```bash
npm install --save-dev d365-ui-testkit playwright
npx playwright install chromium
```

Playwright is a peer dependency: you install it yourself, version 1.51 or newer. Node.js 22.12 or newer is needed.

No browser to download? Use the one which is installed on the machine, see [Which browser](#which-browser).

## Basics

The library does not need a test runner. This is a plain script:

```ts
import { XrmUiTest } from "d365-ui-testkit";

const xrmTest = new XrmUiTest();

// Start the browser. headless: false shows it, which is easier when you debug.
await xrmTest.launch("chromium", { headless: false });

// Sign in and open Dynamics 365
await xrmTest.open(process.env.D365_UI_TEST_URL!, {
    userName: process.env.D365_UI_TEST_USERNAME,
    password: process.env.D365_UI_TEST_PASSWORD,
    mfaSecret: process.env.D365_UI_TEST_MFA_SECRET
});

await xrmTest.Navigation.openAppByName("Sales Hub");

// ... your test ...

await xrmTest.close();
```

In a test runner such as Vitest, start and stop it in the hooks:

```ts
import { afterAll, beforeAll, expect, test } from "vitest";
import { XrmUiTest } from "d365-ui-testkit";

const xrmTest = new XrmUiTest();

beforeAll(async () => {
    await xrmTest.launch("chromium", { headless: true });
    await xrmTest.open(process.env.D365_UI_TEST_URL!, {
        userName: process.env.D365_UI_TEST_USERNAME,
        password: process.env.D365_UI_TEST_PASSWORD,
        mfaSecret: process.env.D365_UI_TEST_MFA_SECRET
    });
}, 180_000);

afterAll(async () => {
    await xrmTest.close();
});

test("a new account has no credit limit", async () => {
    await xrmTest.Navigation.openCreateForm("account");

    expect(await xrmTest.Attribute.getValue("creditlimit")).toBeNull();
}, 60_000);
```

Dynamics 365 is slow to start, so give hooks and tests a generous timeout.

With Playwright Test you do not write this at all, the fixtures do it. See [18_PlaywrightTest.md](./18_PlaywrightTest.md).

### Credentials

Never write them into the code or into a file in your repository. Read them from environment variables:

| Variable | Content |
| --- | --- |
| `D365_UI_TEST_URL` | `https://yourorg.crm4.dynamics.com` |
| `D365_UI_TEST_USERNAME` | The test user |
| `D365_UI_TEST_PASSWORD` | Its password |
| `D365_UI_TEST_MFA_SECRET` | The MFA secret, only if the user needs MFA |

Locally, put them into a `.env` file (and into `.gitignore`) and load it at the top of your test setup with `process.loadEnvFile()`, which Node.js has built in. In a pipeline use secret variables, see [10_DevOps.md](./10_DevOps.md).

### launch

```ts
launch(browser = "chromium", launchOptions?, contextOptions?)
```

| Parameter | Meaning |
| --- | --- |
| `browser` | `"chromium"`, `"firefox"` or `"webkit"` |
| `launchOptions` | The options of Playwright's `browserType.launch`, e.g. `{ headless: false, slowMo: 300 }` |
| `contextOptions` | The options of Playwright's `browser.newContext`, e.g. `{ storageState: ".auth/d365.json", acceptDownloads: true }` |

It returns `[browser, context, page]`, and they are also available as `xrmTest.browser`, `xrmTest.context` and `xrmTest.page`. The viewport is `null` by default, so the window keeps the size of the browser. Pass `viewport` in the context options to change it.

### Which browser

Without options, Playwright's own Chromium is used (`npx playwright install chromium`). To use a browser which is installed already, set one of these environment variables. `launch` picks them up:

| Variable | Example |
| --- | --- |
| `D365_UI_TEST_BROWSER_CHANNEL` | `msedge` or `chrome` |
| `D365_UI_TEST_BROWSER_PATH` | `/usr/bin/chromium` |

## Signing in

### D365 online organizations

The default Microsoft sign in is handled. Nothing to take care of. The sign in looks at the page which is shown and reacts to it, so the account picker, the password page, the MFA prompt and the "Stay signed in?" question work in any order.

If the sign in page reports a problem, such as a wrong password, `open` throws a `LoginError` at once and does not retry, so that the account is not locked. Timeouts and network errors are retried (`loginRetries`, default 3).

### Saved sessions

Signing in again for every test run is slow, and MFA makes it harder. Sign in once and keep the session:

```bash
npx d365-test login --url https://yourorg.crm4.dynamics.com
```

A browser opens, you sign in by hand, with MFA if needed, and the session is saved to `.auth/d365.json`. Use it as `storageState`:

```ts
await xrmTest.launch("chromium", { headless: true }, { storageState: ".auth/d365.json" });
await xrmTest.open(process.env.D365_UI_TEST_URL!);
```

You can also save a session from your code, after signing in with user and password:

```ts
await xrmTest.launch("chromium", { headless: false });
await xrmTest.open(url, { userName, password, mfaSecret, staySignedIn: true });
await xrmTest.saveSession(".auth/d365.json");
```

`staySignedIn: true` answers "Stay signed in?" with Yes, which makes the saved session last longer. Treat the session file like a password and never commit it.

### Custom authentication pages

If you are redirected to a custom sign in page (for example ADFS), tell the library which fields to fill. Some pages need the user name and the password, some only the password.

```ts
await xrmTest.open(url, {
    userName: process.env.D365_UI_TEST_USERNAME,
    password: process.env.D365_UI_TEST_PASSWORD,
    userNameFieldSelector: "#userName_input",
    passwordFieldSelector: "#password_input",
    trustedLoginHosts: ["adfs.contoso.com"]
});
```

Both values are CSS selectors. You find them with the developer tools of your browser, usually the inputs have an id. The Enter key is pressed after typing, so no selector for the sign in button is needed.

### Multi factor authentication (OTP)

If your test user needs MFA with an authenticator app, give the library the **secret** of the registration. It generates the codes itself, no other package is needed.

To get the secret, register an authenticator app for the user. When the QR code is shown, choose the option which says that you can not scan it, and copy the secret key. Then pass it:

```ts
await xrmTest.open(url, {
    userName: process.env.D365_UI_TEST_USERNAME,
    password: process.env.D365_UI_TEST_PASSWORD,
    mfaSecret: process.env.D365_UI_TEST_MFA_SECRET
});
```

The code is typed when the sign in page asks for it. If the page offers a push notification first, the library switches to entering a code.

For a non Microsoft MFA provider, two more options exist: `mfaFieldSelector` (the input for the code) and `mfaToggleFieldSelector` (a toggle which has to be clicked before the input appears).

You can also create a code yourself:

```ts
import { TestUtils } from "d365-ui-testkit";

const code = TestUtils.generateOtp(process.env.D365_UI_TEST_MFA_SECRET!);
```

> If the codes are not accepted, check that the clock of your machine is synchronized. Even a small difference to the world time gives wrong codes.

### All options of open

`open(url, properties)` takes:

| Property | Meaning |
| --- | --- |
| `appId` | Id of the app to open after signing in |
| `userName`, `password` | Credentials. Leave them out for a saved session or SSO. |
| `mfaSecret` | The MFA secret |
| `userNameFieldSelector`, `passwordFieldSelector` | CSS selectors for custom sign in pages |
| `trustedLoginHosts` | Hosts which may receive the password and MFA codes, besides the ones of Microsoft and the organization itself. Needed for ADFS, Okta and the like, `*.okta.com` stands for all subdomains. Environment variable: `D365_UI_TEST_TRUSTED_LOGIN_HOSTS`, comma separated |
| `mfaFieldSelector`, `mfaToggleFieldSelector` | CSS selectors for a non Microsoft MFA provider |
| `staySignedIn` | Answer "Stay signed in?" with Yes. Default: No. |

## Settings

```ts
const xrmTest = new XrmUiTest({ timeout: 120_000, settleTime: 2000 });

// or later
xrmTest.settings = { debugMode: true };
```

| Setting | Meaning | Default |
| --- | --- | --- |
| `timeout` | Timeout for navigation and for waiting for Dynamics 365, in ms | `60000` |
| `settleTime` | How long the page has to stay idle after an action, in ms | `2000` |
| `pollInterval` | How often the idle state is checked, in ms | `200` |
| `loginRetries` | How often a sign in is retried after a timeout or network error | `3` |
| `debugMode` | Prints more about what is going on | `false` |
| `performanceMode` | Adds `&perf=true` to the URL, which shows the performance overlay of Microsoft | `false` |

## Using a page you already have

If another tool owns the page, for example Playwright Test, attach to it instead of launching a browser:

```ts
const xrmTest = XrmUiTest.fromPage(page);
await xrmTest.open(url);
```

`close()` then does not close the browser, as it is not yours.

## In plain language

The same can be done without code. Put the environment into `d365-test.config.json` (or the environment variables above), sign in once with `npx d365-test login`, and write:

```markdown
---
app: Sales Hub
---
# Start

## The app opens
- Create a new account
- Account Name is required
```

Run it with `npx d365-test run`. To open another app in the middle of a scenario:

```markdown
## Another app
- Open the app "Sales Hub"
- Create a new account
```

Plain language in your own code: `await xrmTest.runSteps("Create a new account")`. See [15_NaturalLanguage.md](./15_NaturalLanguage.md).
