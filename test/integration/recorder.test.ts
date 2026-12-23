import { afterAll, beforeAll, expect, test } from "vitest";
import { NaturalRunner, parseFeature, ScenarioRecorder } from "../../src/natural";
import { startSession, TestSession } from "../helpers";

let session: TestSession;

beforeAll(async () => { session = await startSession({}, { timeout: 5000 }); session.xrmTest.page.setDefaultTimeout(5000); });
afterAll(async () => { await session?.close(); });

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

    const runner = new NaturalRunner(xrmTest, { assertTimeout: 1500 });
    const result = await runner.runFeature(parseFeature(markdown, "recorded.d365.md", runner.isTableStep));

    expect(result.scenarios.map(s => s.error?.message ?? s.status)).toEqual(["passed"]);
});
