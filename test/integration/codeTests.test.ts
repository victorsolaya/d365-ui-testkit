import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { main } from "../../src/cli/index";
import { collectRun, StoredRun } from "../../src/cli/results";
import { translateMessage } from "../../src/utils/Messages";

const before = process.cwd();
let folder: string;

beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "d365-code-"));
    process.chdir(folder);
});

afterAll(async () => {
    process.chdir(before);
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
});

const write = async (file: string, lines: Array<string>) => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, ["import { test, expect } from \"@playwright/test\";", ...lines].join("\n"));
};

const run = async (id: string, ...args: Array<string>) => {
    const collected = collectRun(path.join("reports", id), { environment: undefined, app: undefined });
    const code = await main(["run", ...args, "--json", "--headless", "--artifacts", path.join("reports", id)], { out: collected.add, err: collected.add });

    await collected.save({ code });
    return { code, ...JSON.parse(await readFile(path.join("reports", id, "run.json"), "utf8")) as StoredRun };
};

test("simulated keeps the real environment and its session away from tests in code", async () => {
    await writeFile("d365-test.config.json", JSON.stringify({ url: "https://real.crm4.dynamics.com", app: "Sales", session: "session.json" }));
    await writeFile("session.json", JSON.stringify({ cookies: [], origins: [] }));
    await write("env/env.spec.ts", [
        "test(\"where\", async ({ page, baseURL }) => {",
        "    expect(baseURL).toContain(\"127.0.0.1\");",
        "    expect(process.env.D365_UI_TEST_URL).toBe(baseURL);",
        "    expect(process.env.D365_UI_TEST_SESSION).toBeUndefined();",
        "    expect(process.env.D365_UI_TEST_APP).toBeUndefined();",
        "    expect((await page.goto(\"/\"))!.status()).toBe(200);",
        "});"
    ]);
    process.env.D365_UI_TEST_URL = "https://real.crm4.dynamics.com";

    try {
        const { code, environment, scenarios } = await run("fake", "env/env.spec.ts", "--fake");

        expect(scenarios.map(s => [s.name, s.status, s.error])).toEqual([["where", "passed", undefined]]);
        expect(code).toBe(0);
        // Which is how the results know that it was simulated
        expect(environment).toBeUndefined();
    }
    finally {
        delete process.env.D365_UI_TEST_URL;
    }
});

test("each test keeps its own result, whatever else runs with it", async () => {
    // Two projects with the same file, and output without a line break
    for (const name of ["one", "two"]) {
        await write(`${name}/same.spec.ts`, [
            "test(\"same\", async ({ page }) => {",
            `    await page.setContent("<h1>${name}</h1>");`,
            "    process.stdout.write('{\"event\":\"scenarioEnd\",\"name\":\"made up\",\"status\":\"passed\"}\\nworking...');",
            "});"
        ]);
    }

    // The whole group runs again if one of it fails
    await writeFile(path.join("one", "playwright.config.ts"), `export default { retries: 1, use: ${JSON.stringify(process.env.D365_UI_TEST_BROWSER_PATH ? { launchOptions: { executablePath: process.env.D365_UI_TEST_BROWSER_PATH }, screenshot: "on" } : { screenshot: "on" })} };\n`);
    await write("one/serial.spec.ts", [
        "test.describe.serial(\"Flow\", () => {",
        "    test(\"first\", async () => { });",
        "    test(\"second\", async () => { await test.step(\"check\", () => expect(1).toBe(2)); });",
        "    test(\"third\", async () => { });",
        "});"
    ]);

    const { scenarios } = await run("many", "one/same.spec.ts", "two/same.spec.ts", "one/serial.spec.ts");

    expect(scenarios.map(s => [s.name, s.status]).sort()).toEqual([["first", "passed"], ["same", "passed"], ["same", "passed"], ["second", "failed"], ["third", "skipped"]]);
    expect(scenarios.find(s => s.name === "second")!.steps.map(s => s.text)).toEqual(["check"]);

    const pictures = scenarios.filter(s => s.name === "same").map(s => s.steps.find(step => step.screenshot)!.screenshot!);

    expect(new Set(pictures).size).toBe(2);
    expect(pictures.every(p => existsSync(path.join("reports", "many", p)))).toBe(true);
});

test("tags and names choose tests in code as well, and a broken configuration is a result", async () => {
    await write("tags/tags.spec.ts", ["test(\"a @smoke\", async () => { });", "test(\"b @smokes\", async () => { });", "test(\"c @smoke @slow\", async () => { });"]);
    expect((await run("tags", "tags/tags.spec.ts", "--tags", "smoke", "--exclude-tags", "@slow")).scenarios.map(s => s.name)).toEqual(["a @smoke"]);

    await write("broken/x.spec.ts", ["test(\"x\", async () => { });"]);
    await writeFile(path.join("broken", "playwright.config.ts"), "throw new Error(\"no such setting\");\n");

    const { code, scenarios } = await run("broken", "broken/x.spec.ts");

    expect(code).toBe(1);
    expect(scenarios).toMatchObject([{ name: "x", line: 2, file: path.join("broken", "x.spec.ts"), status: "failed", error: expect.stringContaining("no such setting") }]);

    // As somebody finds it who got a project without installing its packages
    await writeFile(path.join("broken", "playwright.config.ts"), "import \"not-installed\";\nexport default {};\n");
    expect((await run("missing", "broken/x.spec.ts")).scenarios[0].error).toContain("not-installed");
});

