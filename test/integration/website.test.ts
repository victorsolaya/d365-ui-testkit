import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { NaturalRunner, parseFeature, PortalOptions } from "../../src/natural";
import { startSession, TestSession } from "../helpers";

describe("Websites and custom pages", () => {
    let session: TestSession;

    beforeAll(async () => { session = await startSession({}, { timeout: 4000 }); });
    afterAll(async () => { await session?.close(); });

    const run = async (steps: string, portal: PortalOptions = { url: `${session.fake.url}/portal`, credentials: user => user === "Partner" ? { userName: "user@example.com", password: "wrong" } : session.fake.credentials }) => {
        const { scenarios: [scenario] } = await new NaturalRunner(session.xrmTest, { assertTimeout: 1000, portal }).runFeature(parseFeature(`# F\n\n## S\n${steps}`));

        return scenario;
    };

    test("a visitor of the website and a user of D365 are part of the same scenario", async () => {
        const { error } = await run(`
- Create a new account
- Open the website "/support"
- On the website, set "Email" to "jane@example.com"
- On the website, "emailaddress1" is "jane@example.com"
- On the website, select "Spain" in "Country"
- On the website, "Country" is "Spain"
- On the website, set "I agree" to yes
- On the website, "I agree" is yes
- On the website, "Thank you" is not shown
- On the website, click "Submit"
- On the website, "Thank you" is shown
- "Account Name" is empty
`);

        expect(error).toBeUndefined();
        // It is closed at the end of the scenario
        expect(session.xrmTest.context.browser()!.contexts()).toHaveLength(1);
    });

    test("signs in to the website, with a user for each web role", async () => {
        expect((await run("- Sign in to the website\n- On the website, \"Welcome back\" is shown")).error).toBeUndefined();
        expect((await run("- Sign in to the website as Partner")).error?.message).toContain("Portal login failed");
        expect((await run("- Sign in to the website as Partner", { url: session.fake.url })).error?.message).toContain("D365_UI_TEST_PORTAL_PASSWORD_PARTNER");
        expect((await run("- Open the website", {})).error?.message).toContain("portalUrl");
    });

    test("uses the controls of a custom page", async () => {
        expect((await run(`
- Open the custom page "Overview"
- On the custom page, enter "Contoso" in "Account Name"
- On the custom page, "TextInput1" is "Contoso"
- On the custom page, select "North" in "Region"
- On the custom page, "Region" is "North"
- On the custom page, click "IconButton_Accept1"
- On the custom page, "Saved Contoso" is shown
- Create a new account
- "Account Name" is empty
`)).error).toBeUndefined();
    });

    test("a check does not pass because there is no custom page", async () => {
        const { error } = await run("- Open the list of accounts\n- On the custom page, \"Error\" is not shown");

        expect(error?.message).toContain("No custom page is open");
    });

    test("says what there is if a name is wrong", async () => {
        expect((await run("- Open the custom page \"Overwiew\"")).error?.message).toContain("Overview");
        expect((await run("- Open the custom page \"Overview\"\n- On the custom page, click \"IconButton_Acept1\"")).error?.message).toContain("Did you mean: \"IconButton_Accept1\"");
        expect((await run("- On the website, click \"X\"")).error?.message).toContain("No website is open yet");
    });
});
