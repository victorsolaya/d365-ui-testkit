import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createUserSwitch } from "../../src/cli/config";
import { defineControl, FeatureResult, NaturalRunner, parseFeature } from "../../src/natural";
import { startSession, TestSession } from "../helpers";

const failures = (result: FeatureResult) => result.scenarios
    .filter(s => s.status !== "passed")
    .map(s => `${s.name}: ${s.failedStep?.text}\n${s.error?.message}`);

const run = async (session: TestSession, markdown: string, options: ConstructorParameters<typeof NaturalRunner>[1] = {}) => {
    const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 1500, ...options });

    return runner.runFeature(parseFeature(markdown, "test.d365.md", runner.isTableStep));
};

describe("Views, lookups, notifications, processes and waiting", () => {
    let session: TestSession;

    beforeAll(async () => { session = await startSession(); });
    afterAll(async () => { await session?.close(); });

    test("lists: views, search, sorting, cells and several records", async () => {
        const result = await run(session, `
# Lists

## Views
- Create an account via API as inactive
  - name: Sleeping Corp
  - statecode: 1
- Open the view "Active Accounts" of accounts
- The list contains "Contoso"
- The list does not contain "Sleeping Corp"
- Switch to the view "Cuentas inactivas"
- The list contains "Sleeping Corp"
- The list shows exactly 1 record

## Search and sort
- Show all accounts
- Search for "abri" in the list
- The list shows 1 record
- The column Main Phone of row 1 is "555-0101"
- The column "Teléfono principal" of row 1 contains "0101"
- Open the view "Active Accounts" of accounts
- Sort the list by Account Name descending
- The column Account Name of row 1 is "Fabrikam"
- Sort the list by "Nombre de cuenta"
- The column name in row 1 is "Adventure Works"
- Filter the list by Account Name starting with "Con"
- The list shows exactly 1 record
- Filtrar la lista por "Teléfono principal" sin datos
- The list is empty
- Clear the filter of Main Phone
- The list contains "Contoso"
- Clear the filter of name
- The list contains "Fabrikam"

## Commands on several records
- Create a contact via API
  - firstname: Aaa
  - lastname: Bulk
- Create a contact via API
  - firstname: Aab
  - lastname: Bulk
- Open the list of contacts
- Search for "Bulk" in the list
- Select records 1 and 2
- Click the button "Delete"
- The dialog says "2 records"
- Confirm the dialog
- The list is empty
- Show all contacts
- Select all records
- Click the button "Delete"
- The dialog says "4 records"
- Cancel the dialog
`);

        expect(failures(result)).toEqual([]);
    });

    test("lookups, quick views, timeline and process flows", async () => {
        const result = await run(session, `
# Forms

## Lookup like a user
- Create a new account
- The lookup Primary Contact offers "Jane Doe"
- The lookup Primary Contact does not offer "Contoso"
- Search for "Ja" in Primary Contact and select "Jane Doe"
- Primary Contact is "Jane Doe"
- Search for "Jo" in the advanced lookup of Primary Contact and select "John Smith"
- Primary Contact is "John Smith"
- Search for "Ja" in Primary Contact and select "Jane Doe"
- Email of the quick view "Contact Card" is "jane.doe@example.com"
- "Full Name" in the quick view ContactQuickView is not "John Smith"

## Timeline
- Open the account "Contoso"
- Add a note "Called back"
- Add a task "Send the offer" to the timeline
- Add a phone call "First contact"
- The timeline contains "Called back"
- The timeline shows "First contact"
- The timeline does not contain "Something else"

## Process
- Create a new opportunity
- Set Topic to "Big deal"
- Save
- The active stage is "Qualify"
- Move to the next stage
- The active stage is "Develop"
- The active stage is not "Qualify"
- Go back to the previous stage
- The active stage is Qualify
- Move to the next stage
- Move to the next stage
- Move to the next stage
- Finish the process
`);

        expect(failures(result)).toEqual([]);
    });

    test("notifications of the form, of fields and of plug-ins", async () => {
        const result = await run(session, `
# Notifications

## Form and field
- Create a new account
- No notification is shown
- Set Relationship Type to Competitor
- The notification "is a competitor" is shown
- A warning is shown
- Set Account Name to "Notified"
- Set Main Phone to "invalid"
- Saving fails
- Main Phone shows the error "Invalid phone number"
- An error with the text "Invalid phone" is shown
- The error "Something else" is not shown
`);

        expect(failures(result)).toEqual([]);

        // Several notifications are collapsed
        await session.xrmTest.page.evaluate(() => { (window as any).Xrm.Page.ui.setFormNotification("Second one", "ERROR", "second"); });
        expect((await session.xrmTest.Form.getNotifications()).map(n => `${n.scope}: ${n.text}`)).toEqual(["form: This account is a competitor", "form: Second one", "field: Main Phone: Invalid phone number"]);
        // The open list would cover the command bar
        expect(await session.xrmTest.page.locator("[data-id='notificationWrapper']").getAttribute("aria-expanded")).toBe("false");
    });

    test("the banner of the app which asks to sign in is no notification of the form", async () => {
        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 300 });

        await session.xrmTest.Form.noSubmit();
        await runner.runStep("Open the account \"Contoso\"");
        await session.xrmTest.page.evaluate(() => { document.body.insertAdjacentHTML("beforeend", "<div id='notificationWrapperglobal-notification-list'><span data-id='warningNotification'>Some components of this app require you to sign in. If you don't sign in, parts of the app may not work.</span></div>"); });

        try {
            await runner.runSteps("No notification is shown\nThe notification \"require you to sign in\" is shown");
            await session.xrmTest.page.evaluate(() => { document.querySelector("#notificationWrapperglobal-notification-list span")!.textContent = "Maintenance tonight"; });
            await expect(runner.runStep("No notification is shown")).rejects.toThrow("Maintenance tonight");
        }
        finally {
            await session.xrmTest.page.evaluate(() => { document.querySelector("#notificationWrapperglobal-notification-list")?.remove(); });
        }
    });

    test("scrolls to subgrids, as their records are not loaded before", async () => {
        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 300 });

        for (const step of ["The subgrid Contacts has 2 records", "Open record 1 of the subgrid Contacts"]) {
            await runner.runStep("Open the account \"Contoso\"");
            await session.xrmTest.page.addStyleTag({ content: "[data-control-name='Contacts'] { margin-top: 3000px; }" });
            await runner.runStep(step);
        }

        expect(await session.xrmTest.Entity.getEntityName()).toBe("contact");
        await session.xrmTest.page.reload();
    });

    test("changes, checks and counts records via API", async () => {
        const result = await run(session, `
# Web API

## Changes and checks
- Create an account via API as company
  - name: Api {{random}}
  - telephone1: 0123
- Update {{company}} via API
  - telephone1: 0987
  - creditlimit: 1500.50
  - customertypecode: 3
- Check {{company}} via API
  - name: Api {{random}}
  - telephone1: 0987
  - creditlimit: 1500.5
  - customertypecode: Customer
  - websiteurl: empty
  - primarycontactid:
- {{company}} has no contacts via API
- Create a contact via API as person
  - lastname: Api
  - parentcustomerid: {{company}}
- Update {{company}} via API
  - primarycontactid: {{person}}
  - telephone1: null
- Comprobar {{company}} por API
  - primarycontactid: {{person}}
  - telephone1: vacío
- {{company}} has 1 contact via API
- {{company}} tiene al menos 1 contacto por API
- Wait until {{company}} has 1 contact via API

### Cleanup
- Delete all test data
`);

        expect(failures(result)).toEqual([]);

        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 200 });
        const fails = (steps: string) => runner.runSteps(steps).then(() => "passed", (e: Error) => e.message);

        await runner.runSteps("Open the account \"Contoso\"\nRemember the record as contoso");
        expect(await fails("Check {{contoso}} via API:\n  - telephone1: 1\n  - name: empty")).toContain("Expected column \"telephone1\" to be \"1\", but it is \"555-0100\"\nExpected column \"name\" to be empty, but it is \"Contoso\"");
        expect(await fails("Check {{contoso}} via API:\n  - telefone1: 1")).toMatch(/no column "telefone1".*Did you mean: "telephone1"/);
        expect(await fails("{{contoso}} has 7 contacts via API")).toMatch(/to have 7 record\(s\), but it has 2/);
        expect(await fails("Check \"Contoso\" via API:\n  - name: 1")).toContain("not a remembered record");
    });

    test("finds a text anywhere on the page", async () => {
        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 300 });

        await runner.runSteps("Open the list of accounts\nThe page contains \"Fabrikam\"\nLa página no contiene \"Nowhere\"\nOpen the account \"Contoso\"\nThe page shows Contoso");
        await expect(runner.runStep("La página contiene \"Nowhere\"")).rejects.toThrow("Nowhere");
    });

    test("wrong checks say what is there instead", async () => {
        const message = async (steps: string) => {
            const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 200 });

            return runner.runSteps(steps).then(() => "passed", (e: Error) => e.message);
        };

        await session.xrmTest.Form.noSubmit();
        expect(await message("Open the view \"Activ Accounts\" of accounts")).toContain("Did you mean: 'Active Accounts'");
        expect(await message("Show all accounts\nSort the list by Phone")).toContain("\"Main Phone\" (telephone1)");
        expect(await message("The column Main Phone of row 99 is \"1\"")).toContain("have a row 99");
        expect(await message("Open the account \"Contoso\"\nMove to the next stage")).toContain("no active business process flow");
        expect(await message("The timeline contains \"Nope\"")).toContain("Its entries:");
        expect(await message("Email of the quick view Nope is \"x\"")).toContain("'Contact Card' (ContactQuickView)");
        expect(await message("Create a new account\nSearch for \"Ja\" in Primary Contact and select \"John Smith\"")).toContain("It offers: 'Jane Doe'");
        expect(await message("As Salesperson")).toContain("not supported here");
    });

    test("waits for asynchronous changes of the record", async () => {
        const { xrmTest } = session;
        const runner = new NaturalRunner(xrmTest, { assertTimeout: 200 });

        await xrmTest.Form.noSubmit();
        await runner.runSteps("Open the account \"Fabrikam\"");
        await xrmTest.page.evaluate(() => { setTimeout(() => void (window as any).Xrm.WebApi.updateRecord("account", "a0000000-0000-4000-8000-000000000002", { telephone1: "approved" }), 1500); });
        await runner.runSteps("Wait until Main Phone is \"approved\" (up to 1 minute)");

        const start = Date.now();

        await expect(runner.runSteps("Esperar a que Main Phone sea \"never\" (hasta 1 segundo)")).rejects.toThrow(/but it is "approved".*waited 1 seconds/s);
        expect(Date.now() - start).toBeLessThan(5000);
        // Waiting does not help if the field does not exist
        await expect(runner.runSteps("Wait until Nonsense is \"x\"")).rejects.toThrow(/Nonsense/);
        await expect(runner.runSteps("Wait until pigs fly")).rejects.toThrow(/don't understand/);
    });

    test("controls with their own markup", async () => {
        const typed: Array<string> = [];

        defineControl("websiteurl", {
            set: async (control, value, xrm) => {
                typed.push(`${await control.locator("label").innerText()}=${value}`);
                await xrm.Attribute.setValue("websiteurl", value.toUpperCase());
            },
            get: async control => (await control.locator(".value").innerText()).toLowerCase()
        });

        await session.xrmTest.Form.noSubmit();

        const result = await run(session, `
# Custom
## Rating
- Create a new account
- Set Website to "contoso.com"
- Website is "contoso.com"
`);

        expect(failures(result)).toEqual([]);
        expect(typed).toEqual(["Website=contoso.com"]);
    });

    test("waits for a button while the command bar is drawn again", async () => {
        const { page } = session.xrmTest;

        await run(session, "# Form\n\n## Open\n- Open the account \"Contoso\"\n");
        await page.evaluate(() => {
            const button = document.querySelector<HTMLElement>("button[data-id$='CheckCredit']")!;

            button.hidden = true;
            button.style.display = "none";
            setTimeout(() => { button.hidden = false; button.style.display = ""; }, 1500);
        });

        const result = await run(session, "# Form\n\n## Click\n- Click the button \"Check Credit\"\n- Description is \"Credit checked\"\n", { assertTimeout: 5000 });

        expect(failures(result)).toEqual([]);

        const missing = await run(session, "# Form\n\n## Click\n- Click the button \"Chek Credit\"\n");

        expect(missing.scenarios[0].error?.message).toContain("Button \"Chek Credit\" was not found. Did you mean: \"Check Credit\"");
    });

    test("continues as another user and comes back", async () => {
        const { xrmTest } = session;
        const directory = await mkdtemp(path.join(tmpdir(), "d365-users-"));

        try {
            const file = path.join(directory, "sales-manager.json");

            await xrmTest.saveSession(file);

            const first = xrmTest.page;
            const switchUser = createUserSwitch(xrmTest, { session: path.join(directory, "d365.json") });
            const result = await run(session, `
# Approval

## Two users
- Open the account "Contoso"
- As "Sales Manager"
- Show all accounts
- The list contains "Contoso"

## Starts as the first user again
- Open the account "Contoso"
`, { switchUser });

            expect(failures(result)).toEqual([]);
            expect(xrmTest.page).toBe(first);
            await expect(switchUser("Unknown")).rejects.toThrow(/login --as "Unknown"/);
        }
        finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
});