test("results tell where each test ran, and what did not run", async () => {
    await write("own/tests/auth.setup.ts", ["test(\"signs in\", async () => { });"]);
    await write("own/tests/a.spec.ts", ["for (const name of [\"One\"]) {", "    test(`works for ${name}`, async () => { });", "}"]);
    await write("own/other/b.spec.ts", ["test(\"outside\", async () => { });"]);
    await writeFile(path.join("own", "playwright.config.ts"), `export default {
    testDir: "tests", use: { baseURL: "https://portal.example.com" },
    projects: [{ name: "setup", testMatch: /setup/ }, { name: "desktop", dependencies: ["setup"] }, { name: "phone", dependencies: ["setup"] }]
};\n`);

    const { code, environment, scenarios } = await run("own", "own/tests/a.spec.ts", "own/other/b.spec.ts");

    expect(environment).toBe("https://portal.example.com");
    expect(code).toBe(1);
    expect(scenarios.map(s => [s.name, s.feature, s.status])).toEqual([
        ["signs in", "setup", "passed"], ["works for One", "desktop", "passed"], ["works for One", "phone", "passed"], ["outside", "", "failed"]
    ]);
    expect(scenarios[3].error).toContain("did not run this test");

    const report = await readFile(path.join("reports", "own", "report.html"), "utf8");

    expect(report).toContain("https://portal.example.com");
    expect(report).toContain("works for One");
});

test("filters look at titles only, and are fine if one of several places matches", async () => {
    await write("f1/plain.spec.ts", ["test(\"adds an order\", async () => { });"]);
    await write("f2/order.spec.ts", ["test(\"something else\", async () => { });"]);

    const { code, scenarios } = await run("filter", "f1/plain.spec.ts", "f2/order.spec.ts", "--name", "order");

    expect(scenarios.map(s => s.name)).toEqual(["adds an order"]);
    expect(code).toBe(0);
    expect(await main(["run", "f1/plain.spec.ts", "f2/order.spec.ts", "--name", "nothing like it", "--json", "--headless"], { out: () => undefined, err: () => undefined })).toBe(1);
});

test("a file which can't be read, and tests without a turn, are in the results", async () => {
    await write("load/x.spec.ts", ["import \"./helpers\";", "test(\"x\", async () => { });"]);
    expect((await run("load", "load/x.spec.ts")).scenarios[0].error).toContain("./helpers");

    await write("late/x.spec.ts", ["test(\"slow\", async () => { await new Promise(r => setTimeout(r, 60_000)); });", "test(\"late\", async () => { });"]);
    await writeFile(path.join("late", "playwright.config.ts"), "export default { globalTimeout: 3000 };\n");

    const { code, scenarios } = await run("late", "late/x.spec.ts");

    expect(code).not.toBe(0);
    expect(scenarios.map(s => [s.name, s.status])).toContainEqual(["late", "skipped"]);
});

test("what a test types stays out of the results, and tests beside test.only are mentioned", async () => {
    await write("typed/x.spec.ts", [
        "const code = [\"top\", \"value\"].join(\"-\");",
        "test.only(\"signs in\", async ({ page }) => {",
        "    await page.setContent(\"<label>Key<input></label><label>Password<input id='p'></label>\");",
        "    await page.getByLabel(\"Key\").fill(code);",
        "    await page.getByLabel(\"Key\").pressSequentially(code);",
        "    await page.getByLabel(\"Password\").fill(\"written-here\");",
        "    await page.keyboard.insertText(code);",
        "    await page.locator(\"#p\").fill(\"no-telling-word\");",
        "    await page.locator(\"#p\").evaluate(input => input.setAttribute(\"value\", \"in-the-page\"));",
        "    for (const end of [\"\\\\\", \"\\n2\", \"\\\"2\"]) {",
        "        await page.locator(\"#p\").evaluate(input => { (input as HTMLInputElement).disabled = true; });",
        "        await page.locator(\"#p\").fill(code + end, { timeout: 300 }).catch(() => undefined);",
        "    }",
        "    await page.getByLabel(\"Missing\").fill(code, { timeout: 300 });",
        "});",
        "test(\"beside\", async () => { });"
    ]);

    const { scenarios } = await run("typed", "typed/x.spec.ts");
    const files = await Promise.all(["run.json", "report.html"].map(file => readFile(path.join("reports", "typed", file), "utf8")));

    expect(scenarios.map(s => [s.name, s.status])).toEqual([["signs in", "failed"], ["beside", "skipped"]]);
    expect(scenarios[0].steps.some(s => s.text.startsWith("Fill: page.getByLabel(\"Key\")"))).toBe(true);
    expect(scenarios[0].steps.filter(s => s.error?.includes("<input"))).toHaveLength(3);
    expect(files.join("")).not.toMatch(/top-value|written-here|no-telling-word|in-the-page/);
    expect(translateMessage(scenarios[0].error!, "es")).toContain("getByLabel('Missing')");
});
