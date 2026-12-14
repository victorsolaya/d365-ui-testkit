# Test Utils

These are helpers for tasks which come up often when you write UI tests. They are in the namespace `TestUtils`:

```ts
import { TestUtils } from "d365-ui-testkit";
```

## clearFiles

Deletes files from a folder, for example downloads or reports of a previous run. Only files are deleted, never folders.

```ts
// Delete all files
await TestUtils.clearFiles("./reports");

// Only files with these endings, and create the folder if it does not exist
await TestUtils.clearFiles("./reports", [".png", ".xml"], true);
```

| Parameter | Meaning | Default |
| --- | --- | --- |
| `pathName` | The folder | |
| `fileEndings` | Endings of the files to delete. Leave it out to delete all. | |
| `createIfNotFound` | Create the folder if it does not exist | `false` |

## checkForFile

Checks whether a file (most often found by its ending) has arrived in a folder, for example after a download. It tries several times and returns `true`, or throws an error if nothing shows up.

```ts
await TestUtils.checkForFile(undefined, "./downloads", [".pdf"]);
```

| Parameter | Meaning | Default |
| --- | --- | --- |
| `page` | Not used any more. Pass `undefined`. | |
| `pathName` | The folder | |
| `fileEndings` | Endings, or full names, to look for | |
| `sleepTime` | Time between two tries, in ms | `500` |
| `numberOfTries` | How often to try | `10` |

A folder which does not exist yet counts as empty.

## takeScreenShotOnFailure

Useful to see what happened when a test failed in a pipeline. It wraps your test function. If the function throws, it takes a screenshot of the page, saves it under the given path and throws the same error again, so no information is lost.

```ts
import { test } from "vitest";

test("open the app", TestUtils.takeScreenShotOnFailure(() => xrmTest.page, "./reports/openApp.png", async () => {
    await xrmTest.Navigation.openAppByName("Sales Hub");
}));
```

The first parameter is a function which returns the page, because the page may not exist yet when the test is defined. The folder of the screenshot is created. If taking the screenshot fails, this is logged and the error of your test is thrown, not the screenshot error.

Playwright Test does this by itself with `screenshot: "only-on-failure"`. The `d365-test` command saves a screenshot for every failed scenario.

## trackTimedOutRequest

Helps when navigation timeouts happen. When pages load, the library waits until all requests are finished (`timeout` of the settings, 60 seconds by default). If a request never finishes, this function tells you which one.

```ts
await TestUtils.trackTimedOutRequest(xrmTest.page, () => xrmTest.Navigation.openAppById(appId));
```

The first parameter is the page, the second the call which runs into the timeout. If the call fails, the URLs of the requests which were still running are printed to the console, and the error is thrown again. If it works, you get its result:

```ts
const appId = await TestUtils.trackTimedOutRequest(xrmTest.page, () => xrmTest.Navigation.openAppByName("Sales Hub"));
```

If you find requests which are not needed for Dynamics 365 and which hold the page up, please report them as an issue.

## generateOtp

Creates the current one time password for the MFA secret of an authenticator registration. This is the same code which the library types when you pass `mfaSecret` to `open`.

```ts
const code = TestUtils.generateOtp(process.env.D365_UI_TEST_MFA_SECRET!);
```

An object as second parameter changes `digits` (6), `period` in seconds (30), `algorithm` (`sha1`, `sha256` or `sha512`) and `timestamp`.

## In plain language

The files which a download produced can not be checked with a sentence. For what is covered, there are sentences:

```markdown
## Screenshots and waiting
- Create a new account
- Take a screenshot
- Take a screenshot as "new-account"
- Wait until the form is ready
- Wait 2 seconds
```

Screenshots go to the `reports` folder (`--artifacts` changes it). Waiting for a fixed time is rarely needed, as every step waits until Dynamics 365 is idle, and every check waits for the expected state.

In Spanish:

```markdown
## Capturas y esperas
- Crear una nueva cuenta
- Hacer una captura de pantalla
- Hacer una captura como "cuenta-nueva"
- Esperar a que el formulario esté listo
- Esperar 2 segundos
```
