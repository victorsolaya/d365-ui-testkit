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
    let delay = 700;

    try {
        const { page: own, Form, Navigation, Attribute } = fresh.xrmTest;
        const { describe } = Form;

        // It opens and closes while the form is read
        Form.describe = async () => {
            const form = await describe();

            await own.waitForTimeout(delay);
            return form;
        };

        await Navigation.openRecordByName("account", "Contoso");

        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 100 });
        const recorded = (step: string) => vi.waitFor(() => expect(recorder.steps).toContain(step), 10_000);

        await recorder.start();

        for (const [name, ms] of [["First", 700], ["Second", 450]] as const) {
            delay = ms;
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

test("a click belongs to the page it happened on, however fast it was", async () => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Button, Entity } = fresh.xrmTest;
        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 400 });
        const seen = (step: string) => vi.waitFor(() => expect(recorder.steps.at(-1)).toBe(step), 8000);
        const open = (name: string) => own.evaluate(async wanted => {
            const { Xrm } = window as any;
            const { entities: [record] } = await Xrm.WebApi.retrieveMultipleRecords("account", `?$filter=name eq '${wanted}'`);

            // Nobody waits for it, as it can be refused
            void Xrm.Navigation.openForm({ entityName: "account", entityId: record.accountid }).catch(() => undefined);
        }, name);

        await Navigation.openEntityList("contact");
        await recorder.start();
        await Navigation.openRecordByName("account", "Contoso");
        await seen("Open the account \"Contoso\"");

        // It is clicked before the recorder read the form
        await Navigation.openRecordByName("account", "Fabrikam");
        await Button.click({ byLabel: "Check Credit" });
        await vi.waitFor(() => expect(recorder.steps).toContain("Click the button \"Check Credit\""), 5000);
        expect(recorder.steps.slice(1, 3)).toEqual(["Open the account \"Fabrikam\"", "Click the button \"Check Credit\""]);

        // The changes are discarded by opening the same record again
        await vi.waitFor(async () => expect(await Entity.getEntityReference()).toMatchObject({ name: "Fabrikam" }), 5000);
        await own.waitForTimeout(1500);
        await open("Fabrikam");
        await own.locator("#cancelButton").click();
        await seen("Open the account \"Fabrikam\"");
        await own.waitForTimeout(1000);
        expect(await recorder.stop()).not.toContain("- Save");
    }
    finally {
        await fresh.close();
    }
});

test("a new record which was saved just before a click is not taken for another one of its name", async () => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Form, Navigation, Button, Entity, Attribute, WebApi } = fresh.xrmTest;
        const { describe } = Form;

        await WebApi.createRecord("contact", { firstname: "Old", lastname: "Twin" });
        await own.waitForTimeout(2500);

        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 100 });

        await Navigation.openEntityList("account");
        await recorder.start();
        await Navigation.openCreateForm("contact");
        await vi.waitFor(() => expect(recorder.steps).toContain("Create a new contact"), 5000);

        for (const [field, value] of [["firstname", "Old"], ["lastname", "Twin"]]) {
            await own.locator(`[data-control-name='${field}']`).first().click();
            await Attribute.setValue(field, value);
        }

        await vi.waitFor(() => expect(recorder.steps).toContain("Set \"Last Name\" to \"Twin\""), 5000);
        // The recorder does not get to read the saved form before the click
        Form.describe = async () => {
            await own.waitForTimeout(2000);
            return describe();
        };
        await Entity.save();
        await Button.click({ byLabel: "Delete" });
        await own.locator("#confirmButton").click();
        await vi.waitFor(() => expect(recorder.steps).toContain("Confirm the dialog"), 10_000);
        await recorder.stop();

        expect(recorder.steps.join("\n")).toContain("Save\nClick the button \"Delete\"\nConfirm the dialog");
        expect(recorder.steps.some(s => s.startsWith("Open the contact"))).toBe(false);
    }
    finally {
        await fresh.close();
    }
});

