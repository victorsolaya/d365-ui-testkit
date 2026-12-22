# FAQs

## Do I have to write code?

No. Tests can be Markdown files in plain English or Spanish, run with `npx d365-test run`. See [15_NaturalLanguage.md](./15_NaturalLanguage.md). Code is for what the sentences can not say, and you can mix both.

## Which test runner do I need?

None for scenario files. For TypeScript tests use any runner, for example Vitest ([01_Startup.md](./01_Startup.md)), or Playwright Test, which has fixtures for this library ([18_PlaywrightTest.md](./18_PlaywrightTest.md)).

## Does an AI run my tests?

No. A deterministic engine runs them, and the same file always does the same. AI can help you write scenario files, see [19_AIAgents.md](./19_AIAgents.md).

## How do I find the names of fields, tabs and buttons?

```bash
npx d365-test describe account
```

It prints the labels, logical names, types and options of fields, plus tabs, sections, subgrids and buttons. Use the labels in sentences, and the logical names in the TypeScript API.

## My Dynamics 365 is not in English. Which labels do I use?

Any language which is installed in the environment works for tables, fields and options, no matter which one the test user has. Tabs, sections and custom buttons are matched as the user sees them, or by their schema name. Schema names (`name`, `SUMMARY_TAB`) work in every language. See "Labels and languages" in [15_NaturalLanguage.md](./15_NaturalLanguage.md).

## How do I create test data?

Through the Web API, which is much faster than the UI:

```ts
const { id } = await xrmTest.WebApi.createRecord("account", { name: `Contoso ${Date.now()}` });

// ... test ...

await xrmTest.WebApi.deleteRecord("account", id);
```

`retrieveRecord`, `retrieveMultipleRecords` and `updateRecord` are there as well. In plain language:

```markdown
## Test data
- Create an account via API as customer:
  - name: Contoso {{random}}
- Open the record {{customer}}
- Account Name is {{customer}}

### Cleanup
- Delete {{customer}} via API
```

## Can I download files, e.g. reports, Excel exports or Documents Core Pack documents?

Yes. Playwright accepts downloads by default. Wait for the download event and save the file under the name which the browser suggested:

```ts
const [download] = await Promise.all([
    xrmTest.page.waitForEvent("download"),
    xrmTest.Button.click({ byLabel: "Export to Excel" })
]);

await download.saveAs(`./downloads/${download.suggestedFilename()}`);
```

You can check that a file with a given ending arrived with `TestUtils.checkForFile`, see [12_TestUtils.md](./12_TestUtils.md):

```ts
await TestUtils.checkForFile(undefined, "./downloads", [".xlsx"]);
```

## Can I use an Xrm function which this library does not wrap?

Yes, with `page.evaluate`. The function runs in the browser, so it can not see the variables of your test. Pass what it needs as the one argument of `evaluate`:

```ts
const userName = await xrmTest.page.evaluate(() => {
    return (window as any).Xrm.Utility.getGlobalContext().userSettings.userName as string;
});

const [logicalName, id] = ["account", "83702a07-d3eb-4774-bdab-1d768a2f94d6"];

await xrmTest.page.evaluate(([l, i]) => {
    return (window as any).Xrm.WebApi.deleteRecord(l, i);
}, [logicalName, id]);
```

Arguments and results have to be serializable.

## Can I use the Edge or Chrome which is installed?

Yes. Set `D365_UI_TEST_BROWSER_CHANNEL=msedge` (or `chrome`), or `D365_UI_TEST_BROWSER_PATH` to the path of an executable. `launch` and the `d365-test` command use them. In Playwright Test use `use: { channel: "msedge" }`.

## How do I watch what the test does?

```bash
npx d365-test run --headed --slow-mo 300
```

In code: `launch("chromium", { headless: false, slowMo: 300 })`. With Playwright Test: `npx playwright test --headed`.

## Can I try this without a Dynamics 365 environment?

Yes. A simulated environment ships with the package:

```bash
npx d365-test demo
npx d365-test run scenarios --fake
```

## Do I have to sign in for every run?

No. Run `npx d365-test login` once, the session is saved and used by later runs. See [01_Startup.md](./01_Startup.md).

## Can I test Power Pages portals?

There is a small class for the sign in of a portal. Everything else on the page is Playwright:

```ts
import { PortalUiTest } from "d365-ui-testkit";

const portalTest = new PortalUiTest();

await portalTest.launch("chromium", { headless: true });
await portalTest.open("https://yourportal.powerappsportals.com");
await portalTest.login(process.env.PORTAL_USERNAME!, process.env.PORTAL_PASSWORD!);

await portalTest.page.getByRole("link", { name: "Profile" }).click();

await portalTest.close();
```

The selectors of the default sign in page are in `PortalSelectors`. If your portal has a custom sign in page, change them before you call `login`.
