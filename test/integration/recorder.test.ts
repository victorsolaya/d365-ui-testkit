import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { NaturalRunner, parseFeature, ScenarioRecorder } from "../../src/natural";
import { describeChanges } from "../../src/natural/recorder";
import { startSession, TestSession } from "../helpers";

let session: TestSession;

beforeAll(async () => { session = await startSession({}, { timeout: 5000 }); session.xrmTest.page.setDefaultTimeout(5000); });
afterAll(async () => { await session?.close(); });

test("only deletes records which were created while recording", async () => {
    const form = (id: string, name: string) => ({ form: { id, entityName: "account", isDirty: !id, attributes: [{ name: "name", type: "string", value: name, controls: [], requiredLevel: "none" }], controls: [], tabs: [] } }) as unknown as Parameters<typeof describeChanges>[0];
    const touched = new Set(["name"]);

    expect(describeChanges(form("", "Mine"), form("1", "Mine"), { touched })).toEqual(["Save"]);
    // The form for a new record was left for one which existed before
    expect(describeChanges(form("", "Mine"), form("1", "Contoso"), { touched })).toEqual(["Open the account \"Contoso\""]);

    // Nobody entered anything before
    expect(describeChanges(form("", ""), form("1", "Contoso"), { touched })).toEqual(["Open the account \"Contoso\""]);

    const { xrmTest } = session;
    const recorder = new ScenarioRecorder(xrmTest, { interval: 100 });

    recorder.steps.push("Create a new account", "Click the button \"Save & Close\"", "Open the first record of the list", "Save");
    expect(recorder.toMarkdown()).not.toContain("Cleanup");
});

test("records what the user does as steps and what scripts do as checks, and the result can be replayed", async () => {
    const { xrmTest } = session;
    const recorder = new ScenarioRecorder(xrmTest, { interval: 100 });
    // Like a user: go to the field, then change it
    const enter = async (field: string, value: unknown) => {
        await xrmTest.page.locator(`[data-control-name='${field}']`).first().click();
        await xrmTest.Attribute.setValue(field, value as string);
        await xrmTest.page.waitForTimeout(300);
    };

    await xrmTest.Navigation.openEntityList("contact");
    await recorder.start();
    await xrmTest.Navigation.openCreateForm("account");
    await xrmTest.page.waitForTimeout(300);
    await enter("name", "Recorded Corp");
    await xrmTest.Tab.open("DETAILS_TAB");
    await xrmTest.page.waitForTimeout(300);
    await enter("creditonhold", true);
    await xrmTest.Entity.save();
    await xrmTest.page.waitForTimeout(300);
    await xrmTest.Navigation.openEntityList("account");

    const markdown = await recorder.stop();

    expect(recorder.steps[0]).toBe("Create a new account");
    expect(recorder.steps).toContain("Set \"Account Name\" to \"Recorded Corp\"");
    expect(recorder.steps.slice(-2)).toEqual(["Save", "Open the list of accounts"]);
    // The script of the form reacts to the credit hold
    expect(recorder.steps.some(s => s === "\"Credit Limit\" is locked")).toBe(true);

    // Each replay removes what it created
    expect(markdown).toMatch(/- Save\n- Open the list of accounts\n\n### Cleanup\n- Delete all test data\n$/);

    const runner = new NaturalRunner(xrmTest, { assertTimeout: 1500 });
    const result = await runner.runFeature(parseFeature(markdown, "recorded.d365.md", runner.isTableStep));

    expect(result.scenarios.map(s => s.error?.message ?? s.status)).toEqual(["passed"]);
});

test("records what is done in dialogs and quick create forms, and the result can be replayed", async () => {
    const { xrmTest } = session;
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 100 });
        const { page: own } = fresh.xrmTest;
        const seen = (step: string) => vi.waitFor(() => expect(recorder.steps.at(-1)).toBe(step), 5000);
        const enter = async (field: string, value: string) => {
            await own.locator(`[data-control-name='${field}']`).first().click();
            await fresh.xrmTest.Attribute.setValue(field, value);
        };

        await fresh.xrmTest.Navigation.openEntityList("contact");
        await recorder.start();
        await fresh.xrmTest.Navigation.openCreateForm("account");
        await seen("Create a new account");
        await enter("name", "Dialog Corp");
        await seen("Set \"Account Name\" to \"Dialog Corp\"");
        await fresh.xrmTest.Entity.save();
        await seen("Save");

        // A dialog with fields of its own
        await fresh.xrmTest.Button.click({ byLabel: "Request Approval" });
        await own.getByLabel("Reason").selectOption("New customer");
        await own.getByLabel("Comment").fill("Please");
        await own.getByRole("button", { name: "Send" }).click();
        await seen("\"Description\" is \"New customer / Please\"");
        expect(recorder.steps.at(-2)).toBe("Click \"Send\" in the dialog");

        // A quick create form in front of the account
        await own.locator("[data-id='quickCreateLauncher']").click();
        await fresh.xrmTest.Navigation.openQuickCreate("contact");
        await seen("Open the quick create for contact");
        await enter("lastname", "Quick");
        await seen("\"Full Name\" is \"Quick\"");
        await own.locator("#quickCreateSaveAndCloseBtn").click();
        await seen("Save");

        // Deleting asks first
        await fresh.xrmTest.Button.click({ byLabel: "Delete" });
        await own.locator("#confirmButton").click();
        await seen("Confirm the dialog");

        const markdown = await recorder.stop();

        expect(recorder.steps).toEqual(expect.arrayContaining(["In the dialog, set \"Reason\" to \"New customer\"", "In the dialog, set \"Comment\" to \"Please\"", "Click \"Send\" in the dialog", "Open the quick create for contact", "Confirm the dialog"]));
        expect(markdown).toMatch(/- Open the quick create for contact\n- Set "Last Name" to "Quick"\n- "Full Name" is "Quick"\n- Save\n/);

        const result = await new NaturalRunner(xrmTest, { assertTimeout: 1500 }).runFeature(parseFeature(markdown, "recorded.d365.md"));

        expect(result.scenarios.map(s => s.error?.message ?? s.status)).toEqual(["passed"]);
        expect(result.scenarios[0].left).toBeUndefined();
    }
    finally {
        await fresh.close();
    }
});