test("a recording which starts on a form for a new record creates it, and deletes it at the end", async () => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Attribute, Entity } = fresh.xrmTest;
        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 200 });

        await Navigation.openCreateForm("account");
        await recorder.start();
        await own.locator("[data-control-name='name']").first().click();
        await Attribute.setValue("name", "Started late");
        await vi.waitFor(() => expect(recorder.steps).toContain("Set \"Account Name\" to \"Started late\""), 5000);
        await Entity.save();
        await vi.waitFor(() => expect(recorder.steps).toContain("Save"), 5000);

        const markdown = await recorder.stop();

        expect(recorder.steps[0]).toBe("Create a new account");
        expect(markdown).toContain("- Delete all test data");
    }
    finally {
        await fresh.close();
    }
});

test("a new form belongs to the click on New, and Alt with a click checks a value", async () => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Attribute, Button, Entity } = fresh.xrmTest;
        const recorder = new ScenarioRecorder(fresh.xrmTest, { interval: 200 });
        const seen = (step: string) => vi.waitFor(() => expect(recorder.steps.at(-1)).toBe(step), 5000);
        const field = own.locator("[data-control-name='name']").first();

        await Navigation.openEntityList("contact");
        await recorder.start();
        await Navigation.openCreateForm("account");
        await seen("Create a new account");
        await field.click();
        await Attribute.setValue("name", "First one");
        await vi.waitFor(() => expect(recorder.steps).toContain("Set \"Account Name\" to \"First one\""), 5000);
        await Entity.save();
        await seen("Save");

        await field.locator("label").click({ modifiers: ["Alt"] });
        await seen("\"Account Name\" is \"First one\"");

        await Button.click({ byLabel: "Check Credit" });
        await vi.waitFor(() => expect(recorder.steps).toContain("Click the button \"Check Credit\""), 5000);
        await own.waitForTimeout(1000);
        await Entity.save();
        await seen("Save");
        // Much less than the time in which a new page is taken for an effect of the button
        await Button.click({ byLabel: "New" });
        await seen("Create a new account");
        await recorder.stop();

        expect(recorder.steps.filter(s => s === "Create a new account")).toHaveLength(2);
        expect(recorder.steps.filter(s => s.startsWith("Set "))).toHaveLength(1);
    }
    finally {
        await fresh.close();
    }
});

test.each([200, 900, 1600, 2300])("quick create forms in a row, and what is done right after them, are recorded at a pace of %i ms", async pace => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Attribute, WebApi } = fresh.xrmTest;
        const { id } = await WebApi.createRecord("account", { name: `Pace ${pace}` });
        const recorder = new ScenarioRecorder(fresh.xrmTest);

        await Navigation.openUpdateForm("account", id);
        await recorder.start();

        for (const name of ["Uno", "Dos", "Tres"]) {
            await Navigation.openQuickCreate("contact");
            await own.waitForTimeout(pace);
            await own.locator("section[data-id='quickCreateRoot'] [data-control-name='lastname']").click();
            await Attribute.setValue("lastname", name);
            // Nobody enters a name and saves in less
            await own.waitForTimeout(Math.max(pace, 1300));
            await own.locator("[data-id='quickCreateSaveAndCloseBtn']").click();
            await vi.waitFor(async () => expect((await WebApi.retrieveMultipleRecords("contact", `?$filter=lastname eq '${name}'`)).entities).toHaveLength(1), 3000);
            await own.waitForTimeout(pace);
        }

        await own.locator("section[data-id='quickCreateRoot']").waitFor({ state: "detached" });
        await own.locator("[data-control-name='telephone1']").first().click();
        await Attribute.setValue("telephone1", "44");
        await vi.waitFor(() => expect(recorder.steps.at(-1)).toBe("Set \"Main Phone\" to \"44\""), 5000);
        await recorder.stop();

        expect(recorder.steps.filter(s => !s.includes("Full Name")), `pace ${pace}`).toEqual([
            ...["Uno", "Dos", "Tres"].flatMap(name => ["Open the quick create for contact", `Set "Last Name" to "${name}"`, "Save"]),
            "Set \"Main Phone\" to \"44\""
        ]);
    }
    finally {
        await fresh.close();
    }
});

