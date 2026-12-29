import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { TestUtils } from "../../src";
import { startSession, TestSession } from "../helpers";

let session: TestSession;

beforeAll(async () => { session = await startSession(); });
afterAll(async () => { await session?.close(); });

describe("Attributes", () => {
    beforeEach(async () => {
        await session.xrmTest.Form.noSubmit().catch(() => undefined);
        await session.xrmTest.Navigation.openCreateForm("account");
    });

    test("sets and gets values of all field types", async () => {
        const { Attribute } = session.xrmTest;
        const date = new Date("2026-03-15T10:30:00.000Z");
        const contact = [{ id: "c0000000-0000-4000-8000-000000000001", name: "Jane Doe", entityType: "contact" }];

        await Attribute.setValues({
            name: "Test name",
            numberofemployees: 42,
            creditlimit: 50000.5,
            address1_shippingmethodcode: 2,
            industrytags: [100, 300],
            lastonholdtime: date,
            primarycontactid: contact,
            description: "Line 1\nLine 2"
        }, 0);

        expect(await Attribute.getValue("name")).toBe("Test name");
        expect(await Attribute.getValue("numberofemployees")).toBe(42);
        expect(await Attribute.getValue("creditlimit")).toBe(50000.5);
        expect(await Attribute.getValue("address1_shippingmethodcode")).toBe(2);
        expect(await Attribute.getValue("industrytags")).toEqual([100, 300]);
        expect(await Attribute.getValue("lastonholdtime")).toEqual(date);
        expect(await Attribute.getValue("primarycontactid")).toEqual(contact);
        expect(await Attribute.getValue("description")).toBe("Line 1\nLine 2");

        await Attribute.setValue("name", null, 0);
        expect(await Attribute.getValue("name")).toBeNull();
    });

    test("reports required levels and options", async () => {
        const { Attribute, Control } = session.xrmTest;

        expect(await Attribute.getRequiredLevel("name")).toBe("required");
        expect(await Attribute.getRequiredLevel("telephone1")).toBe("none");
        expect(await Attribute.getOptions("customertypecode")).toContainEqual({ text: "Preferred Customer", value: 10 });
        expect(await Control.getOptions("address1_shippingmethodcode")).toEqual([{ text: "Airborne", value: 1 }, { text: "DHL", value: 2 }, { text: "FedEx", value: 3 }]);
    });

    test("fires onChange, so form logic reacts", async () => {
        const { Attribute, Control, Section } = session.xrmTest;

        expect((await Control.get("creditlimit")).isDisabled).toBe(false);
        await Attribute.setValue("creditonhold", true, 0);
        expect((await Control.get("creditlimit")).isDisabled).toBe(true);

        expect((await Section.get("DETAILS_TAB", "PARTNER_SECTION")).isVisible).toBe(false);
        await Attribute.setValue("customertypecode", 8, 0);
        expect((await Section.get("DETAILS_TAB", "PARTNER_SECTION")).isVisible).toBe(true);

        await Attribute.setValue("customertypecode", 10, 0);
        expect(await Attribute.getRequiredLevel("creditlimit")).toBe("required");
    });

    test("refuses to write into locked fields unless forced", async () => {
        const { Attribute } = session.xrmTest;

        await Attribute.setValue("creditonhold", true, 0);

        await expect(Attribute.setValue("creditlimit", 1, 0)).rejects.toThrow(/no unlocked and visible control/);
        await Attribute.setValue("creditlimit", 1, { settleTime: 0, forceValue: true });
        expect(await Attribute.getValue("creditlimit")).toBe(1);
    });

    test("wraps errors with context instead of swallowing them", async () => {
        const { Attribute, Control, Tab, Section } = session.xrmTest;

        await expect(Attribute.getValue("doesnotexist")).rejects.toThrow("Error when getting value of attribute 'doesnotexist': ");
        await expect(Attribute.getRequiredLevel("doesnotexist")).rejects.toThrow(/Error when getting required level of attribute 'doesnotexist'.*was not found/);
        await expect(Attribute.setValue("doesnotexist", 1)).rejects.toThrow(/Error when setting value of attribute 'doesnotexist'/);
        await expect(Attribute.setValue("numberofemployees", "not a number", 0)).rejects.toThrow(/has to be a number/);
        await expect(Control.get("doesnotexist")).rejects.toThrow(/Error when getting state of control 'doesnotexist'/);
        await expect(Tab.get("doesnotexist")).rejects.toThrow(/Error when getting tab 'doesnotexist'/);
        await expect(Section.get("SUMMARY_TAB", "doesnotexist")).rejects.toThrow(/Error when getting section 'doesnotexist'/);
    });

    test("sets lookups by record name", async () => {
        const { Attribute } = session.xrmTest;

        const reference = await Attribute.setLookupByName("primarycontactid", "Jane Doe", undefined, 0);

        expect(reference).toEqual({ entityType: "contact", id: "c0000000-0000-4000-8000-000000000001", name: "Jane Doe" });
        expect(await Attribute.getValue("primarycontactid")).toEqual([reference]);

        await expect(Attribute.setLookupByName("primarycontactid", "Nobody", undefined, 0)).rejects.toThrow(/No contact record named 'Nobody'/);
        await expect(Attribute.setLookupByName("primarycontactid", "Alex Twin", undefined, 0)).rejects.toThrow(/Found 2 records named 'Alex Twin'/);
    });
});

