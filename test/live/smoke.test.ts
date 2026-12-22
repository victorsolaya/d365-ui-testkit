import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { resolveConfig } from "../../src/cli/config";
import { CliSession, openSession } from "../../src/cli/session";

/**
 * Smoke test against a real Dynamics 365 environment. It is skipped unless D365_UI_TEST_URL is set:
 *
 *   D365_UI_TEST_URL=https://yourorg.crm4.dynamics.com D365_UI_TEST_APP="Sales Hub" npx vitest run test/live
 *
 * It signs in with the saved session of "npx d365-test login" or with D365_UI_TEST_USERNAME / D365_UI_TEST_PASSWORD,
 * creates one account with a unique name and deletes it again. Only standard columns of the account table are used.
 */
describe.skipIf(!process.env.D365_UI_TEST_URL)("Real environment", () => {
    let session: CliSession;

    beforeAll(async () => { session = await openSession(resolveConfig()); }, 5 * 60_000);
    afterAll(async () => { await session?.close(); });

    test("describes the account form", async () => {
        await session.xrm.Navigation.openCreateForm("account");

        const form = await session.xrm.Form.describe();

        expect(form.entityName).toBe("account");
        expect(form.attributes.map(a => a.name)).toContain("name");
        expect((await session.xrm.Button.list()).length).toBeGreaterThan(0);

        await session.xrm.Form.noSubmit();
    }, 5 * 60_000);

    test("creates, checks and deletes an account in plain language", async () => {
        await session.xrm.runSteps(`
            Create a new account
            Set name to "Testkit smoke {{random}}"
            Set telephone1 to "555 0100"
            Save
            The record is saved
            Remember the record as smoke
            name is "Testkit smoke {{random}}"
            telephone1 is "555 0100"
            Delete {{smoke}} via API
        `);
    }, 5 * 60_000);
});