test.each([0, 300])("New right after Save, with reading slowed by %i ms, keeps every step", async slow => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Attribute, Button, Form } = fresh.xrmTest;
        const { describe } = Form;
        const recorder = new ScenarioRecorder(fresh.xrmTest);
        const enter = async (field: string, value: string) => {
            await own.locator(`[data-control-name='${field}']`).first().click();
            await Attribute.setValue(field, value);
        };
        const save = async () => {
            await own.locator("[data-id$='.Save']").first().click();
            await own.waitForFunction(() => !(window as any).Xrm.Page.data.getIsDirty() && !!(window as any).Xrm.Page.data.entity.getId());
        };

        Form.describe = async () => {
            await own.waitForTimeout(slow);
            return describe();
        };
        await Navigation.openRecordByName("account", "Contoso");
        await recorder.start();
        await enter("telephone1", "77");
        await save();
        await Button.click({ byLabel: "New" });
        await own.waitForFunction(() => !(window as any).Xrm.Page.data.entity.getId());
        await enter("name", "A1");
        await save();
        await Button.click({ byLabel: "New" });
        await own.waitForFunction(() => !(window as any).Xrm.Page.data.entity.getId());
        await enter("name", "B1");
        await save();
        await vi.waitFor(() => expect(recorder.steps.filter(s => s === "Save")).toHaveLength(3), 8000);
        await recorder.stop();

        expect(recorder.steps).toEqual([
            "Set \"Main Phone\" to \"77\"", "Save",
            "Create a new account", "Set \"Account Name\" to \"A1\"", "Save",
            "Create a new account", "Set \"Account Name\" to \"B1\"", "Save"
        ]);
    }
    finally {
        await fresh.close();
    }
});

test("a click into a form which a button opened does not create another record", async () => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Attribute } = fresh.xrmTest;
        const recorder = new ScenarioRecorder(fresh.xrmTest);

        await Navigation.openRecordByName("account", "Contoso");
        await recorder.start();
        await own.locator("[data-id*='SubGrid'][data-id*='AddNew']").first().click();

        const field = own.locator("[data-control-name='lastname']").first();

        await field.click();
        await Attribute.setValue("lastname", "Quick hand");
        // What is not entered yet counts as well when it is checked
        await field.evaluate(element => {
            const input = document.createElement("input");

            input.addEventListener("change", () => (window as any).Xrm.Page.getAttribute("lastname").setValue(input.value));
            element.append(input);
            input.focus();
            input.value = "Lee";
            input.addEventListener("blur", () => input.dispatchEvent(new Event("change")));
        });
        await field.locator("label").click({ modifiers: ["Alt"] });
        await vi.waitFor(() => expect(recorder.steps.at(-1)).toBe("\"Last Name\" is \"Lee\""), 5000);
        await recorder.stop();

        expect(recorder.steps[0]).toBe("Add a new record in the subgrid \"Contacts\"");
        expect(recorder.steps.some(s => s.startsWith("Create a new"))).toBe(false);
        expect(recorder.steps).toContain("Set \"Last Name\" to \"Lee\"");
    }
    finally {
        await fresh.close();
    }
});

test("a save counts even if the browser is closed right after it", async () => {
    for (const isQuick of [false, true]) {
        const fresh = await startSession({}, { timeout: 5000 });

        try {
            const { page: own, Navigation, Attribute } = fresh.xrmTest;
            const recorder = new ScenarioRecorder(fresh.xrmTest);
            const field = isQuick ? "lastname" : "name";

            await Navigation.openRecordByName("account", "Contoso");
            await recorder.start();
            await (isQuick ? Navigation.openQuickCreate("contact") : Navigation.openCreateForm("account"));
            await own.locator(`[data-control-name='${field}']`).last().click();
            await Attribute.setValue(field, "Last one");
            await own.waitForTimeout(1300);
            await own.locator(isQuick ? "[data-id='quickCreateSaveAndCloseBtn']" : "[data-id$='.Save']").first().click();
            await own.close();
            await recorder.stop();

            expect(recorder.steps.at(-1)).toBe("Save");
            expect(recorder.steps.filter(s => s === "Save")).toHaveLength(1);
        }
        finally {
            await fresh.close();
        }
    }
});