describe("Controls, tabs and sections", () => {
    beforeAll(async () => {
        await session.xrmTest.Form.noSubmit().catch(() => undefined);
        await session.xrmTest.Navigation.openCreateForm("account");
    });

    test("gets control states including the visibility of their parents", async () => {
        const { Control } = session.xrmTest;

        expect(await Control.get("name")).toEqual({ isVisible: true, isDisabled: false, label: "Account Name" });
        // The control itself is visible, but its tab is hidden
        expect((await Control.get("statecode")).isVisible).toBe(false);
    });

    test("opens tabs and gets tab states", async () => {
        const { Tab } = session.xrmTest;

        expect(await Tab.get("SUMMARY_TAB")).toEqual({ isVisible: true, isExpanded: true, label: "Summary" });
        expect((await Tab.get("ADMIN_TAB")).isVisible).toBe(false);

        await Tab.open("DETAILS_TAB");

        expect((await Tab.get("DETAILS_TAB")).isExpanded).toBe(true);
        expect((await Tab.get("SUMMARY_TAB")).isExpanded).toBe(false);
    });

    test("gets section states", async () => {
        const { Section } = session.xrmTest;

        expect(await Section.get("DETAILS_TAB", "BILLING")).toEqual({ isVisible: true });
        expect(await Section.get("ADMIN_TAB", "ADMIN_SECTION")).toEqual({ isVisible: false });
    });

    test("describes the whole form", async () => {
        const description = await session.xrmTest.Form.describe();

        expect(description).toMatchObject({ entityName: "account", id: "", formType: 1, formLabel: "Account" });
        expect(description.attributes.find(a => a.name === "name")).toMatchObject({ type: "string", requiredLevel: "required", controls: ["name"] });
        expect(description.attributes.find(a => a.name === "primarycontactid")?.lookupTypes).toEqual(["contact"]);
        expect(description.attributes.find(a => a.name === "customertypecode")?.options).toContainEqual({ text: "Customer", value: 3 });
        expect(description.controls.find(c => c.name === "creditlimit")).toMatchObject({ label: "Credit Limit", attribute: "creditlimit", tab: "DETAILS_TAB", tabLabel: "Details", section: "BILLING", visible: true, disabled: false });
        expect(description.controls.find(c => c.name === "Contacts")).toMatchObject({ type: "subgrid", entityName: "contact" });
        expect(description.tabs.map(t => t.name)).toEqual(["SUMMARY_TAB", "DETAILS_TAB", "ADMIN_TAB"]);
    });

    test("lists and switches forms", async () => {
        const { Form } = session.xrmTest;

        expect((await Form.getAvailableFormSelectorItems()).map(f => f.label)).toEqual(["Account", "Account for Interactive experience"]);
        expect((await Form.getCurrentFormSelectorItem()).label).toBe("Account");

        await Form.switch({ byName: "Account for Interactive experience" });
        expect((await Form.getCurrentFormSelectorItem()).label).toBe("Account for Interactive experience");

        await Form.switch({ byId: "8448B78F-8F42-454E-8E2A-F8196B0419AF" });
        expect((await Form.getCurrentFormSelectorItem()).label).toBe("Account");

        await expect(Form.switch({ byName: "Nope" })).rejects.toThrow(/Form was not found. Available forms: Account/);
        await expect(Form.switch({})).rejects.toThrow("Choose to search by id or name");
    });
});

