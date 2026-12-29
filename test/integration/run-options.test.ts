import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { main } from "../../src/cli";

const root = path.resolve(__dirname, "..", "..");
let folder: string;

const run = async (...argv: Array<string>) => {
    const out: Array<string> = [];
    const err: Array<string> = [];
    const code = await main(["run", ...(argv[0]?.startsWith("scenarios") ? [] : ["scenarios"]), "--fake", "--no-junit", ...argv], { out: text => out.push(text), err: text => err.push(text) });

    return { code, out: out.join("\n"), err: err.join("\n") };
};

beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "d365-options-"));
    process.chdir(folder);
    await mkdir("scenarios");
    await writeFile("scenarios/a.d365.md", "# Accounts\n\n## New account @SALES-12\n- Create a new account\n- Set \"Account Name\" to \"<b>A</b>\"\n");
    await writeFile("scenarios/b.d365.md", "# Contacts\n\n## New contact\n- Create a new contact\n- \"Last Name\" is \"Nobody\"\n");
});

test("runs the scenario at a line and reports to other programs", async () => {
    await writeFile("scenarios/c.d365.md", "# Lists\n\n## First\n- Open the list of accounts\n\n## Second\n- Open the list of contacts\n- The list is empty\n");

    try {
        const { code, out } = await run("scenarios/c.d365.md:7", "--json", "--assert-timeout", "300");
        const events = out.split("\n").map(line => JSON.parse(line) as { event: string; name?: string; line?: number; failedLine?: number; status?: string; error?: string; step?: { line: number; status: string } });

        expect(code).toBe(1);
        expect(events.map(e => e.event)).toEqual(["scenarioStart", "stepStart", "step", "stepStart", "step", "scenarioEnd", "session"]);
        expect(events[0]).toMatchObject({ name: "Second", line: 6 });
        expect(events[4].step).toMatchObject({ line: 8, status: "failed" });
        expect(events[5]).toMatchObject({ line: 6, status: "failed", failedLine: 8 });
        expect(events[5].error).toContain("0 record");
        expect((await run("scenarios/c.d365.md:1")).err).toContain("There is no scenario at scenarios/c.d365.md:1");
        expect((await run("scenarios/c.d365.md:7", "--watch")).code).toBe(2);
    }
    finally {
        await rm("scenarios/c.d365.md");
    }
});

afterAll(async () => {
    process.chdir(root);
    await rm(folder, { recursive: true, force: true });
});

test("runs files in parallel and writes a report with pictures and traces", async () => {
    const { code, out, err } = await run("--workers", "2", "--html", "--trace", "--video", "--assert-timeout", "300");

    expect(err).toBe("");
    expect(code).toBe(1);
    expect(out).toContain("2 scenario(s): 1 passed, 1 failed");
    // The lines of a file stay together, the summary keeps the order of the files
    expect(out).toMatch(/New account[^✗]*✓ Create a new account[^✗]*✓ Set/);

    const report = await readFile("reports/report.html", "utf8");

    expect(report).toContain("1 of 2 scenarios failed");
    expect(report).toContain("&lt;b&gt;A&lt;/b&gt;");
    expect(report).not.toContain("<b>A</b>");
    expect(report.match(/src="data:image\/jpeg;base64,/g)?.length).toBeGreaterThanOrEqual(3);
    expect(report.indexOf("Accounts")).toBeLessThan(report.indexOf("Contacts"));
    expect(await readdir("reports/traces")).toHaveLength(2);
    // A film for each scenario, next to the report. Without ffmpeg it is only told, the scenarios run anyway.
    if (!out.includes("No video") && !err.includes("No video")) {
        expect(await readdir("reports/videos")).toHaveLength(2);
        expect(existsSync(decodeURI(/<video[^>]*src="(videos\/[^"]+)"/.exec(report)![1]).replace(/^/, "reports/"))).toBe(true);
    }

    expect(existsSync(decodeURI(/href="(traces\/[^"]+)"/.exec(report)![1]).replace(/^/, "reports/"))).toBe(true);
});

test("only runs what a solution or a list of tables touches", async () => {
    expect((await run("--solution", "SalesDemo")).out).toContain("1 scenario(s): 1 passed");

    // Scripts can affect everything
    const all = await run("--solution", "ScriptsDemo", "--assert-timeout", "300");

    expect(all.out).toContain("so all are run");
    expect(all.out).toContain("2 scenario(s)");
    expect((await run("--tables", "Accounts")).out).toContain("1 scenario(s): 1 passed");

    const none = await run("--tables", "opportunity");

    expect(none.code).toBe(0);
    expect(none.out).toContain("No scenario uses these tables.");
    expect((await run("--tables", "acount")).err).toContain("Did you mean");
});