test("Alt with a click never checks the form behind a quick create form", async () => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, WebApi } = fresh.xrmTest;
        const recorder = new ScenarioRecorder(fresh.xrmTest);

        await WebApi.createRecord("account", { name: "Acme {{env.PATH}}" });
        await Navigation.openRecordByName("account", "Contoso");
        await recorder.start();
        await Navigation.openQuickCreate("account");
        await own.waitForTimeout(100);
        await own.locator("section[data-id='quickCreateRoot'] [data-control-name='name'] label").click({ modifiers: ["Alt"] });
        await vi.waitFor(() => expect(recorder.steps).toHaveLength(2), 5000);
        expect(recorder.steps).toEqual(["Open the quick create for account", "\"Account Name\" is empty"]);

        await own.locator("[data-id='quickCreateCancelBtn'], [data-id='quickFormCloseBtn']").first().click();
        await own.locator("section[data-id='quickCreateRoot']").waitFor({ state: "detached" });
        await Navigation.openRecordByName("account", "Acme {{env.PATH}}");
        await vi.waitFor(() => expect(recorder.steps.at(-1)).toBe("Open the account \"Acme \\{{env.PATH}}\""), 5000);
    }
    finally {
        await fresh.close();
    }
});

test.each([false, true])("Save & Close is one step, however long the form stays open (with a dialog: %s)", async asks => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Attribute } = fresh.xrmTest;
        const recorder = new ScenarioRecorder(fresh.xrmTest);

        await Navigation.openRecordByName("account", "Contoso");
        await recorder.start();
        await own.evaluate(asks => {
            const button = document.createElement("button");
            const { Xrm } = window as any;
            const ask = () => asks ? Xrm.Navigation.openConfirmDialog({ title: "Duplicates", text: "Save anyway?" }) : Promise.resolve();

            button.dataset.id = "account|NoRelationship|Form|Mscrm.Form.account.SaveAndClose";
            button.textContent = "Save & Close";
            button.style.cssText = "position:fixed;top:0;left:0;z-index:99999";
            button.onclick = () => setTimeout(() => void ask().then(() => Xrm.Page.data.save()).then(() =>
                setTimeout(() => Xrm.Navigation.navigateTo({ pageType: "entitylist", entityName: "account" }), 900)), 1200);
            document.body.append(button);
        }, asks);
        await own.locator("[data-control-name='telephone1']").first().click();
        await Attribute.setValue("telephone1", "99");
        await own.locator("[data-id$='.SaveAndClose']").click();

        if (asks) {
            await own.locator("#confirmButton").click();
        }

        await own.waitForTimeout(3500);
        await recorder.stop();

        expect(recorder.steps).toEqual(["Set \"Main Phone\" to \"99\"", "Click the button \"Save & Close\"", ...(asks ? ["Confirm the dialog"] : [])]);
    }
    finally {
        await fresh.close();
    }
});

test("changes after the last save are not saved by closing the browser, and Ctrl+S is a save", async () => {
    const fresh = await startSession({}, { timeout: 5000 });

    try {
        const { page: own, Navigation, Attribute } = fresh.xrmTest;
        const recorder = new ScenarioRecorder(fresh.xrmTest);
        const enter = async (value: string) => {
            await own.locator("[data-control-name='telephone1']").first().click();
            await Attribute.setValue("telephone1", value);
        };

        await Navigation.openRecordByName("account", "Contoso");
        await recorder.start();
        await enter("77");
        await own.keyboard.press("Control+s");
        await own.evaluate(() => (window as any).Xrm.Page.data.save());
        await vi.waitFor(() => expect(recorder.steps).toEqual(["Set \"Main Phone\" to \"77\"", "Save"]), 5000);
        await enter("88");
        await vi.waitFor(() => expect(recorder.steps).toHaveLength(3), 5000);
        await own.close();
        await recorder.stop();

        expect(recorder.steps).toEqual(["Set \"Main Phone\" to \"77\"", "Save", "Set \"Main Phone\" to \"88\""]);
    }
    finally {
        await fresh.close();
    }
});