describe("Records", () => {
    beforeEach(async () => {
        await session.xrmTest.Form.noSubmit().catch(() => undefined);
    });

    test("saves, updates, deactivates, activates and deletes a record", async () => {
        const { Navigation, Attribute, Entity, Control, WebApi, Form } = session.xrmTest;

        await Navigation.openCreateForm("account");
        await Attribute.setValue("name", "Lifecycle Inc", 0);
        expect(await Form.isDirty()).toBe(true);

        const id = await Entity.save();

        expect(id).toMatch(/^\{[0-9A-F-]{36}\}$/);
        expect(await Entity.getId()).toBe(id);
        expect(await Entity.getEntityName()).toBe("account");
        expect(await Entity.getEntityReference()).toEqual({ entityType: "account", id, name: "Lifecycle Inc" });
        expect(await Form.isDirty()).toBe(false);
        expect((await WebApi.retrieveRecord("account", id)).name).toBe("Lifecycle Inc");

        await Attribute.setValue("telephone1", "555-1234", 0);
        await Entity.refresh(true);
        expect((await WebApi.retrieveRecord("account", id)).telephone1).toBe("555-1234");

        await Entity.deactivate();
        expect((await WebApi.retrieveRecord("account", id)).statecode).toBe(1);
        expect((await Control.get("name")).isDisabled).toBe(true);

        await Entity.activate();
        expect((await WebApi.retrieveRecord("account", id)).statecode).toBe(0);

        // Delete hides in the overflow menu of the fake command bar
        await Entity.delete();
        await expect(WebApi.retrieveRecord("account", id)).rejects.toThrow(/does not exist/);
    });

    test("reports missing required fields when saving", async () => {
        const { Navigation, Entity } = session.xrmTest;

        await Navigation.openCreateForm("account");

        await expect(Entity.save()).rejects.toThrow(/Error while saving: .*Account Name/);
    });

    test("handles duplicate detection", async () => {
        const { Navigation, Attribute, Entity, Dialog } = session.xrmTest;

        await Navigation.openCreateForm("account");
        await Attribute.setValue("name", "Duplicate Corp", 0);

        await expect(Entity.save()).rejects.toThrow(/Duplicate records found/);
        // The dialog was closed and nothing was saved
        expect((await Dialog.get()).isOpen).toBe(false);
        expect(await Entity.getId()).toBe("");

        const id = await Entity.save(true);
        expect(id).not.toBe("");

        await Entity.delete();
    });

    test("survives the unsaved changes dialog on navigation", async () => {
        const { Navigation, Attribute, Entity, WebApi } = session.xrmTest;

        await Navigation.openCreateForm("account");
        await Attribute.setValue("name", "Popup Test", 0);
        const id = await Entity.save();

        // Default: changes are discarded
        await Attribute.setValue("name", "Discarded", 0);
        await Navigation.openCreateForm("account");
        expect((await WebApi.retrieveRecord("account", id)).name).toBe("Popup Test");

        // Confirm: changes are saved before leaving
        await Navigation.openUpdateForm("account", id);
        await Attribute.setValue("name", "Kept", 0);
        await Navigation.openCreateForm("account", { popUpAction: "confirm" });
        expect((await WebApi.retrieveRecord("account", id)).name).toBe("Kept");

        await WebApi.deleteRecord("account", id);
    });

    test("noSubmit avoids the unsaved changes dialog", async () => {
        const { Navigation, Attribute, Form, Dialog } = session.xrmTest;

        await Navigation.openCreateForm("account");
        await Attribute.setValue("name", "Never saved", 0);
        await Form.noSubmit();
        await Navigation.openCreateForm("contact");

        expect((await Dialog.get()).isOpen).toBe(false);
        expect(await session.xrmTest.Entity.getEntityName()).toBe("contact");
    });

    test("opens records by name and reports unknown or ambiguous names", async () => {
        const { Navigation, Entity } = session.xrmTest;

        const reference = await Navigation.openRecordByName("Accounts", "Contoso");

        expect(reference).toEqual({ entityType: "account", id: "a0000000-0000-4000-8000-000000000001", name: "Contoso" });
        expect(await Entity.getId()).toBe("{A0000000-0000-4000-8000-000000000001}");

        await expect(Navigation.openRecordByName("account", "Unknown Ltd")).rejects.toThrow(/No account record named 'Unknown Ltd'/);
        await expect(Navigation.openRecordByName("contact", "Alex Twin")).rejects.toThrow(/more than one contact record named 'Alex Twin'/);
        await expect(Navigation.openRecordByName("Acounts", "Contoso")).rejects.toThrow(/Table 'Acounts' was not found.*Did you mean: 'Accounts'/);
    });

    test("creates records with quick create", async () => {
        const { Navigation, Attribute, Entity, WebApi } = session.xrmTest;

        await Navigation.openEntityList("account");
        await Navigation.openQuickCreate("contact");
        await Attribute.setValues({ firstname: "Quick", lastname: "Create" }, 0);

        const id = await Entity.save();

        expect(id).toMatch(/^[0-9a-f-]{36}$/);
        expect((await WebApi.retrieveRecord("contact", id)).fullname).toBe("Quick Create");

        await WebApi.deleteRecord("contact", id);
    });

    test("leaves a quick create form which is still open", async () => {
        const { Navigation, Attribute, Entity, Dialog, page } = session.xrmTest;

        for (const isDirty of [false, true]) {
            await Navigation.openCreateForm("account");
            await Navigation.openQuickCreate("contact");
            expect(await Dialog.get()).toEqual({ isOpen: false });

            if (isDirty) {
                await Attribute.setValue("firstname", "Changed", 0);
            }

            await Navigation.openEntityList("account");
            expect(await page.evaluate(() => window.Xrm.Utility.getPageContext().input.pageType)).toBe("entitylist");

            await Navigation.openQuickCreate("contact");
            await Navigation.openRecordByName("account", "Contoso");
            expect(await Entity.getEntityName()).toBe("account");
        }
    });

    test("returns the id of the record which was saved, even if an earlier quick create is still announced", async () => {
        const { Navigation, Attribute, Entity, WebApi } = session.xrmTest;

        const saveQuickCreate = async (lastname: string) => {
            await Navigation.openQuickCreate("contact");
            await Attribute.setValues({ firstname: "Quick", lastname }, 0);

            return Entity.save();
        };

        await Navigation.openEntityList("account");

        const first = await saveQuickCreate("First");
        const second = await saveQuickCreate("Second");

        expect((await WebApi.retrieveRecord("contact", second)).fullname).toBe("Quick Second");

        await Navigation.openCreateForm("account");
        await Attribute.setValue("name", "After Quick Create", 0);

        const account = await Entity.save();

        expect(account).toBe(await Entity.getId());
        expect((await WebApi.retrieveRecord("account", account)).name).toBe("After Quick Create");

        await WebApi.deleteRecord("account", account);
        await WebApi.deleteRecord("contact", first);
        await WebApi.deleteRecord("contact", second);
    });

    test("fails with the message of the error dialog when a plugin refuses the record", async () => {
        const { Navigation, Attribute, Entity, Dialog } = session.xrmTest;

        await Navigation.openCreateForm("account");
        await Attribute.setValue("name", "Plugin Error Corp", 0);

        await expect(Entity.save()).rejects.toThrow(/Error while saving: .*The plugin refused the record/);
        // The form stays usable
        expect((await Dialog.get()).isOpen).toBe(false);

        await Attribute.setValue("name", "Accepted Corp", 0);
        expect(await Entity.save()).not.toBe("");
        await Entity.delete();
    });
});

