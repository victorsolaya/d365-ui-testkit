import { expect, test } from "d365-ui-testkit/playwright";

// Plain language and TypeScript can be mixed freely: "steps" runs sentences, "xrm" is the full API, "page" is Playwright itself.
test.describe("Account form", () => {
    test.use({ d365App: "Sales Hub" });

    test("the credit limit is locked while the account is on credit hold", { tag: "@smoke" }, async ({ xrm, steps }) => {
        await steps(`
            Create a new account
            Set Account Name to "Mixed {{random}}"
            Open the Details tab
            Set Credit Hold to Yes
            Credit Limit is locked
        `);

        expect(await xrm.Attribute.getValue("creditonhold")).toBe(true);
        expect(await xrm.Control.get("creditlimit")).toMatchObject({ isDisabled: true });

        await xrm.Form.noSubmit();
    });

    test("an account can be created through the API and opened", async ({ xrm, steps, page }) => {
        const name = `Api ${Date.now()}`;
        const { id } = await xrm.WebApi.createRecord("account", { name });

        try {
            await xrm.Navigation.openUpdateForm("account", id);
            await steps(`Account Name is "${name}"`);
            await expect(page.getByRole("heading", { name })).toBeVisible();
        }
        finally {
            await xrm.WebApi.deleteRecord("account", id);
        }
    });
});
