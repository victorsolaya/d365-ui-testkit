import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { NaturalRunner, parseFeature, NaturalRunnerOptions } from "../../src/natural";
import { startSession, TestSession } from "../helpers";

describe("Test data, accessibility, load time and pictures", () => {
    let session: TestSession;
    let folder: string;

    beforeAll(async () => {
        session = await startSession();
        folder = await mkdtemp(path.join(tmpdir(), "d365-quality-"));
    });

    afterAll(async () => {
        await session?.close();
        await rm(folder, { recursive: true, force: true });
    });

    const run = async (steps: string, options: NaturalRunnerOptions = {}) => {
        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 1000, baselineDir: path.join(folder, "baseline"), artifactsDir: path.join(folder, "reports"), ...options });
        const { scenarios: [scenario] } = await runner.runFeature(parseFeature(`# F\n\n## S\n${steps}`));

        return scenario;
    };

    const count = (name: string) => session.xrmTest.page.evaluate(async name => {
        const { entities } = await window.Xrm.WebApi.retrieveMultipleRecords("contact");

        return entities.filter(e => e.lastname === name).length;
    }, name);

    test("creates related records, links them and removes them again", async () => {
        const data = `
- Create an account via API as company:
  - name: Builder Ltd
- Create a contact via API as person:
  - lastname: Builder
  - parentcustomerid: {{company}}
- Link {{company}} with {{person}} through accountcontacts_association
- Open the record {{person}}
- "Company Name" is "Builder Ltd"
`;
        const kept = await run(data);

        expect(kept.error).toBeUndefined();
        expect(await count("Builder")).toBe(1);
        expect(await session.xrmTest.page.evaluate(() => (window as any).__fakeUciLinks.length as number)).toBe(1);

        expect((await run(`${data}- Delete all test data`)).error).toBeUndefined();
        expect(await count("Builder")).toBe(1);
    });

    test("prepares a record with related records", async () => {
        const kept = await run(`
- Prepare an account with 2 contacts and an opportunity as customer:
  - telephone1: 555
- Open the record {{customer}}
- "Account Name" is "{{random}} account"
- "Main Phone" is "555"
- The subgrid Contacts has 2 records
- Open the contact "{{aleatorio}} contact 2"
- "Company Name" is "{{random}} account"
- Delete all test data
- Open the list of contacts
- The list does not contain "{{random}} contact 1"
`);

        expect(kept.error).toBeUndefined();
        expect((await run("- Prepare an account with contacts")).error?.message).toContain("needs a number");
        expect((await run("- Prepare an opportunity with 2 contacts")).error?.message).toContain("contact has no lookup to opportunity");
    });

    test("explains what is wrong with a relationship", async () => {
        const wrong = await run(`
- Create a contact via API as person:
  - lastname: Wrong
- Create a contact via API:
  - lastname: Wrong
  - emailaddress1: {{person}}
`);

        expect(wrong.error?.message).toContain("It is not a lookup");
        expect((await run("- Link {{a}} with {{b}} through x_association")).status).toBe("failed");
    });

    test("measures the time for loading", async () => {
        expect((await run("- Create a new account\n- The form loads within 20 seconds")).error).toBeUndefined();
        expect((await run("- Open the list of accounts\n- The list loads within 20 seconds")).error).toBeUndefined();
        expect((await run("- Create a new account\n- The form loads within 0 seconds")).error?.message).toContain("Expected the form to load within 0 seconds");
        expect((await run("- Create a new account\n- Set \"Account Name\" to \"X\"\n- The form loads within 20 seconds")).error?.message).toContain("unsaved changes");
    });

    test("finds accessibility problems", async () => {
        await run("- Create a new account");
        await session.xrmTest.page.evaluate(() => { document.querySelector("[data-id='editFormRoot']")!.insertAdjacentHTML("beforeend", "<img id='no-alt' src='data:,'>"); });

        const { error } = await run("- The form has no critical accessibility violations");

        expect(error?.message).toContain("image-alt (critical, 1x)");
        expect(error?.message).toContain("#no-alt");

        await session.xrmTest.page.evaluate(() => { document.getElementById("no-alt")!.remove(); });
        expect((await run("- The form has no critical accessibility violations")).error?.message ?? "").not.toContain("image-alt");
    });

    test("compares pictures of a form", async () => {
        const steps = "- Create a new account\n- The form looks like \"new account\"";

        expect((await run(steps)).error?.message).toContain("It was taken now");
        expect((await run(steps)).error).toBeUndefined();

        const changed = steps.replace("\n", "\n- Set \"Account Name\" to \"A long name which changes the picture of the form a lot\"\n");
        const strict = `${changed} with a tolerance of 0%`;

        expect((await run(strict)).error?.message).toContain("differ");
        expect((await readdir(path.join(folder, "reports"))).filter(f => f.endsWith("-diff.png"))).toHaveLength(1);

        expect((await run(strict, { updateBaselines: true })).error).toBeUndefined();
        expect((await run(strict)).error).toBeUndefined();
    });

    test("takes a screenshot of each step", async () => {
        const { steps } = await run("- Create a new account\n- \"Account Name\" is empty", { screenshotSteps: true });

        expect(steps.map(s => !!s.screenshot && existsSync(s.screenshot))).toEqual([true, true]);
    });

    test("finds the tables of a solution", async () => {
        expect(await session.xrmTest.Metadata.getSolutionTables("SalesDemo")).toEqual({ tables: ["account"], others: [] });
        expect(await session.xrmTest.Metadata.getSolutionTables("ScriptsDemo")).toEqual({ tables: ["account"], others: ["script.js"] });
        await expect(session.xrmTest.Metadata.getSolutionTables("Nope")).rejects.toThrow("does not exist");
    });
});