describe("Buttons and dialogs", () => {
    beforeAll(async () => {
        await session.xrmTest.Form.noSubmit().catch(() => undefined);
        await session.xrmTest.Navigation.openRecordByName("account", "Contoso");
    });

    test("clicks buttons by label, data-id and custom selector", async () => {
        const { Button, Attribute, Form } = session.xrmTest;

        await Button.click({ byLabel: "Check Credit" });
        expect(await Attribute.getValue("description")).toBe("Credit checked");

        await Attribute.setValue("description", null, 0);
        await Button.click({ byDataId: "account|NoRelationship|Form|fake.account.CheckCredit" });
        expect(await Attribute.getValue("description")).toBe("Credit checked");

        await Attribute.setValue("description", null, 0);
        await Button.click({ custom: "button[data-id$='CheckCredit']" });
        expect(await Attribute.getValue("description")).toBe("Credit checked");

        // "Save (CTRL+S)" is found by its plain label
        await Button.click({ byLabel: "Save" });
        expect(await Form.isDirty()).toBe(false);

        // The header has a "New" button as well
        await Button.click({ byLabel: "New" });
        expect(await session.xrmTest.Entity.getId()).toBe("");
        await session.xrmTest.Navigation.openRecordByName("account", "Contoso");
    });

    test("checks button visibility, also inside more commands", async () => {
        const { Button } = session.xrmTest;

        expect(await Button.isVisible({ byLabel: "Deactivate" })).toBe(true);
        expect(await Button.isVisible({ byLabel: "Activate" })).toBe(false);
        expect(await Button.isVisible({ byLabel: "Assign" })).toBe(true);
        expect(await Button.isVisible({ byLabel: "Assign" }, false)).toBe(false);
        // Looking into more commands must not leave the menu open
        expect(await session.xrmTest.page.locator("#__flyoutRootNode").isVisible()).toBe(false);

        await expect(Button.click({ byLabel: "Does not exist" })).rejects.toThrow(/Failed to find button/);
        await expect(Button.click({})).rejects.toThrow(/byDataId, byLabel or custom/);
    });

    test("lists the visible buttons", async () => {
        const labels = (await session.xrmTest.Button.list()).map(b => b.label);

        expect(labels).toEqual(expect.arrayContaining(["Save (CTRL+S)", "New", "Deactivate", "Check Credit"]));
    });

    test("reads, confirms and cancels dialogs", async () => {
        const { Dialog, page } = session.xrmTest;

        // Hints on new features are no dialogs
        await page.evaluate(() => {
            document.body.insertAdjacentHTML("beforeend", "<div class='ms-TeachingBubble-content' role='dialog'>Check out the new org chart</div><div class='fui-TeachingPopoverSurface' role='dialog'>Fill in forms faster with AI</div>");
        });
        expect(await Dialog.get()).toEqual({ isOpen: false });

        const answer = page.evaluate(() => window.Xrm.Navigation.openConfirmDialog({ title: "Sure?", text: "Really do it?" }).then(r => r.confirmed));
        await page.locator("#confirmButton").waitFor();

        expect(await Dialog.get()).toEqual({ isOpen: true, title: "Sure?", text: "Really do it?" });
        await Dialog.confirm();
        expect(await answer).toBe(true);

        const second = page.evaluate(() => window.Xrm.Navigation.openConfirmDialog({ title: "Sure?", text: "Really do it?" }).then(r => r.confirmed));
        await Dialog.cancel();
        expect(await second).toBe(false);

        const alert = page.evaluate(() => window.Xrm.Navigation.openAlertDialog({ text: "Done" }).then(() => "closed"));
        await Dialog.confirm();
        expect(await alert).toBe("closed");

        await expect(Dialog.confirm(300)).rejects.toThrow(/Failed to confirm the dialog/);
    });
});

