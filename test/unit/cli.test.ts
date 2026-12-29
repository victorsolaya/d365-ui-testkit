import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { main } from "../../src/cli";
import { resolveConfig } from "../../src/cli/config";

const root = path.resolve(__dirname, "..", "..");

const run = async (...argv: Array<string>) => {
    const out: Array<string> = [];
    const err: Array<string> = [];
    const code = await main(argv, { out: text => out.push(text), err: text => err.push(text) });

    return { code, out: out.join("\n"), err: err.join("\n") };
};

describe("d365-test command line", () => {
    let folder: string;

    beforeEach(async () => {
        folder = await mkdtemp(path.join(tmpdir(), "d365-cli-"));
        process.chdir(folder);
    });

    afterEach(async () => {
        process.chdir(root);
        await rm(folder, { recursive: true, force: true });
    });

    test("shows help and version", async () => {
        const help = await run("--help");
        const version = await run("--version");

        expect(help.code).toBe(0);
        expect(help.out).toContain("Usage: d365-test <command>");
        expect((await run()).out).toBe(help.out);
        expect(version.out).toMatch(/^\d+\.\d+\.\d+/);
    });

    test("rejects unknown commands and options with exit code 2", async () => {
        const command = await run("nonsense");
        const option = await run("run", "--nonsense");
        const language = await run("steps", "--lang", "xx");

        expect(command).toMatchObject({ code: 2 });
        expect(command.err).toContain("Unknown command \"nonsense\"");
        expect(option.code).toBe(2);
        expect(language.err).toContain("--lang does not know \"xx\"");
    });

    test("lists the steps in both languages, filtered, as json and as markdown", async () => {
        const english = await run("steps");
        const spanish = await run("steps", "--lang", "es", "--search", "subcuadrícula");
        const json = JSON.parse((await run("steps", "--json")).out) as { en: Array<{ id: string; examples: Array<string> }>; es: Array<{ id: string }> };
        const markdown = await run("steps", "--markdown");

        expect(english.out).toContain("Set Account Name to \"Contoso\"");
        expect(english.out).toContain("{{random}}");
        expect(spanish.out).toContain("subcuadrícula");
        expect(spanish.out).not.toContain("Guardar el registro");
        expect(json.en.length).toBe(json.es.length);
        expect(json.en.find(s => s.id === "record.save")?.examples).toContain("Save");
        expect(markdown.out).toContain("# Step catalog");
        // The documentation is generated from the steps, "npm run docs:steps" brings it up to date
        expect((await readFile(path.join(root, "tutorials", "16_StepCatalog.md"), "utf8")).replaceAll("\r\n", "\n")).toBe(`${markdown.out}\n`);
        expect((await run("steps", "--search", "zzzz")).out).toContain("No step matches");
    });

    test("checks the bundled example scenarios", async () => {
        const result = await run("check", path.join(root, "examples", "scenarios"));

        expect(result.err).toBe("");
        expect(result.out).toMatch(/✓ 12 scenario\(s\) in 4 file\(s\)/);
    });

    test("reports sentences which are not understood, with line and suggestion", async () => {
        await writeFile("broken.d365.md", "# Broken\n\n## Typo\n- Create a new account\n- Sav the record\n- Account Name is {{missing}}\n- Fill in the form:\n");

        const result = await run("check", "broken.d365.md");

        expect(result.code).toBe(1);
        expect(result.err).toContain("broken.d365.md:5  Step is not understood: Sav the record");
        expect(result.err).toContain("did you mean: Save the record");
        expect(result.err).toContain("broken.d365.md:6  Variable {{missing}} is used before it is defined");
        expect(result.err).toContain("broken.d365.md:7  Step needs a table below it");
        expect(result.err).toContain("3 problem(s) in 1 file(s)");
    });

    test("run refuses to start a browser for a scenario with mistakes", async () => {
        await writeFile("tagged.d365.md", "# Tagged\n\n## One @smoke\n- Sav\n\n## Two\n- Sav\n\n## Three @smoke @skip\n- Sav\n");

        // A file with mistakes counts as failed, but only what was asked for
        const { out: tagged } = await run("run", "tagged.d365.md", "--skip-invalid", "--tags", "smoke", "--fake", "--no-junit");

        expect(tagged).toContain("One");
        expect(tagged).not.toMatch(/Two|Three/);

        await writeFile("broken.d365.md", "# Broken\n\n## Typo\n- Make me a coffee\n");

        const result = await run("run", "broken.d365.md", "--fake");

        expect(result.code).toBe(1);
        expect(result.err).toContain("nothing was run");
    });

    test("tells how to start if there are no scenarios", async () => {
        const missing = await run("check", "nowhere");
        const empty = await run("check", ".");

        expect(missing.code).toBe(1);
        expect(missing.err).toContain("'nowhere' does not exist");
        expect(empty.code).toBe(2);
        expect(empty.err).toContain("npx d365-test init");
    });

    test.each([["en", "accounts.d365.md"], ["es", "cuentas.d365.md"]])("init creates a project which passes the check (%s)", async (language, scenario) => {
        await writeFile(".gitignore", "node_modules\n.env");

        const first = await run("init", "--lang", language, "--url", "https://contoso.crm4.dynamics.com");
        const config = JSON.parse(await readFile("d365-test.config.json", "utf8")) as Record<string, unknown>;

        expect(first.code).toBe(0);
        expect(config).toMatchObject({ url: "https://contoso.crm4.dynamics.com", language, scenarios: ["scenarios"] });
        expect(existsSync(path.join("scenarios", scenario))).toBe(true);
        expect(await readFile(".gitignore", "utf8")).toBe("node_modules\n.env\n.auth/\nreports/\nuse-cases/\n.deleted/\n");
        expect(await readFile(".env.example", "utf8")).not.toMatch(/PASSWORD=.+/);
        expect(JSON.parse(await readFile(".mcp.json", "utf8"))).toEqual({ mcpServers: { d365: { command: "npx", args: ["-y", "-p", "d365-ui-testkit", "d365-test", "mcp"] } } });
        expect(await readFile(path.join(".claude", "skills", "d365-test-writer", "SKILL.md"), "utf8")).toContain("name: d365-test-writer");

        // A second run never overwrites what the user changed
        await writeFile("d365-test.config.json", "{\"url\":\"https://mine.crm.dynamics.com\"}");

        const second = await run("init", "--lang", language);

        expect(second.out).toContain("exists   d365-test.config.json");
        expect(await readFile("d365-test.config.json", "utf8")).toContain("mine.crm");

        const check = await run("check");

        expect(check.err).toBe("");
        expect(check.code).toBe(0);
    });

    test("commands which need an environment explain how to configure one", async () => {
        const saved = { url: process.env.D365_UI_TEST_URL };

        delete process.env.D365_UI_TEST_URL;

        try {
            await writeFile("ok.d365.md", "# Ok\n\n## One\n- Save\n");

            const result = await run("run", "ok.d365.md");
            const login = await run("login");

            expect(result.code).toBe(1);
            expect(result.err).toContain("No environment configured");
            expect(result.err).toContain("--fake");
            expect(login.code).toBe(2);
        }
        finally {
            if (saved.url !== undefined) {
                process.env.D365_UI_TEST_URL = saved.url;
            }
        }
    });

    test("refuses a password or MFA secret in the config file", async () => {
        await writeFile("ok.d365.md", "# Ok\n\n## One\n- Save\n");
        await writeFile("d365-test.config.json", JSON.stringify({ url: "https://example.crm4.dynamics.com", password: "not-a-real-one", mfaSecret: "JBSWY3DPEHPK3PXP" }));

        const result = await run("run", "ok.d365.md");

        expect(result.code).toBe(1);
        expect(result.err).toContain("\"password\" and \"mfaSecret\"");
        expect(result.err).toContain("D365_UI_TEST_PASSWORD");
        expect(result.err).not.toContain("not-a-real-one");
        expect(result.err).not.toContain("JBSWY3DPEHPK3PXP");
    });

    test("secrets are only taken from the environment, never from arguments", () => {
        const saved = { password: process.env.D365_UI_TEST_PASSWORD, mfaSecret: process.env.D365_UI_TEST_MFA_SECRET };

        delete process.env.D365_UI_TEST_PASSWORD;
        delete process.env.D365_UI_TEST_MFA_SECRET;

        try {
            expect(resolveConfig({ password: "from-code", mfaSecret: "from-code" })).not.toHaveProperty("password");
            expect(resolveConfig({ password: "from-code", mfaSecret: "from-code" })).not.toHaveProperty("mfaSecret");

            process.env.D365_UI_TEST_PASSWORD = "from-environment";

            expect(resolveConfig({ password: "from-code" }).password).toBe("from-environment");
        }
        finally {
            for (const [key, name] of [["password", "D365_UI_TEST_PASSWORD"], ["mfaSecret", "D365_UI_TEST_MFA_SECRET"]] as const) {
                if (saved[key] === undefined) {
                    delete process.env[name];
                }
                else {
                    process.env[name] = saved[key];
                }
            }
        }
    });
});
