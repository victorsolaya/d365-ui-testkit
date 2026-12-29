import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import * as path from "node:path";
import { createInterface } from "node:readline";
import { isPlaceholder, type ResolvedConfig } from "./config";
import { endTree, type RunControl } from "./control";
import { packageRoot } from "./files";

/** Tests written in code for Playwright Test. It finds the same files by default. */
export const CODE_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/i;

export interface CodeTest {
    line: number;
    name: string;
    tags: Array<string>;
}

/** Set if the password comes from the window. Tests in code get the session, but never this password: any library they use could read it. */
export const SAVED_CREDENTIALS = "D365_UI_TEST_SAVED_CREDENTIALS";

/** Files of the project are named relative to it, as scenario files are */
export const nameInProject = (file: string, folder = process.cwd()): string => {
    const inside = path.relative(folder, file);

    return inside.startsWith("..") || path.isAbsolute(inside) ? path.resolve(file) : inside;
};

/**
 * The tests of a file, without running any of its code: opening a folder must not start anything.
 * ponytail: finds tests which start a line and have a title in quotes, which is how they are written. "playwright test --list" would know all, but runs the files.
 *
 * @returns Nothing if the file belongs to another test runner, e.g. Vitest
 */
export const parseCodeTests = (content: string): Array<CodeTest> | undefined => {
    const isPlaywright = /["'](@playwright\/test|d365-ui-testkit\/playwright)["']/.test(content);

    // Fixtures of a project are often in a file of their own, which exports its own "test"
    if (!isPlaywright && (/["'](vitest|@jest\/globals|node:test|bun:test)["']/.test(content) || !/import\s*\{[^}]*\btest\b[^}]*\}\s*from/.test(content))) {
        return undefined;
    }

    // Lines have to stay where they are
    const code = content.replace(/\r\n?/g, "\n").replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, comment => comment.replace(/[^\n]/g, " "));

    return [...code.matchAll(/^[ \t]*test(?:\.(?:only|skip|fixme|fail))?\(\s*(["'`])((?:\\.|(?!\1)[^\\]){0,300})\1(?=\s*,)/gm)].map(found => {
        const [text, , title] = found;
        const start = found.index + text.indexOf("test");
        const details = /^\s*,\s*\{[^}]*?\btag:\s*(\[[^\]]*\]|"[^"]*"|'[^']*')/.exec(code.slice(found.index + text.length))?.[1] ?? "";

        return {
            line: code.slice(0, start).split("\n").length,
            name: title.replace(/\\(.)/g, "$1"),
            tags: [...new Set(`${title} ${details}`.match(/@[\p{L}\p{N}_-]+/gu) ?? [])]
        };
    });
};

/** Files with tests in code. Scenario files which such a file runs are listed by themselves. */
export const findCodeTests = async (folders: Array<string>): Promise<Array<{ file: string; tests: Array<CodeTest> }>> => {
    const found = new Map<string, Array<CodeTest>>();

    const walk = async (folder: string): Promise<void> => {
        for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
            const file = path.join(folder, entry.name);

            if (entry.isDirectory()) {
                if (!entry.name.startsWith(".") && !["node_modules", "dist", "build", "out"].includes(entry.name)) {
                    await walk(file);
                }
            }
            else if (CODE_FILE.test(entry.name)) {
                const content = await readFile(file, "utf8").catch(() => "");
                const tests = parseCodeTests(content);

                if (tests && (tests.length || !content.includes("defineScenarios("))) {
                    found.set(nameInProject(file), tests);
                }
            }
        }
    };

    for (const folder of folders) {
        await walk(folder);
    }

    return [...found].map(([file, tests]) => ({ file, tests })).sort((a, b) => a.file.localeCompare(b.file));
};

const NOT_RUN = "Playwright did not run this test. Either a test which it depends on failed, another one has test.only, or its playwright.config leaves it out, see testDir, testMatch, testIgnore and grep.";

const keyOf = (file: string, line?: number) => `${process.platform === "win32" ? file.toLowerCase() : file}:${line ?? ""}`;

/** Tests which were asked for and have no result, e.g. as the configuration is broken. Nobody may take that for a success. */
const reportMissing = async (asked: Array<{ file: string; line?: number }>, error: string, out: (line: string) => void) => {
    for (const { file, line } of asked) {
        const tests = parseCodeTests(await readFile(file, "utf8")) ?? [];
        const found = line ? tests.filter(test => test.line === line) : tests;

        for (const test of found.length ? found : [{ line: line ?? 1, name: path.basename(file), tags: [] }]) {
            out(JSON.stringify({ event: "scenarioEnd", file, ...test, feature: "", isCode: true, environment: "", status: "failed", durationMs: 0, error }));
        }
    }
};

/** Tests of files which ran, but without them, e.g. as another one has test.only. The code can also decide that by itself, so it is no failure. */
const reportLeftOut = async (files: Array<string>, ran: Set<string>, out: (line: string) => void) => {
    for (const file of files) {
        for (const test of (parseCodeTests(await readFile(file, "utf8")) ?? []).filter(({ line }) => !ran.has(keyOf(file, line)))) {
            out(JSON.stringify({ event: "scenarioEnd", file, ...test, feature: "", isCode: true, environment: "", status: "skipped", durationMs: 0, notes: [NOT_RUN] }));
        }
    }
};

const CONFIG_NAMES = ["ts", "js", "mts", "mjs", "cts", "cjs"].map(extension => `playwright.config.${extension}`);

const findConfig = (folder: string): string | undefined => {
    const found = CONFIG_NAMES.map(name => path.join(folder, name)).find(file => existsSync(file));

    return found ?? (path.dirname(folder) === folder ? undefined : findConfig(path.dirname(folder)));
};

const findPlaywright = (folder: string): string | undefined => {
    try {
        return path.join(path.dirname(createRequire(path.join(folder, "from.js")).resolve("@playwright/test/package.json")), "cli.js");
    }
    catch {
        return undefined;
    }
};

const ownConfig = async (testDir: string, config: ResolvedConfig, video: boolean): Promise<string> => {
    const file = path.resolve(config.artifactsDir, "playwright.config.cjs");
    const channel = config.channel ?? process.env.D365_UI_TEST_BROWSER_CHANNEL;

    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `module.exports = ${JSON.stringify({
        testDir,
        outputDir: path.resolve(config.artifactsDir, "test-results"),
        timeout: 300_000,
        use: {
            baseURL: isPlaceholder(config.url) ? undefined : config.url,
            screenshot: "on",
            video: video ? "on" : "off",
            viewport: config.viewport,
            ...(existsSync(config.session) ? { storageState: path.resolve(config.session) } : {}),
            ...(channel ? { channel } : {}),
            ...(process.env.D365_UI_TEST_BROWSER_PATH ? { launchOptions: { executablePath: process.env.D365_UI_TEST_BROWSER_PATH } } : {})
        }
    }, undefined, 4)};\n`, "utf8");

    return file;
};

export interface CodeRunOptions {
    /** One JSON object per line, as the window reads it */
    json?: boolean;
    video?: boolean;
    /** Address of the simulated environment. The real one and its session are kept away from the tests then. */
    simulated?: string;
    /** Regular expressions for the titles, see --grep and --grep-invert of Playwright */
    grep?: string;
    grepInvert?: string;
    control?: RunControl;
    out: (line: string) => void;
}

/**
 * Runs tests in code with the Playwright and the configuration of their own project. Without any, those of the testkit are used.
 *
 * @param targets Files, with the line of a test if only that one is wanted: tests/login.spec.ts:12
 * @returns The exit code, or nothing if the filters left out every test
 */
export const runCodeTests = async (targets: Array<string>, config: ResolvedConfig, { json, video = false, simulated, grep, grepInvert, control, out }: CodeRunOptions): Promise<number | undefined> => {
    if (simulated) {
        config = { ...config, url: simulated, app: "", session: "" };
    }

    const groups = new Map<string, { settings?: string; targets: Array<string>; asked: Array<{ file: string; line?: number }> }>();

    for (const target of targets) {
        const [, file, line = ""] = /^(.*?)(:\d+)?$/.exec(target)!;
        const settings = findConfig(path.dirname(path.resolve(file)));
        const folder = settings ? path.dirname(settings) : path.dirname(path.resolve(file));
        const group = groups.get(folder) ?? { settings, targets: [], asked: [] };

        if (!existsSync(file)) {
            throw new Error(`'${file}' does not exist`);
        }

        // Playwright takes it as a pattern
        group.targets.push(`${path.resolve(file).replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}${line}`);
        group.asked.push({ file: nameInProject(path.resolve(file)), line: line ? Number(line.slice(1)) : undefined });
        groups.set(folder, group);
    }

    let result: number | undefined;

    for (const [folder, { settings, targets, asked }] of groups) {
        if (control?.isStopped()) {
            return 1;
        }

        const own = findPlaywright(packageRoot);
        const cli = findPlaywright(folder) ?? own;

        if (!cli) {
            throw new Error(`Playwright Test is missing for the tests in ${folder}. Run there: npm install -D @playwright/test`);
        }

        // Without a node_modules folder, the tests can still import what the testkit brings along
        const modules = [process.env.NODE_PATH, ...(cli === own ? [path.resolve(own, "..", "..", ".."), path.dirname(packageRoot)] : [])].filter(Boolean).join(path.delimiter);
        // ponytail: with tests of several projects in one run, the report of Playwright is the one of the last. The results have all.
        const report = path.resolve(config.artifactsDir, "playwright-report");
        const args = [cli, "test", ...targets, `--config=${settings ?? await ownConfig(folder, config, video)}`, ...(config.headless ? [] : ["--headed"]),
            ...(grep ? [`--grep=${grep}`] : []), ...(grepInvert ? [`--grep-invert=${grepInvert}`] : []),
            // One after the other, as somebody follows them
            ...(json ? ["--workers=1", `--reporter=${path.join(__dirname, "..", "playwright", `reporter${path.extname(__filename)}`)},html`] : [])];
        const env = {
            ...process.env,
            ...(process.env[SAVED_CREDENTIALS] ? { D365_UI_TEST_PASSWORD: undefined, D365_UI_TEST_MFA_SECRET: undefined } : {}),
            ...(simulated ? { ...Object.fromEntries(Object.keys(process.env).filter(name => name.startsWith("D365_UI_TEST_") && !name.startsWith("D365_UI_TEST_BROWSER")).map(name => [name, undefined])), D365_UI_TEST_URL: simulated, D365_UI_TEST_SIMULATED: simulated } : {}),
            NODE_PATH: modules,
            PLAYWRIGHT_HTML_OUTPUT_DIR: report,
            PLAYWRIGHT_HTML_REPORT: report,
            PLAYWRIGHT_HTML_OPEN: "never",
            D365_UI_TEST_PROJECT: process.cwd(),
            D365_UI_TEST_ARTIFACTS: path.resolve(config.artifactsDir),
            // For the fixtures of the testkit, and for configurations which read them
            ...(!simulated && !isPlaceholder(config.url) && !process.env.D365_UI_TEST_URL ? { D365_UI_TEST_URL: config.url } : {}),
            ...(!simulated && config.app && !process.env.D365_UI_TEST_APP ? { D365_UI_TEST_APP: config.app } : {}),
            ...(existsSync(config.session) ? { D365_UI_TEST_SESSION: path.resolve(config.session) } : {})
        };

        const ran = new Set<string>();
        const said: Array<string> = [];
        const code = await new Promise<number>((resolve, reject) => {
            const child = spawn(process.execPath, args, { cwd: folder, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
            const watch = setInterval(() => {
                if (control?.isStopped()) {
                    clearInterval(watch);

                    endTree(child);
                }
            }, 200);

            for (const input of [child.stdout, child.stderr]) {
                createInterface({ input }).on("line", line => {
                    if (/^\{"event":"scenario(Start|End)"/.test(line)) {
                        const { file, line: at } = JSON.parse(line) as { file: string; line: number };

                        ran.add(keyOf(file)).add(keyOf(file, at));
                    }
                    // The reason comes first, and what follows is where it happened
                    else if (said.length < 30 && line.trim() && !/^(\s+at |\{"event":|node:internal)/.test(line)) {
                        said.push(line);
                    }

                    out(line);
                });
            }
            child.once("error", reject);
            child.once("close", exitCode => {
                clearInterval(watch);
                resolve(exitCode ?? 1);
            });
        });

        // eslint-disable-next-line no-control-regex
        const reason = said.join("\n").replace(/\u001b\[[0-9;]*m/g, "");
        // It says so as well after a file which can't be read, which is the reason then. The configuration can write something before.
        const lines = reason.split("\n");
        const at = lines.findIndex(line => /^(Error: )?No tests found/.test(line));
        const isEmpty = at >= 0 && !lines.slice(0, at).some(line => /^\w*Error\b/.test(line));

        // The tests of another project can match
        if (isEmpty && (grep || grepInvert)) {
            continue;
        }

        // Tests which a function in another file defines have no line of their own
        const isWrapped = (file: string) => ran.has(keyOf(file, 1));
        const missing = json && !grep && !grepInvert && !control?.isStopped() ? asked.filter(({ file, line }) => !ran.has(keyOf(file, line)) && !isWrapped(file)) : [];

        if (missing.length) {
            await reportMissing(missing, ran.size || !reason || isEmpty ? NOT_RUN : reason, out);
            result = 1;
        }

        if (json && !grep && !grepInvert && !control?.isStopped()) {
            await reportLeftOut([...new Set(asked.filter(({ file, line }) => !line && ran.has(keyOf(file)) && !isWrapped(file)).map(({ file }) => file))], ran, out);
        }

        // Everything of it was copied
        if (json && !settings) {
            await rm(path.resolve(config.artifactsDir, "test-results"), { recursive: true, force: true });
        }

        result = Math.max(result ?? 0, code);
    }

    return result;
};