describe("Subgrids and grids", () => {
    beforeEach(async () => {
        await session.xrmTest.Form.noSubmit().catch(() => undefined);
        await session.xrmTest.Navigation.openRecordByName("account", "Contoso");
    });

    test("counts, refreshes and opens subgrid records", async () => {
        const { SubGrid, Entity } = session.xrmTest;

        expect(await SubGrid.getRecordCount("Contacts")).toBe(2);
        expect(await SubGrid.getRecordCount("doesnotexist")).toBeUndefined();
        await SubGrid.refresh("Contacts");

        await SubGrid.openNthRecord("Contacts", 1);
        expect(await Entity.getEntityReference()).toMatchObject({ entityType: "contact", name: "John Smith" });
    });

    test("opens the tab of a subgrid, as its records are not loaded before", async () => {
        const { SubGrid, Tab } = session.xrmTest;

        await Tab.open("DETAILS_TAB");
        expect(await SubGrid.getRecordCount("Contacts")).toBe(2);

        await session.xrmTest.Navigation.openRecordByName("account", "Contoso");
        await Tab.open("DETAILS_TAB");
        await SubGrid.openNthRecord("Contacts", 1);
        expect(await session.xrmTest.Entity.getEntityName()).toBe("contact");
    });

    test("reports subgrid problems clearly", async () => {
        const { SubGrid } = session.xrmTest;

        await expect(SubGrid.openNthRecord("Contacts", 5)).rejects.toThrow(/Error when opening record 5 of subgrid 'Contacts'.*only contains 2 record/);
        await expect(SubGrid.refresh("doesnotexist")).rejects.toThrow(/Subgrid 'doesnotexist' was not found/);
    });

    test("creates records from a subgrid, with the button in the command bar or in its overflow menu", async () => {
        const { SubGrid, Entity, Attribute, Form } = session.xrmTest;

        await SubGrid.createNewRecord("Contacts");
        expect(await Entity.getEntityName()).toBe("contact");
        expect(await Attribute.getValue("parentcustomerid")).toMatchObject([{ entityType: "account", name: "Contoso" }]);

        await Form.noSubmit();
        await session.xrmTest.Navigation.openRecordByName("account", "Contoso");

        await SubGrid.createNewRecord("Opportunities");
        expect(await Entity.getEntityName()).toBe("opportunity");
    });

    test("opens and selects records of the main grid", async () => {
        const { Navigation, Grid, Entity, page } = session.xrmTest;

        await Navigation.openEntityList("account");
        expect(await Grid.getRenderedRecordCount()).toBeGreaterThanOrEqual(3);

        await Grid.selectNthRecord(1);
        expect(await page.locator("div[role='row'][row-index='1']").getAttribute("aria-selected")).toBe("true");
        expect(await page.locator("div[role='row'][row-index='0']").getAttribute("aria-selected")).not.toBe("true");

        await Grid.openNthRecord(2);
        expect(await Entity.getEntityReference()).toMatchObject({ entityType: "account", name: "Adventure Works" });

        await Navigation.openEntityList("account");
        await expect(Grid.openNthRecord(99)).rejects.toThrow(/Failed to find grid row 99/);
    });
});

