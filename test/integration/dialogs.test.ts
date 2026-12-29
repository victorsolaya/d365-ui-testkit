import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { NaturalRunner, parseFeature } from "../../src/natural";
import type { FakeUciOptions } from "../../src/testing/FakeUci";
import type { TestSettings } from "../../src";
import { startSession, TestSession } from "../helpers";

describe("Dialogs, the screen and messages of Microsoft", () => {
    let session: TestSession | undefined;

    const run = async (steps: string, options: FakeUciOptions = {}, settings: TestSettings = {}) => {
        session = await startSession(options, { timeout: 4000, ...settings });

        const { scenarios: [scenario] } = await new NaturalRunner(session.xrmTest, { assertTimeout: 1000 }).runFeature(parseFeature(`# F\n\n## S\n${steps}`));

        return scenario;
    };

    beforeEach(() => { session = undefined; });
    afterEach(async () => { await session?.close(); });

    test("does not mind that a record is already gone, whatever the language of Dynamics 365", async () => {
        const { error } = await run(`
- Create an account via API as customer

  | Column | Value |
  | --- | --- |
  | name | Gone |

- Delete {{customer}} via API
- Delete {{customer}} via API
`, { language: "es" });

        expect(error).toBeUndefined();
    });

    test("uses the fields and buttons of any dialog, also those inside of a frame", async () => {
        const { error } = await run(`
- Create a new account
- Set Account Name to "Dialog {{random}}"
- Save
- Click the button "Request Approval"
- "Request Approval" is shown in the dialog
- In the dialog, set "Reason" to "New customer"
- In the dialog, "Reason" is "New customer"
- Enter "Please" in "Comment" in the dialog
- In the dialog, upload "${path.join("test", "fixtures", "use-cases.xlsx").replace(/\\/g, "/")}" with "Attachment"
- On the screen, click "Accept terms"
- On the screen, "OK" is shown
- In the dialog, "Approved" is not shown
- Click "Send" in the dialog
- No dialog is open
- Description is "New customer / Please / use-cases.xlsx"
`);

        expect(error).toBeUndefined();
    });

    test("says what is wrong with a dialog", async () => {
        const start = "- Open the first record of the list\n";

        expect((await run("- Open the list of accounts\n- In the dialog, \"Error\" is not shown")).error?.message).toContain("Expected a dialog to be open");
        await session!.close();
        expect((await run("- Open the list of accounts\n- Click \"Send\" in the dialog")).error?.message).toContain("No dialog is open");
        await session!.close();
        expect((await run(`- Open the list of accounts\n${start}- Click the button "Request Approval"\n- Click "Sent" in the dialog`)).error?.message).toMatch(/"Sent" was not found on the dialog. Did you mean: "Send"/);
    });

    test("keeps errors open, even if messages of Microsoft are closed", async () => {
        session = await startSession({}, { timeout: 4000 });

        const { page, Dialog } = session.xrmTest;
        const show = (html: string) => page.evaluate(html => { document.body.insertAdjacentHTML("beforeend", html); }, html);

        await show("<div id='dialogView_1' role='dialog'><div data-id='errorDialogdialog'>Insufficient permissions<button aria-label='Close'>&nbsp;</button></div></div>");
        await show("<div id='dialogView_2' role='dialog'>Discard changes?<button aria-label='Close'></button><button>Discard</button></div>");
        expect(await Dialog.closeHint()).toBe(false);
        await show("<div id='dialogView_3' role='dialog'>New look<button aria-label='Close' onclick='this.parentElement.remove()'></button></div>");
        expect(await Dialog.closeHint()).toBe(true);
        expect(await page.locator("#dialogView_3").count()).toBe(0);
    });

    test("closes hints which have a button with a text besides the icon", async () => {
        session = await startSession({}, { timeout: 4000 });

        const { page, Dialog } = session.xrmTest;

        for (const hint of ["ms-TeachingBubble-content", "fui-TeachingPopoverSurface"]) {
            await page.evaluate(hint => { document.body.insertAdjacentHTML("beforeend", `<div class='${hint}' role='dialog'>New<button>Got it</button><button aria-label='Close' onclick='this.parentElement.remove()'></button></div>`); }, hint);
            expect(await Dialog.closeHint()).toBe(true);
            expect(await page.locator(`.${hint}`).count()).toBe(0);
        }

        expect(await Dialog.closeHint()).toBe(false);
    });

    test("tells that Dynamics 365 asks to sign in if a button is missing, but does not click it", async () => {
        session = await startSession({}, { timeout: 4000 });

        const { page } = session.xrmTest;
        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 300 });
        const click = () => runner.runStep("Click the button \"Nonsense\"").then(() => "", (e: Error) => e.message);
        const banner = (label: string) => page.evaluate(label => {
            document.querySelector("#banner")?.remove();
            document.body.insertAdjacentHTML("beforeend", `<div id='banner'><button type='button' id='formnotification_1button0' aria-label='${label}' onclick='window.signInClicked = true'><span>${label}</span></button></div>`);
        }, label);

        await runner.runStep("Open the account \"Contoso\"");
        // Another notification with a button
        await banner("Details");
        expect(await click()).not.toContain("sign in");

        for (const label of ["Sign In", "Iniciar sesión"]) {
            await banner(label);
            expect(await click()).toMatch(/"Nonsense" was not found.*some components of this app require you to sign in/);
        }

        await expect(runner.runStep("The button \"Nonsense\" is visible")).rejects.toThrow(/not available\. Dynamics 365 shows that some components/);
        expect(await page.evaluate(() => (window as any).signInClicked)).toBeUndefined();
    });

    test("does not say that a text is not shown if it can't look", async () => {
        session = await startSession({}, { timeout: 2000 });

        const { xrmTest } = session;
        const runner = new NaturalRunner(xrmTest, { assertTimeout: 300 });

        // In a frame inside of a frame
        await xrmTest.page.evaluate(() => { document.body.insertAdjacentHTML("beforeend", "<div id='dialogView_1' role='dialog'><iframe srcdoc=\"<iframe srcdoc='Refused'></iframe>\"></iframe></div>"); });
        await expect(runner.runStep("In the dialog, \"Refused\" is not shown")).rejects.toThrow("Refused");
        await xrmTest.page.close();
        await expect(runner.runStep("On the screen, \"Refused\" is not shown")).rejects.toThrow();
    });

    test("deletes a record which was saved, but could not be remembered any more", async () => {
        session = await startSession({}, { timeout: 4000 });

        const { xrmTest } = session;
        const names = async () => (await xrmTest.WebApi.retrieveMultipleRecords("account", "?$select=name")).entities.map((r: { name: string }) => r.name).filter((n: string) => n === "Half done");
        let saved: Array<string> = [];
        const runner = new NaturalRunner(xrmTest, {
            // Like a run which is stopped right after saving
            beforeStep: async (phase, { text }) => {
                if (phase === "scenario" && text.startsWith("Remember")) {
                    saved = await names();
                    throw new Error("Stopped by the user");
                }
            }
        });
        const { scenarios: [scenario] } = await runner.runFeature(parseFeature("# F\n\n## S\n- Create a new account\n- Set Account Name to \"Half done\"\n- Save\n- Remember the record as account\n\n### Cleanup\n- Delete {{account}} via API"));

        expect([scenario.status, saved, await names()]).toEqual(["failed", ["Half done"], []]);
        // It is not the fault of the cleanup that nothing was remembered
        expect(scenario.steps.at(-1)?.status).toBe("skipped");
    });

    test("never takes the record behind a quick create form for the new one", async () => {
        const quick = "- Open the account \"Contoso\"\n- Open the quick create for contact\n- Set Last Name to \"Quick\"\n- Save";
        const names = async (table: string, column: string) => (await session!.xrmTest.WebApi.retrieveMultipleRecords(table, `?$select=${column}`)).entities.map((r: Record<string, string>) => r[column]);

        // Deleted by the cleanup, after a failure, and by its name
        for (const steps of [`${quick}\n\n### Cleanup\n- Delete all test data`, `${quick}\n- "Account Name" is "Other"\n\n### Cleanup\n- Go back`, `${quick}\n- Remember the record as contact\n\n### Cleanup\n- Delete {{contact}} via API`]) {
            const { left } = await run(steps);

            expect(left).toBeUndefined();
            expect(await names("account", "name")).toContain("Contoso");
            expect((await names("contact", "fullname")).filter(n => /Quick/.test(n ?? ""))).toEqual([]);
            await session!.close();
        }

        const other = await run(`${quick}\n- Open the tab "Details"\n- Remember the record as contact\n\n### Cleanup\n- Delete {{contact}} via API`);

        expect([other.error, other.left]).toEqual([undefined, undefined]);
        expect(await names("account", "name")).toContain("Contoso");
        await session!.close();

        // The record behind is still the one which is open, for changes of its own
        const { left, error } = await run(`${quick}\n- Set Main Phone to "1"\n- Save\n- Remember the record as account\n- Open the record {{account}}\n- "Account Name" is "Contoso"`);

        expect(error).toBeUndefined();
        expect(left).toEqual([expect.objectContaining({ entityType: "contact" })]);
    });

    test("waits for a quick create form which a button opens late, and can cancel it", async () => {
        session = await startSession({}, { timeout: 4000 });

        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 3000 });

        await runner.runStep("Open the account \"Contoso\"");
        await expect(new NaturalRunner(session.xrmTest, { assertTimeout: 300 }).runStep("The quick create for account is open")).rejects.toThrow("but there is none");
        await expect(runner.runStep("Cancel the quick create")).rejects.toThrow("no quick create form");
        await session.xrmTest.page.evaluate(() => { setTimeout(() => void (window as any).Xrm.Navigation.openForm({ entityName: "account", useQuickCreateForm: true }), 1500); });
        await runner.runSteps("The quick create for account is open\nSet Account Name to \"Late\"\nCancel the quick create\n\"Account Name\" is \"Contoso\"");
    });

    test("remembers nothing rather than another record if D365 does not tell what a quick create form created", async () => {
        session = await startSession({}, { timeout: 4000 });

        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 1000 });

        await runner.runSteps("Open the account \"Contoso\"\nOpen the quick create for contact\nSet Last Name to \"Silent\"");
        await session.xrmTest.page.evaluate(() => {
            const { data } = (window as any).Xrm.Page;
            const { save } = data;

            Object.defineProperty((window as any).Xrm.Page, "data", { value: { ...data, save: () => save().then(() => ({})) } });
        });
        await runner.runStep("Save");
        await expect(runner.runStep("Remember the record as contact")).rejects.toThrow("did not tell which record");
        // Opened on purpose, it is the one which is meant
        await runner.runSteps("Open the list of accounts\nOpen the account \"Contoso\"\nRemember the record as account");
        expect(runner.variables.get("account")).toMatchObject({ entityType: "account", name: "Contoso" });
    });

    test("never deletes a record which a script opened while saving failed", async () => {
        for (const cleanup of ["Delete all test data", "Go back"]) {
            session = await startSession({}, { timeout: 4000 });

            const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 1000 });
            const { page, Entity } = session.xrmTest;

            // A check for duplicates which refuses the new record and shows the one which is there already
            Entity.saveAndConfirm = async () => {
                await page.evaluate(async () => {
                    const { Xrm } = window as any;
                    const { entities: [contoso] } = await Xrm.WebApi.retrieveMultipleRecords("account", "?$filter=name eq 'Contoso'");

                    Xrm.Page.getAttribute().forEach((a: any) => a.setSubmitMode("never"));
                    await Xrm.Navigation.openForm({ entityName: "account", entityId: contoso.accountid });
                });
                throw new Error("It exists already");
            };

            const { scenarios: [result] } = await runner.runFeature(parseFeature(`# F\n\n## S\n- Create a new account\n- Set Account Name to "Contoso"\n- Save\n\n### Cleanup\n- ${cleanup}`));

            expect([result.status, result.error?.message]).toEqual(["failed", "It exists already"]);
            expect((await session.xrmTest.WebApi.retrieveMultipleRecords("account", "?$filter=name eq 'Contoso'")).entities).toHaveLength(1);
            await session.close();
            session = undefined;
        }
    });

    test("tells which records stay, and deletes all which it created if asked to", async () => {
        const create = "- Create a new account\n- Set Account Name to \"Stays\"\n- Save";
        const { left } = await run(create);

        expect(left).toEqual([{ id: expect.any(String), entityType: "account", name: "Stays" }]);
        await session!.close();

        const { left: none, status } = await run(`${create}\n\n### Cleanup\n- Delete all test data`);

        expect([status, none]).toEqual(["passed", undefined]);
    });

    test("closes messages of Microsoft, with a sentence or always", async () => {
        const open = "- Create a new account\n";

        expect((await run(`${open}- Close the messages of Microsoft\n- No dialog is open\n- Close the messages of Microsoft`, { hints: true })).error).toBeUndefined();
        await session!.close();
        expect((await run(`${open}- No dialog is open`, { hints: true })).error?.message).toContain("Meet the new Copilot");
        await session!.close();
        expect((await run(`${open}- No dialog is open`, { hints: true }, { closeHints: true })).error).toBeUndefined();
    });

    test("leaves a start page which asks whether to leave it", async () => {
        expect((await run("- Create a new account\n- \"Account Name\" is empty", { leavePrompt: true })).error).toBeUndefined();
        await session!.close();
        expect((await run("- Open the list of accounts\n- The list shows at least 1 record", { leavePrompt: true })).error).toBeUndefined();
    });

    test("moves to a stage by its name and switches the process", async () => {
        const { error } = await run(`
- Create a new opportunity
- Set Topic to "Stage {{random}}"
- Save
- Move to the stage "Propose"
- The active stage is "Propose"
- Go back to the stage "Develop"
- The active stage is "Develop"
- Switch to the process "Fast Track"
- The active stage is "Qualify"
- Press the key Escape
`);

        expect(error).toBeUndefined();
        expect((await new NaturalRunner(session!.xrmTest).runFeature(parseFeature("# F\n\n## S\n- Move to the stage \"Win\""))).scenarios[0].error?.message).toContain("Stages: \"Qualify\", \"Develop\"");
    });
});
