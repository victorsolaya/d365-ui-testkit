import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { expect, test } from "vitest";
import { findCodeTests, parseCodeTests } from "../../src/cli/codeTests";

test("finds the tests of a file without running it", () => {
    const tests = parseCodeTests(`import { test, expect } from "@playwright/test";
/*
test("in a comment", () => {});
*/
// test("switched off", () => {});
test.describe("Group", () => {
    test('it\\'s "quoted" @smoke', async ({ page }) => { });
    test.skip("later", { tag: ["@slow", "@ui"] }, async () => { });
    test.beforeEach(async () => { test.skip(true, "a reason"); });
    test(
        \`with \${name}\`,
        async () => { await test.step("no test", async () => { }); });
});
const glob = "**/*.ts";
test("last", async () => { });
`);

    expect(tests).toEqual([
        { line: 7, name: "it's \"quoted\" @smoke", tags: ["@smoke"] },
        { line: 8, name: "later", tags: ["@slow", "@ui"] },
        { line: 10, name: "with ${name}", tags: [] },
        { line: 15, name: "last", tags: [] }
    ]);
});

test("leaves the tests of other test runners alone", () => {
    expect(parseCodeTests("import { test } from \"vitest\";\ntest(\"a\", () => {});")).toBeUndefined();
    expect(parseCodeTests("test(\"globals of Jest\", () => {});")).toBeUndefined();
    expect(parseCodeTests("import { expect, test } from \"./fixtures\";\ntest(\"a\", () => {});")).toHaveLength(1);
});

test("looks into folders, but not into packages and builds", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "d365-code-"));
    const content = "import { test } from \"@playwright/test\";\ntest(\"a\", async () => {});\n";

    try {
        for (const name of ["tests/a.spec.ts", "tests/b.test.js", "tests/helper.ts", "node_modules/x/c.spec.ts", "dist/d.spec.ts", ".cache/e.spec.ts"]) {
            await mkdir(path.join(folder, path.dirname(name)), { recursive: true });
            await writeFile(path.join(folder, name), content);
        }

        // Its scenarios are listed by themselves
        await writeFile(path.join(folder, "tests/scenarios.spec.ts"), "import { defineScenarios } from \"d365-ui-testkit/playwright\";\ndefineScenarios(\"scenarios\");\n");

        expect((await findCodeTests([folder])).map(f => path.relative(folder, f.file).replace(/\\/g, "/"))).toEqual(["tests/a.spec.ts", "tests/b.test.js"]);
    }
    finally {
        await rm(folder, { recursive: true, force: true });
    }
});