describe("Web API, metadata and apps", () => {
    test("creates, retrieves, updates and deletes records", async () => {
        const { WebApi } = session.xrmTest;

        const created = await WebApi.createRecord("account", { name: "Api Account" });
        expect(created).toMatchObject({ entityType: "account" });

        expect((await WebApi.retrieveMultipleRecords("account", "?$select=name&$filter=name eq 'Api Account'")).entities).toHaveLength(1);

        await WebApi.updateRecord("account", created.id, { telephone1: "123" });
        expect((await WebApi.retrieveRecord("account", created.id, "?$select=telephone1")).telephone1).toBe("123");

        await WebApi.deleteRecord("account", created.id);
        await expect(WebApi.retrieveRecord("account", created.id)).rejects.toThrow(/Error when retrieving 'account' record/);
    });

    test("resolves tables by logical and display names", async () => {
        const { Metadata } = session.xrmTest;

        expect((await Metadata.resolveEntity("account")).logicalName).toBe("account");
        expect((await Metadata.resolveEntity("Contact")).logicalName).toBe("contact");
        expect(await Metadata.resolveEntity("opportunities")).toMatchObject({ logicalName: "opportunity", primaryNameAttribute: "name" });
    });

    test("opens apps by id and by name", async () => {
        const { Navigation, Metadata, page } = session.xrmTest;

        expect((await Metadata.getApps()).map(a => a.name)).toEqual(["Sales Hub", "Customer Service Hub"]);

        const appId = await Navigation.openAppByName("Customer Service Hub");

        expect(appId).toBe("22222222-2222-4222-8222-222222222222");
        expect(session.xrmTest.AppId).toBe(appId);
        expect(page.url()).toContain(`appid=${appId}`);
        expect(await page.locator("#app-name").textContent()).toBe("Customer Service Hub");

        await Navigation.openAppById("11111111-1111-4111-8111-111111111111");
        expect(await page.locator("#app-name").textContent()).toBe("Sales Hub");

        await expect(Navigation.openAppByName("Sales Hubb")).rejects.toThrow(/App 'Sales Hubb' was not found. Did you mean: 'Sales Hub'/);
    });
});

