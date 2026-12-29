import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";

const cli = path.resolve("dist/cli/index.js");

test("own sentences work in a project where nothing was installed", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "d365-steps-"));

    try {
        await writeFile(path.join(folder, "d365-test.config.json"), JSON.stringify({ scenarios: ["."], steps: ["steps.js"] }));
        await writeFile(path.join(folder, "sentences.js"), "require(\"d365-ui-testkit\").defineStep({ id: \"own.wave\", category: \"Own\", description: \"Waves\", patterns: { en: [\"Wave at {name}\"] }, examples: { en: [\"Wave at \\\"Ann\\\"\"] }, run: async () => {} });");
        await writeFile(path.join(folder, "steps.js"), "const { defaultRegistry } = require(\"d365-ui-testkit\"); const before = new Set(defaultRegistry.steps); require(\"./sentences\"); module.exports = defaultRegistry.steps.filter(s => !before.has(s));");
        await writeFile(path.join(folder, "a.d365.md"), "# A\n\n## One\n- Wave at \"Ann\"\n");

        const { stdout } = await promisify(execFile)(process.execPath, [cli, "check"], { cwd: folder });

        expect(stdout).toContain("1 scenario");
    }
    finally {
        await rm(folder, { recursive: true, force: true });
    }
});
