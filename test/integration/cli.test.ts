import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { main } from "../../src/cli";

const root = path.resolve(__dirname, "..", "..");

const run = async (...argv: Array<string>) => {
    const out: Array<string> = [];
    const err: Array<string> = [];
    const code = await main(argv, { out: text => out.push(text), err: text => err.push(text) });

    return { code, out: out.join("\n"), err: err.join("\n") };
};

describe("d365-test against the simulated environment", () => {
    let folder: string;

    beforeAll(async () => {
        folder = await mkdtemp(path.join(tmpdir(), "d365-run-"));
        process.chdir(folder);
    });

    afterAll(async () => {
        process.chdir(root);
        await rm(folder, { recursive: true, force: true });
    });

    test("demo runs the bundled Spanish scenarios", async () => {
        const result = await run("demo", "--lang", "es");

        expect(result.err).toBe("");
        expect(result.out).toContain("✓ Guardar falla con \"Nombre de cuenta\"");
        expect(result.out).toContain("6 scenario(s): 6 passed, 0 failed, 0 skipped");
        expect(result.out).not.toContain("JUnit report");
        expect(result.code).toBe(0);
    });

    test("run reports failures with exit code 1, a JUnit file and a screenshot, and honours filters", async () => {
        await writeFile("mixed.d365.md", "# Mixed\n\n## Works @smoke\n- Create a new contact\n- Set Last Name to \"Cli\"\n- Full Name is \"Cli\"\n\n## Breaks\n- Create a new contact\n- Full Name is \"Nobody\"\n");

        const result = await run("run", "mixed.d365.md", "--fake", "--assert-timeout", "500", "--artifacts", "out");
        const junit = await readFile(path.join("out", "junit_d365.xml"), "utf8");

        expect(result.code).toBe(1);
        expect(result.out).toContain("2 scenario(s): 1 passed, 1 failed, 0 skipped");
        expect(result.out).toContain("Expected \"Full Name\" to be \"Nobody\"");
        expect(result.out).toContain(`JUnit report: ${path.join("out", "junit_d365.xml")}`);
        expect(junit).toContain("<testsuite name=\"Mixed\" tests=\"2\" failures=\"1\"");

        const smoke = await run("run", "mixed.d365.md", "--fake", "--tags", "smoke", "--no-junit");
        const nothing = await run("run", "mixed.d365.md", "--fake", "--name", "does not exist", "--no-junit");

        expect(smoke.code).toBe(0);
        expect(smoke.out).toContain("1 scenario(s): 1 passed");
        expect(nothing.code).toBe(1);
        expect(nothing.err).toContain("No scenario matched the filters");
    });

    test("describe shows the names to use in scenarios", async () => {
        const text = await run("describe", "contact", "--fake");
        const json = await run("describe", "Account", "--fake", "--record", "Contoso", "--json");
        const description = JSON.parse(json.out) as { form: { entityName: string; id: string; attributes: Array<{ name: string; value: unknown }> } };

        expect(text.out).toContain("Form: contact");
        expect(text.out).toContain("\"Last Name\" · lastname · string · editable, required");
        expect(description.form.entityName).toBe("account");
        expect(description.form.attributes.find(a => a.name === "name")?.value).toBe("Contoso");
    });
});