describe("Opening an organization which shows its list of apps", () => {
    let own: TestSession;

    beforeAll(async () => { own = await startSession({ appSelection: true }, { timeout: 5000 }); });
    afterAll(async () => { await own?.close(); });

    test("opens an app by its name from there", async () => {
        expect(own.xrmTest.page.url()).toContain("pagetype=apps");

        await own.xrmTest.Navigation.openAppByName("Customer Service Hub");
        expect(await own.xrmTest.page.locator("#app-name").textContent()).toBe("Customer Service Hub");
    });

    test("takes the app from the url", async () => {
        await own.xrmTest.open(`${own.fake.url}/main.aspx?appid=22222222-2222-4222-8222-222222222222&pagetype=entitylist`);

        expect(own.xrmTest.AppId).toBe("22222222-2222-4222-8222-222222222222");
        expect(await own.xrmTest.page.locator("#app-name").textContent()).toBe("Customer Service Hub");
    });
});

describe("Opening an app which starts with a work list", () => {
    let own: TestSession;

    beforeAll(async () => { own = await startSession({ workList: true }, { timeout: 5000 }); });
    afterAll(async () => { await own?.close(); });

    test("opens existing records from there", async () => {
        await own.xrmTest.Navigation.openRecordByName("account", "Contoso");
        expect(await own.xrmTest.Attribute.getValue("name")).toBe("Contoso");
    });
});

describe("Infrastructure", () => {
    test("modules follow the instance to another page", async () => {
        const { xrmTest, fake } = session;
        const firstPage = xrmTest.page;
        const secondPage = await xrmTest.context.newPage();

        // Modules were created with the first page long ago, they must not hold on to it
        xrmTest.attach(secondPage);
        await xrmTest.open(fake.url);
        await xrmTest.Navigation.openCreateForm("contact");

        expect(await xrmTest.Entity.getEntityName()).toBe("contact");
        expect(await firstPage.evaluate(() => window.Xrm.Utility.getPageContext().input.pageType)).not.toBe("entityrecord");

        await secondPage.close();
        xrmTest.attach(firstPage);
    });

    test("times out with a helpful message if the page never gets idle", async () => {
        const { xrmTest } = session;

        await xrmTest.page.evaluate(() => { (window as any).UCWorkBlockTracker.isAppIdle = () => false; });

        await expect(xrmTest.waitForIdleness(600)).rejects.toThrow(/Timed out after 600ms while waiting for D365 to become idle/);

        await xrmTest.open(session.fake.url);
    });

    test("builds urls without double slashes", () => {
        const { xrmTest } = session;

        expect(xrmTest.buildUrl("https://org.crm4.dynamics.com/")).toBe("https://org.crm4.dynamics.com/main.aspx?forceUCI=1");
        expect(xrmTest.buildUrl("https://org.crm4.dynamics.com/main.aspx?appid=1", "abc")).toBe("https://org.crm4.dynamics.com/main.aspx?forceUCI=1&appid=abc");
    });

    test("tracks requests and disposes its listeners", async () => {
        // Playwright pages are event emitters, but only declare the methods for subscribing
        const page = session.xrmTest.page as typeof session.xrmTest.page & { listenerCount: (event: string) => number };
        const listeners = page.listenerCount("request");

        expect(await TestUtils.trackTimedOutRequest(page, () => "done")).toBe("done");
        await expect(TestUtils.trackTimedOutRequest(page, () => { throw new Error("boom"); })).rejects.toThrow("boom");
        expect(page.listenerCount("request")).toBe(listeners);
    });
});