test("records what happens to changes, new records of subgrids, and quick create forms which were cancelled", async () => {
    const { xrmTest } = session;
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 100 });
        const { page: own } = fresh.xrmTest;
        const seen = (step: string) => vi.waitFor(() => expect(recorder.steps.at(-1)).toBe(step), 8000);
        const enter = async (field: string, value: string) => {
            await own.locator(`[data-control-name='${field}']`).first().click();
            await fresh.xrmTest.Attribute.setValue(field, value);
        };
        // Like the button "New", which waits for the answer
        const leaveFor = (entityName: string) => own.evaluate(name => { void (window as any).Xrm.Navigation.navigateTo({ pageType: "entityrecord", entityName: name }).catch(() => undefined); }, entityName);

        await fresh.xrmTest.Navigation.openEntityList("contact");
        await recorder.start();
        await fresh.xrmTest.Navigation.openCreateForm("account");
        await seen("Create a new account");
        await enter("name", "Leaving Corp");
        await seen("Set \"Account Name\" to \"Leaving Corp\"");
        await leaveFor("account");
        await own.locator("#confirmButton").click();
        await seen("Create a new account");
        await enter("name", "Discarded Corp");
        await seen("Set \"Account Name\" to \"Discarded Corp\"");
        await leaveFor("account");
        await own.locator("#cancelButton").click();
        await seen("Create a new account");
        await enter("name", "Parent Corp");
        await seen("Set \"Account Name\" to \"Parent Corp\"");
        await fresh.xrmTest.Entity.save();
        await seen("Save");

        // Cancelled, with changes
        await own.locator("[data-id='quickCreateLauncher']").click();
        await fresh.xrmTest.Navigation.openQuickCreate("contact");
        await seen("Open the quick create for contact");
        await enter("lastname", "Nobody");
        await own.locator("#quickCreateCancelBtn").click();
        await seen("Cancel the quick create");

        await fresh.xrmTest.SubGrid.createNewRecord("Contacts");
        await vi.waitFor(() => expect(recorder.steps.at(-1)).toMatch(/^Add a new record in the subgrid /), 5000);
        await enter("lastname", "Child");
        await seen("\"Full Name\" is \"Child\"");
        await leaveFor("account");
        await own.locator("#cancelButton").click();
        await seen("Create a new account");
        await enter("name", "Overflow Corp");
        // This one has its button in a menu outside of the subgrid
        await fresh.xrmTest.SubGrid.createNewRecord("Opportunities");
        await seen("Add a new record in the subgrid \"Opportunities\"");

        const markdown = await recorder.stop();

        expect(markdown).not.toContain("dialog");
        expect(recorder.steps.filter(s => s === "Save")).toHaveLength(2);
        expect(markdown).toContain("- Set \"Account Name\" to \"Leaving Corp\"\n- Save\n- Create a new account\n- Set \"Account Name\" to \"Discarded Corp\"\n- Create a new account\n");

        const result = await new NaturalRunner(xrmTest, { assertTimeout: 1500 }).runFeature(parseFeature(markdown, "recorded.d365.md"));

        expect(result.scenarios.map(s => s.error?.message ?? s.status)).toEqual(["passed"]);
        expect(result.scenarios[0].left).toBeUndefined();
    }
    finally {
        await fresh.close();
    }
});

test("never takes the form behind a quick create form for another one, however slow the page is", async () => {
    const { xrmTest } = session;
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Form, Navigation, Attribute } = fresh.xrmTest;
        const { describe } = Form;

        // It opens and closes while the form is read
        Form.describe = async () => {
            const form = await describe();

            await own.waitForTimeout(700);
            return form;
        };

        await Navigation.openRecordByName("account", "Contoso");

        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 100 });
        const recorded = (step: string) => vi.waitFor(() => expect(recorder.steps).toContain(step), 10_000);

        await recorder.start();

        for (const name of ["First", "Second"]) {
            await Navigation.openQuickCreate("contact");
            await vi.waitFor(() => expect(recorder.steps.filter(s => s.startsWith("Open the quick create"))).toHaveLength(name === "First" ? 1 : 2), 10_000);
            await own.locator("[data-control-name='lastname']").first().click();
            await Attribute.setValue("lastname", name);
            await recorded(`Set "Last Name" to "${name}"`);
            await own.locator("#quickCreateSaveAndCloseBtn").click();
            await own.waitForTimeout(3000);
        }

        const markdown = await recorder.stop();

        expect(recorder.steps.filter(s => !s.startsWith("\"Full Name\""))).toEqual(["First", "Second"].flatMap(name => ["Open the quick create for contact", `Set "Last Name" to "${name}"`, "Save"]));

        const { scenarios: [result] } = await new NaturalRunner(xrmTest, { assertTimeout: 1500 }).runFeature(parseFeature(markdown.replace("## Recording\n", "## Recording\n- Open the account \"Contoso\"\n"), "recorded.d365.md"));

        expect([result.error?.message, result.status, result.left]).toEqual([undefined, "passed", undefined]);
        await expect(xrmTest.Navigation.openRecordByName("account", "Contoso")).resolves.toBeDefined();
    }
    finally {
        await fresh.close();
    }
});
