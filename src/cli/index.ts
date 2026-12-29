#!/usr/bin/env node
import { existsSync, FSWatcher, watch } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { defaultRegistry } from "../natural/defaults";
import { consoleReporter, formatSummary, jsonReporter, summarize, writeJUnit } from "../natural/reporters";
import { FeatureResult, isWanted, NaturalRunner, RunListener, ScenarioFilter, ScenarioResult } from "../natural/runner";
import { ScenarioRecorder } from "../natural/recorder";
import { formatFixes, proposeFixes } from "../natural/repair";
import { ReportInfo, writeHtml } from "../natural/htmlReport";
import { selectByTables } from "../natural/selection";
import { Feature, findScenarioFiles, loadFeature, Scenario, ScenarioProblem, validateFeature } from "../natural/scenario";
import { FakeUci, startFakeUci } from "../testing/FakeUci";
import type { UseCase } from "../ai/cases";
import type { BrowserName, XrmUiTest } from "../xrm/XrmUITest";
import { EnsureXrmGetter } from "../xrm/Global";
import { catalogAsMarkdown, catalogAsText } from "../natural/catalog";
import { isStepLanguage, STEP_LANGUAGES, StepLanguage } from "../natural/types";
import { CONFIG_FILE, D365TestConfig, resolveConfig, ResolvedConfig, sessionFileOf } from "./config";
import { formatDescription } from "./describe";
import { runRepl } from "./repl";
import { changeTitle, completeGitignore, newScenarioFile, scenarioFolder } from "./files";
import { waitForSignIn } from "./signIn";
import { loadCustomSteps } from "./customSteps";
import { CODE_FILE, runCodeTests } from "./codeTests";
import { followCommands, RunControl } from "./control";
import { publishTestResults, readWorkItem } from "./azureDevOps";
import { describeFormSuite } from "./requirements";
import { performLogin } from "../xrm/Login";
import { CliSession, openSession, sayApproval } from "./session";
import { openWindow, startUi } from "./ui";

export interface CliIo {
    out: (text: string) => void;
    err: (text: string) => void;
}

const defaultIo: CliIo = { out: text => console.log(text), err: text => console.error(text) };

const packageRoot = path.resolve(__dirname, "..", "..");

const HELP = `d365-test · end-to-end tests for Dynamics 365 in plain language

Usage: d365-test <command> [options]     Without a command, the window opens (see ui)

Commands
  ui [folder]               Do everything in a window: connect, sign in, record, edit and run scenarios
                            (default: this folder if it has a config file, or else d365-tests in your home folder)
  run [files|folders...]    Run scenarios (*.d365.md). Defaults to the "scenarios" folder.
                            Runs tests in code with Playwright Test as well, if you name them: tests/login.spec.ts:12.
                            With --fake they only get the simulated address, but their own playwright.config wins.
  check [files|folders...]  Check scenarios without opening a browser: is every sentence understood?  (--json)
  report [folder]           Make a PDF of the HTML report in this folder
  steps                     List all sentences which are understood  (--lang es, --search text, --json, --markdown)
  describe [table]          Show fields, tabs, subgrids and buttons of a form, with the names to use in scenarios
  login                     Sign in by hand once (also with MFA) and save the session for later runs
                            (--as Salesperson for further test users, see the step "As Salesperson")
  record [file]             Use the app in a browser while the scenario is written  (default: scenarios/recorded.d365.md)
  repl                      Try sentences one by one in an open browser
  init                      Create a config file and an example scenario in this folder  (--lang es)
  demo                      Run the example scenarios against the simulated environment which ships with this package
  fake                      Serve the simulated environment for trying things out  (--port 4173, --lang es)
  generate "<description>"  Let Claude write a scenario from a description  (--table account, --out file, --model name)
                            Instead of a description: --file story.md, --work-item 123 (Azure DevOps),
                            --with-form looks at the form which the description is about, for its real labels,
                            or --from-form --table account for proposing tests of a form
  import <file>             Let Claude write a scenario for each use case of an Excel or CSV file, however it is laid out
                            (--list only shows the use cases, --only TC-1,TC-2 picks some,
                            --without-form guesses the names of fields instead of opening the forms)
  mcp                       Start the MCP server, which lets AI agents write and run scenarios

Options
  --url <url>               Environment to test, e.g. https://contoso.crm4.dynamics.com  (D365_UI_TEST_URL)
  --app <name>              App to open, by name, unique name or id  (D365_UI_TEST_APP)
  --user <name>             User for signing in  (D365_UI_TEST_USERNAME, password only via D365_UI_TEST_PASSWORD)
  --fake                    Use the simulated environment instead of a real one
  --headed                  Show the browser
  --slow-mo <ms>            Slow down every action, for watching
  --browser <name>          chromium (default), firefox or webkit
  --channel <name>          Use an installed browser, e.g. msedge or chrome
  --tags <a,b>              Only run scenarios with one of these tags
  --exclude-tags <a,b>      Skip scenarios with one of these tags
  --name <text>             Only run scenarios whose name contains this text
  --watch                   Keep the browser open and run a file again whenever it is saved
  --propose-fixes           If names were renamed in D365, write a patch for the scenarios to reports/fixes.patch
  --workers <n>             Run files in parallel, each worker has its own browser  (default: 1)
  --html                    Write reports/report.html with a screenshot of each step, one file for sharing
  --video                   Film each scenario, the videos are part of the HTML report
  --trace                   Record a Playwright trace of each scenario. Traces contain the session, do not share them.
  --solution <name>         Only run scenarios which use a table that this solution changes
  --tables <a,b>            Only run scenarios which use one of these tables
  --skip-invalid            Run the other files if sentences of a file are not understood. Its scenarios count as failed
  --update-screenshots      Take the pictures of "The form looks like ..." again
  --publish                 Send the results of scenarios with a tag like @TC123 to the Azure DevOps test plan of the config
  --artifacts <folder>      Folder for screenshots and reports  (default: reports)
  --junit <file>            JUnit report file  (default: reports/junit_d365.xml, --no-junit for none)
  --session <file>          Saved session to use  (default: .auth/d365.json)
  --timeout <ms>            Timeout for navigation  (default: 60000)
  --assert-timeout <ms>     How long checks wait for the expected state  (default: 5000)
  --lang <${STEP_LANGUAGES.join("|")}>    Language of messages and examples
  --config <file>           Config file  (default: ${CONFIG_FILE})
  -h, --help                Show this help
  -v, --version             Show the version

Settings can also live in ${CONFIG_FILE} and in a .env file. Documentation: https://github.com/victorsolaya/d365-ui-testkit`;

const OPTIONS = {
    url: { type: "string" },
    app: { type: "string" },
    user: { type: "string" },
    fake: { type: "boolean" },
    headed: { type: "boolean" },
    headless: { type: "boolean" },
    "slow-mo": { type: "string" },
    browser: { type: "string" },
    channel: { type: "string" },
    tags: { type: "string" },
    "exclude-tags": { type: "string" },
    name: { type: "string" },
    artifacts: { type: "string" },
    junit: { type: "string" },
    "no-junit": { type: "boolean" },
    session: { type: "string" },
    as: { type: "string" },
    timeout: { type: "string" },
    "assert-timeout": { type: "string" },
    lang: { type: "string" },
    config: { type: "string" },
    json: { type: "boolean" },
    markdown: { type: "boolean" },
    search: { type: "string" },
    port: { type: "string" },
    "no-open": { type: "boolean" },
    record: { type: "string" },
    out: { type: "string" },
    model: { type: "string" },
    table: { type: "string" },
    force: { type: "boolean" },
    watch: { type: "boolean" },
    "propose-fixes": { type: "boolean" },
    workers: { type: "string" },
    html: { type: "boolean" },
    trace: { type: "boolean" },
    video: { type: "boolean" },
    live: { type: "boolean" },
    "with-form": { type: "boolean" },
    "without-form": { type: "boolean" },
    list: { type: "boolean" },
    only: { type: "string" },
    solution: { type: "string" },
    tables: { type: "string" },
    "update-screenshots": { type: "boolean" },
    publish: { type: "boolean" },
    file: { type: "string" },
    "work-item": { type: "string" },
    "from-form": { type: "boolean" },
    "skip-invalid": { type: "boolean" },
    help: { type: "boolean", short: "h" },
    version: { type: "boolean", short: "v" }
} as const;

type Flags = ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>["values"];

class UsageError extends Error { }

const toLanguage = (value: string | undefined): StepLanguage | undefined => {
    if (value !== undefined && !isStepLanguage(value)) {
        throw new UsageError(`--lang does not know "${value}". Languages: ${STEP_LANGUAGES.join(", ")}`);
    }

    return value;
};

const toNumber = (value: string | undefined, name: string): number | undefined => {
    if (value === undefined) {
        return undefined;
    }

    const number = Number(value);

    if (!Number.isFinite(number) || number < 0) {
        throw new UsageError(`--${name} needs a number, but got "${value}"`);
    }

    return number;
};

const toList = (value: string | undefined) => value?.split(",").map(v => v.trim()).filter(Boolean);

const configFromFlags = (flags: Flags): ResolvedConfig => {
    if (flags.browser && !["chromium", "firefox", "webkit"].includes(flags.browser)) {
        throw new UsageError(`--browser has to be chromium, firefox or webkit, but got "${flags.browser}"`);
    }

    const fromFlags: D365TestConfig = {
        url: flags.url,
        app: flags.app,
        userName: flags.user,
        browser: flags.browser as BrowserName | undefined,
        channel: flags.channel,
        headless: flags.headed ? false : flags.headless ? true : undefined,
        slowMo: toNumber(flags["slow-mo"], "slow-mo"),
        artifactsDir: flags.artifacts,
        junit: flags["no-junit"] ? false : flags.junit,
        session: flags.session,
        timeout: toNumber(flags.timeout, "timeout"),
        assertTimeout: toNumber(flags["assert-timeout"], "assert-timeout"),
        language: toLanguage(flags.lang)
    };

    return resolveConfig(fromFlags, flags.config);
};

/** @param onError Gets what is wrong with a file which can't be read, and the others are loaded nevertheless */
const loadFeatures = async (paths: Array<string>, onError?: (problem: ScenarioProblem) => void): Promise<Array<Feature>> => {
    const files = await findScenarioFiles(paths);

    if (!files.length) {
        throw new UsageError(`No scenario files (*.d365.md) found in: ${paths.join(", ")}. Create one with "npx d365-test init".`);
    }

    return Promise.all(files.map(file => loadFeature(file, defaultRegistry.isTableStep).catch((e: Error): Feature => {
        if (!onError) {
            throw e;
        }

        onError({ file, line: 1, step: "", message: e.message, suggestions: [] });
        return { name: file, file, description: "", meta: {}, tags: [], background: [], cleanup: [], scenarios: [] };
    })));
};

const formatProblems = (problems: Array<ScenarioProblem>): string => problems.map(problem => {
    const lines = [`${problem.file ?? "scenario"}:${problem.line}  ${problem.message}${problem.step ? `: ${problem.step}` : ""}`];

    if (problem.suggestions.length) {
        lines.push(...problem.suggestions.map(s => `      did you mean: ${s}`));
    }

    return lines.join("\n");
}).join("\n");

const validateAll = (features: Array<Feature>, config: ResolvedConfig) => features.flatMap(feature => validateFeature(feature, defaultRegistry, Object.keys(config.variables ?? {})));

const waitForInterrupt = () => new Promise<void>(resolve => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
});

/** Runs scenario files again when they are saved, until the user stops it */
const watchFiles = async (paths: Array<string>, run: (file: string) => Promise<void>, until: Promise<void>) => {
    const pending = new Map<string, NodeJS.Timeout>();
    let queue = Promise.resolve();

    const watchers: Array<FSWatcher> = paths.map(target => watch(target, { recursive: true }, (_, name) => {
        const file = target.endsWith(".md") ? target : path.join(target, name ?? "");

        if (file.endsWith(".d365.md")) {
            // Editors write a file in several steps
            clearTimeout(pending.get(file));
            pending.set(file, setTimeout(() => { queue = queue.then(() => run(file)); }, 200));
        }
    }));

    await until;
    watchers.forEach(w => w.close());
    pending.forEach(clearTimeout);
    await queue;
};

/** Finds the scenarios at the lines of "scenarios/accounts.d365.md:12". The rows of an outline share a line, so all of them are part of it. */
const scenariosAtLines = (features: Array<Feature>, lines: Array<{ file: string; line: number }>) => {
    const selected = new Map<Feature, Set<Scenario>>();

    for (const { file, line } of lines) {
        const feature = features.find(f => path.resolve(f.file ?? "") === path.resolve(file))!;
        const start = Math.max(0, ...feature.scenarios.map(s => s.line).filter(l => l <= line));
        const found = feature.scenarios.filter(s => s.line === start);

        if (!found.length) {
            throw new UsageError(`There is no scenario at ${file}:${line}`);
        }

        selected.set(feature, new Set([...selected.get(feature) ?? [], ...found]));
    }

    return selected;
};

/** The scenarios of a file with sentences which are not understood count as failed */
const reportBroken = (feature: Feature, problems: Array<ScenarioProblem>, lines: Array<number>, filter: ScenarioFilter, listener: RunListener): FeatureResult => {
    const own = problems.filter(p => p.file === feature.file);
    const error = new Error(`Not run, as sentences of the file have to be corrected:\n${own.map(p => `${p.line}: ${p.message}${p.step ? `: ${p.step}` : ""}`).join("\n")}`);
    const hasOnly = feature.scenarios.some(s => s.tags.includes("@only"));
    const wanted = feature.scenarios.filter(s => (!hasOnly || s.tags.includes("@only")) && (!lines.length || lines.includes(s.line)) && !s.tags.concat(feature.tags).includes("@skip") && isWanted(feature, s, filter));
    // A file without any scenario has to show up as well
    const scenarios = (feature.scenarios.length ? wanted : [{ name: feature.name, line: 1, tags: [], steps: [], cleanup: [] } as Scenario]).map((scenario): ScenarioResult => {
        const result: ScenarioResult = { name: scenario.name, feature: feature.name, file: feature.file, line: scenario.line, tags: [...new Set([...feature.tags, ...scenario.tags])], status: "failed", durationMs: 0, steps: [], error };

        listener.onScenarioStart?.(scenario, feature);
        listener.onScenarioEnd?.(result);
        return result;
    });

    return { name: feature.name, file: feature.file, durationMs: 0, scenarios };
};

const NO_MATCH = "No scenario matched the filters.";

/** Runs scenarios, and tests in code with Playwright Test */
const runCommand = async (paths: Array<string>, flags: Flags, io: CliIo, fake?: boolean, stop?: typeof waitForInterrupt): Promise<number> => {
    const code = paths.filter(p => CODE_FILE.test(p.replace(/:\d+$/, "")));
    const scenarios = paths.filter(p => !code.includes(p));

    if (!code.length) {
        return runScenarios(paths, flags, io, fake, stop);
    }

    const control = flags.live ? followCommands(process.stdin, () => io.out(JSON.stringify({ event: "paused" }))) : undefined;
    let uci: FakeUci | undefined;

    try {
        let isEmpty = !scenarios.length;
        // The filters can match tests in code only
        const ownIo: CliIo = { ...io, err: text => { if (text === NO_MATCH) { isEmpty = true; } else { io.err(text); } } };
        const result = scenarios.length ? await runScenarios(scenarios, flags, ownIo, fake, stop, control) : 0;

        const config = configFromFlags(flags);
        const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
        const anyOf = (tags?: Array<string>) => tags?.length ? `(${tags.map(tag => `@${escaped(tag.replace(/^@/, ""))}(?![\\w-])`).join("|")})` : undefined;
        const tags = anyOf(toList(flags.tags));

        // "Simulated" must never reach the real environment
        uci = fake ?? flags.fake ? await startFakeUci({ language: config.language === "es" ? "es" : "en" }) : undefined;

        const codeResult = await runCodeTests(code, config, {
            json: flags.json,
            video: flags.video,
            simulated: uci?.url,
            grep: [tags && `(?=.*${tags})`, // The name of the file comes before the title
                flags.name && `(?=.*\\.(?:spec|test)\\.[cm]?[jt]sx?\\s.*${escaped(flags.name)})`].filter(Boolean).join("") || undefined,
            grepInvert: anyOf(toList(flags["exclude-tags"])),
            control,
            out: io.out
        });

        if (isEmpty && codeResult === undefined) {
            io.err(NO_MATCH);
            return 1;
        }

        return Math.max(isEmpty ? 0 : result, codeResult ?? 0);
    }
    finally {
        await uci?.close();
        control?.close();
    }
};

const runScenarios = async (paths: Array<string>, flags: Flags, io: CliIo, fake = !!flags.fake, stop = waitForInterrupt, shared?: RunControl): Promise<number> => {
    const config = configFromFlags(flags);
    // Programs read one JSON object per line, everything else would be in their way
    const say = flags.json ? () => undefined : io.out;
    const wanted = paths.map(p => /^(.+\.md):(\d+)$/i.exec(p));

    if (flags.watch && wanted.some(Boolean)) {
        throw new UsageError("--watch runs whole files, as lines change while writing. Leave out the line, or use --name.");
    }

    paths = paths.map((p, i) => wanted[i]?.[1] ?? p);

    const unreadable: Array<ScenarioProblem> = [];
    const all = await loadFeatures(paths.length ? paths : config.scenarios, flags["skip-invalid"] ? problem => unreadable.push(problem) : undefined);
    const problems = [...unreadable, ...validateAll(all.filter(f => !unreadable.some(p => p.file === f.file)), config)];
    const isBroken = (feature: Feature) => problems.some(p => p.file === feature.file);
    const features = flags["skip-invalid"] ? all.filter(f => !isBroken(f)) : all;
    const reporter = jsonReporter({ write: io.out });
    const filter: ScenarioFilter = { tags: toList(flags.tags), excludeTags: toList(flags["exclude-tags"]), name: flags.name };
    // Whoever looks at the result has to see that these are missing
    const notRun = flags["skip-invalid"] ? all.filter(isBroken).map(feature => reportBroken(feature, problems, wanted.flatMap(w => w && path.resolve(w[1]) === path.resolve(feature.file ?? "") ? Number(w[2]) : []), filter, flags.json ? reporter : consoleReporter({ write: io.out }))) : [];

    // Typos are reported before a browser is started, which saves a lot of waiting
    if (problems.length && !flags["skip-invalid"]) {
        io.err(formatProblems(problems));
        io.err(`\n${problems.length} problem(s) found, nothing was run. See "npx d365-test steps" for all sentences.`);
        return 1;
    }

    const info: ReportInfo = { language: config.language, environment: fake ? "" : config.url, app: fake ? undefined : config.app };

    if (!features.length) {
        return finishRun(notRun, info, config, flags, io, say);
    }

    const workers = Math.min(toNumber(flags.workers, "--workers") ?? 1, features.length);

    if (!Number.isInteger(workers) || workers < 1) {
        throw new UsageError("--workers needs a whole number of at least 1");
    }

    // Only the first one signs in, as a code for MFA can't be used twice
    const sessions: Array<CliSession> = [await openSession(config, { fake, skipApp: true })];
    const results: Array<FeatureResult> = [];
    const control = shared ?? (flags.live ? followCommands(process.stdin, () => io.out(JSON.stringify({ event: "paused" }))) : undefined);
    let sentAt = 0;

    try {
        const [session] = sessions;
        const signedIn = workers > 1 && !fake ? await session.xrm.context.storageState({ indexedDB: true }) : undefined;

        const opened = await Promise.allSettled(Array.from({ length: workers - 1 }, () => openSession(config, { fake, skipApp: true, signedIn })));

        // Those which did open have to be closed again, even if another one failed
        sessions.push(...opened.flatMap(o => o.status === "fulfilled" ? o.value : []));

        for (const failed of opened.filter(o => o.status === "rejected")) {
            throw failed.reason;
        }

        let selected: Set<Scenario> | undefined;
        const atLines = scenariosAtLines(features, wanted.flatMap(w => w && features.some(f => path.resolve(f.file ?? "") === path.resolve(w[1])) ? { file: w[1], line: Number(w[2]) } : []));

        if (flags.tables || flags.solution) {
            const { resolveEntity, getSolutionTables } = session.xrm.Metadata;
            const solution = flags.solution ? await getSolutionTables(flags.solution) : { tables: [], others: [] };
            const tables = [...(await Promise.all((toList(flags.tables) ?? []).map(resolveEntity))).map(e => e.logicalName), ...solution.tables];

            // A script or plug-in can change the behaviour of any form
            if (solution.others.length) {
                say(`The solution has ${solution.others.length} component(s) which belong to no table, e.g. "${solution.others[0]}". They can affect any scenario, so all are run.`);
            }
            else {
                say(`Scenarios for the tables: ${tables.join(", ") || "none"}`);
                selected = await selectByTables(features, tables, session.xrm.Metadata);
            }
        }

        // Three pictures per second are enough for following a run
        const sendFrame = (picture: Buffer) => {
            if (Date.now() - sentAt > 330) {
                sentAt = Date.now();
                io.out(JSON.stringify({ event: "frame", image: picture.toString("base64") }));
            }
        };
        const runFeature = async (feature: Feature, { xrm, switchUser, portal } = session) => {
            // Lines of files which run at the same time must not mix
            const lines: Array<string> = [];
            const write = workers > 1 ? (line: string) => { lines.push(line); } : say;
            const runner = new NaturalRunner(xrm, {
                assertTimeout: config.assertTimeout,
                artifactsDir: config.artifactsDir,
                variables: config.variables,
                updateBaselines: flags["update-screenshots"],
                screenshotSteps: flags.html,
                trace: flags.trace,
                video: flags.video,
                onFrame: flags.live && flags.json ? sendFrame : undefined,
                beforeStep: control?.beforeStep,
                switchUser,
                portal,
                listener: flags.json ? reporter : consoleReporter({ write }),
                log: message => write(`      ${message}`)
            });

            if (!feature.meta.app && config.app && !fake) {
                feature.meta.app = config.app;
            }

            const result = await runner.runFeature(feature, { ...filter, select: scenario => !control?.isStopped() && (!selected || selected.has(scenario) || !features.includes(feature)) && (!atLines.has(feature) || atLines.get(feature)!.has(scenario)) });

            if (lines.length) {
                say(lines.join("\n"));
            }

            return result;
        };

        const queue = [...features.entries()];

        await Promise.all(sessions.map(async worker => {
            for (let next = queue.shift(); next; next = queue.shift()) {
                results[next[0]] = await runFeature(next[1], worker);
            }
        }));

        results.push(...notRun);
        // Known once an app was open. The report does without it otherwise.
        info.user = await EnsureXrmGetter(session.xrm.page).then(() => session.xrm.page.evaluate(() => window.oss_FindXrm().Utility.getGlobalContext().userSettings.userName)).catch(() => undefined);

        if (flags.json && info.user) {
            io.out(JSON.stringify({ event: "session", user: info.user }));
        }

        if (flags.watch) {
            say(formatSummary(results));
            say("\nWaiting for changes of the scenario files. Press Ctrl+C to stop.");

            await watchFiles(paths.length ? paths : config.scenarios, async file => {
                try {
                    const [feature] = await loadFeatures([file]);
                    const typos = validateAll([feature], config);

                    if (typos.length) {
                        io.err(`\n${formatProblems(typos)}`);
                        return;
                    }

                    const result = await runFeature(feature);

                    results.splice(0, results.length, ...results.filter(r => path.resolve(r.file ?? "") !== path.resolve(file)), result);
                    say(formatSummary([result]));
                }
                catch (e) {
                    io.err((e as Error).message);
                }
            }, stop());
        }
    }
    finally {
        if (!shared) {
            control?.close();
        }

        await Promise.all(sessions.map(s => s.close()));
    }

    return finishRun(results, info, config, flags, io, say);
};

/** Writes the reports, and tells with the exit code whether everything passed */
const finishRun = async (results: Array<FeatureResult>, info: ReportInfo, config: ResolvedConfig, flags: Flags, io: CliIo, say: (text: string) => void): Promise<number> => {
    say(formatSummary(results));

    if (flags.html) {
        const file = path.join(config.artifactsDir, "report.html");

        await writeHtml(results, file, info);
        say(`HTML report: ${file}`);
    }

    if (config.junit !== false) {
        const file = config.junit ?? path.join(config.artifactsDir, "junit_d365.xml");

        await writeJUnit(results, file);
        say(`JUnit report: ${file}`);
    }

    if (flags["propose-fixes"]) {
        const patch = formatFixes(await proposeFixes(results));

        if (patch) {
            const file = path.join(config.artifactsDir, "fixes.patch");

            await mkdir(config.artifactsDir, { recursive: true });
            await writeFile(file, patch, "utf8");
            say(`\nProposed fixes, nothing was changed. Review them, a missing name can also be a bug of the app:\n\n${patch}\nApply with: git apply --unidiff-zero ${file.replace(/\\/g, "/")}`);
        }
        else {
            say("No fixes to propose.");
        }
    }

    if (flags.publish) {
        const published = await publishTestResults(results.flatMap(r => r.scenarios), config);

        say(published ? `Azure DevOps: results of ${published.testCases} test case(s) published as run ${published.runId}` : "Azure DevOps: nothing to publish, no scenario which ran has the tag of a test case in the plan, e.g. @TC123");
    }

    const summary = summarize(results);

    if (!summary.total) {
        // Nothing to test is fine if the tables decide
        if (flags.tables || flags.solution) {
            say("No scenario uses these tables.");
            return 0;
        }

        io.err(NO_MATCH);
        return 1;
    }

    return summary.failed ? 1 : 0;
};

/** Makes a PDF of the report of a run, for sending it to somebody or attaching it to a document */
const reportCommand = async ([folder]: Array<string>, flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags(flags);
    const report = path.resolve(folder ?? config.artifactsDir, "report.html");

    if (!existsSync(report)) {
        throw new UsageError(`There is no report in ${path.dirname(report)}. Run the scenarios with --html first.`);
    }

    const { XrmUiTest } = await import("../xrm/XrmUITest.js");
    const xrm = new XrmUiTest();

    try {
        // Only Chromium makes PDFs
        const [, , page] = await xrm.launch("chromium", { headless: true, ...(config.channel ? { channel: config.channel } : {}) });

        await page.goto(pathToFileURL(report).href);
        await page.evaluate(async () => {
            document.querySelectorAll("details").forEach(d => { d.open = true; });
            document.querySelectorAll("video").forEach(v => v.remove());
            await Promise.all(Array.from(document.images, image => { image.loading = "eager"; return image.decode().catch(() => undefined); }));
        });

        const file = path.join(path.dirname(report), "report.pdf");

        await page.pdf({ path: file, format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "10mm", right: "10mm" } });
        io.out(`PDF report: ${file}`);
    }
    finally {
        await xrm.close();
    }

    return 0;
};

const checkCommand = async (paths: Array<string>, flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags(flags);
    const features = await loadFeatures(paths.length ? paths : config.scenarios);
    const problems = validateAll(features, config);
    const scenarios = features.reduce((sum, f) => sum + f.scenarios.length, 0);

    if (flags.json) {
        io.out(JSON.stringify({ problems, scenarios: features.flatMap(({ file, scenarios }) => scenarios.map(({ name, line }) => ({ file, line, name }))) }, undefined, 2));
        return problems.length ? 1 : 0;
    }

    if (problems.length) {
        io.err(formatProblems(problems));
        io.err(`\n${problems.length} problem(s) in ${features.length} file(s).`);
        return 1;
    }

    io.out(`✓ ${scenarios} scenario(s) in ${features.length} file(s): every sentence is understood.`);
    return 0;
};

const stepsCommand = (flags: Flags, io: CliIo): number => {
    const config = configFromFlags(flags);

    if (flags.json) {
        io.out(JSON.stringify(Object.fromEntries(STEP_LANGUAGES.map(l => [l, defaultRegistry.catalog(l)])), undefined, 2));
    }
    else if (flags.markdown) {
        io.out(catalogAsMarkdown(defaultRegistry, config.language === "en" ? "es" : config.language));
    }
    else {
        io.out(catalogAsText(defaultRegistry, config.language, flags.search));
    }

    return 0;
};

const EXAMPLE_SCENARIO = {
    en: `# Accounts

A scenario file is plain Markdown. Every second level heading is a scenario, every list item is a step.
Run it with: npx d365-test run

## Create an account @smoke
- Create a new account
- Fill in the form:
  - Account Name: Test {{random}}
  - Main Phone: 555 0100
- Save
- Remember the record as account
- The record is saved
- Account Name is "Test {{random}}"

### Cleanup
- Delete {{account}} via API
`,
    es: `# Cuentas

Un archivo de escenarios es Markdown normal. Cada título de segundo nivel es un escenario y cada elemento de lista es un paso.
Ejecútalo con: npx d365-test run

## Crear una cuenta @smoke
- Crear una nueva cuenta
- Rellenar el formulario:
  - Nombre de cuenta: Prueba {{aleatorio}}
  - Teléfono principal: 555 0100
- Guardar
- Recordar el registro como cuenta
- El registro está guardado
- Nombre de cuenta es "Prueba {{aleatorio}}"

### Limpieza
- Eliminar {{cuenta}} por API
`
};

const ENV_EXAMPLE = `# Copy this file to .env and fill it in. Never commit .env.
D365_UI_TEST_URL=https://yourorg.crm4.dynamics.com
D365_UI_TEST_APP=
# Leave user and password empty if you sign in once with "npx d365-test login"
D365_UI_TEST_USERNAME=
D365_UI_TEST_PASSWORD=
# TOTP secret of the test user, only if MFA is enforced
D365_UI_TEST_MFA_SECRET=
# Set to false for watching the browser
D365_UI_TEST_HEADLESS=true
# Only for "npx d365-test generate", unless you signed in with "ant auth login"
# ANTHROPIC_API_KEY=
`;

const initCommand = async (flags: Flags, io: CliIo): Promise<number> => {
    const language = flags.lang === "es" ? "es" : "en";
    const scenario = path.join("scenarios", language === "es" ? "cuentas.d365.md" : "accounts.d365.md");

    const skill = path.join("skills", "d365-test-writer", "SKILL.md");

    const files: Array<[string, string]> = [
        [CONFIG_FILE, `${JSON.stringify({ url: flags.url ?? "https://yourorg.crm4.dynamics.com", app: flags.app ?? "", language, scenarios: ["scenarios"], artifactsDir: "reports" }, undefined, 4)}\n`],
        [".env.example", ENV_EXAMPLE],
        [scenario, EXAMPLE_SCENARIO[language]],
        // For AI agents: the MCP server which lets them try steps in a browser, and the instructions for writing scenarios.
        // The package is named, as npx would look for one called "d365-test" if it is not installed in the folder.
        [".mcp.json", `${JSON.stringify({ mcpServers: { d365: { command: "npx", args: ["-y", "-p", "d365-ui-testkit", "d365-test", "mcp"] } } }, undefined, 4)}\n`],
        [path.join(".claude", skill), await readFile(path.join(packageRoot, skill), "utf8")]
    ];

    for (const [file, content] of files) {
        if (existsSync(file) && !flags.force) {
            io.out(`  exists   ${file}`);
            continue;
        }

        await mkdir(path.dirname(path.resolve(file)), { recursive: true });
        await writeFile(file, content, "utf8");
        io.out(`  created  ${file}`);
    }

    // Sessions and credentials must never end up in git
    const missing = await completeGitignore();

    if (missing.length) {
        io.out(`  updated  .gitignore (${missing.join(", ")})`);
    }

    io.out(language === "es"
        ? `\nSiguientes pasos:\n  1. Pon la URL de tu entorno en ${CONFIG_FILE}\n  2. npx d365-test login      (inicia sesión una vez, también con MFA)\n  3. npx d365-test run        (ejecuta los escenarios)\n\nSin entorno a mano: npx d365-test demo --lang es\nCon un agente de IA (Claude Code, etc.): pídele en tus palabras qué quieres probar, ya tiene las herramientas (.mcp.json) y las instrucciones (.claude/skills).`
        : `\nNext steps:\n  1. Put the URL of your environment into ${CONFIG_FILE}\n  2. npx d365-test login      (sign in once, also with MFA)\n  3. npx d365-test run        (run the scenarios)\n\nNo environment at hand? Try: npx d365-test demo\nWith an AI agent (Claude Code etc.): tell it in your own words what to test, it has the tools (.mcp.json) and the instructions (.claude/skills).`);

    return 0;
};

const loginCommand = async (flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags({ ...flags, headed: true });

    if (!config.url) {
        throw new UsageError(`No environment configured. Pass --url https://yourorg.crm4.dynamics.com or set "url" in ${CONFIG_FILE}.`);
    }

    const { XrmUiTest } = await import("../xrm/XrmUITest.js");
    const xrm = new XrmUiTest({ timeout: config.timeout });
    let apps: Array<{ id: string; name: string }>;
    const file = flags.as ? sessionFileOf(flags.as, config) : config.session;

    try {
        const [, , page] = await xrm.launch(config.browser, { headless: false, ...(config.channel ? { channel: config.channel } : {}) });

        io.out(`A browser opens ${config.url}. Sign in as ${flags.as ? `the test user "${flags.as}"` : "the test user"}. The session is saved as soon as Dynamics 365 opens, and the window closes by itself.`);
        await page.bringToFront();
        await page.goto(config.url, { waitUntil: "commit", timeout: config.timeout });

        let isSignedIn = false;

        // Further test users have passwords of their own, which are typed by hand
        if (config.userName && config.password && !flags.as) {
            void performLogin({ page, properties: { userName: config.userName, password: config.password, mfaSecret: config.mfaSecret, trustedLoginHosts: config.trustedLoginHosts, staySignedIn: true, onApproval: sayApproval }, crmUrl: config.url, timeout: 10 * 60_000, isAppReady: () => Promise.resolve(isSignedIn || page.isClosed()), log: () => undefined })
                .catch((e: Error) => { if (!isSignedIn && !page.isClosed()) { io.out(`${e.message}\nGo on by hand in the window which opened.`); } });
        }

        try {
            apps = await waitForSignIn(xrm, { url: config.url, file, say: io.out });
        }
        finally {
            isSignedIn = true;
        }
    }
    finally {
        await xrm.close().catch(() => undefined);
    }

    if (flags.json) {
        io.out(JSON.stringify({ event: "apps", apps }));
    }

    io.out(`✓ Session saved to ${file}. ${flags.as ? `Scenarios use it with the step "As ${flags.as}".` : "It is used automatically by \"d365-test run\"."} Keep this file secret, it grants access as this user.`);
    return 0;
};

const fakeCommand = async (flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags(flags);
    const fake = await startFakeUci({ port: toNumber(flags.port, "port") ?? 4173, language: config.language === "es" ? "es" : "en" });

    io.out(`Simulated Dynamics 365 environment is running at ${fake.url}\nPress Ctrl+C to stop.`);

    await waitForInterrupt();
    await fake.close();
    return 0;
};

const uiCommand = async (positionals: Array<string>, flags: Flags, io: CliIo): Promise<number> => {
    const folder = path.resolve(positionals[0] ?? (existsSync(CONFIG_FILE) ? "." : path.join(homedir(), "d365-tests")));

    await mkdir(folder, { recursive: true });
    process.chdir(folder);

    const ui = await startUi({ port: toNumber(flags.port, "port") });

    io.out(`D365 UI Testkit is running for ${folder}\n\n  ${ui.url}\n\nKeep this address to yourself, it can run scenarios as the user who is signed in. Press Ctrl+C to stop.`);

    if (!flags["no-open"]) {
        openWindow(ui.url);
    }

    await waitForInterrupt();
    await ui.close();
    return 0;
};

const recordCommand = async (positionals: Array<string>, flags: Flags, io: CliIo, stop = waitForInterrupt): Promise<number> => {
    const config = configFromFlags({ ...flags, headed: !flags.headless });
    const file = positionals[0] ?? flags.out ?? path.join("scenarios", "recorded.d365.md");

    if (existsSync(file) && !flags.force) {
        throw new UsageError(`${file} exists already. Name another file or replace it with --force.`);
    }

    const session = await openSession(config, { fake: !!flags.fake });

    try {
        await mkdir(path.dirname(path.resolve(file)), { recursive: true });

        // Written after each step, so that nothing is lost whatever happens to the browser
        let writing = Promise.resolve();
        const recorder = new ScenarioRecorder(session.xrm, {
            language: config.language,
            onStep: step => {
                io.out(`- ${step}`);
                writing = writing.then(() => writeFile(file, recorder.toMarkdown(), "utf8"));
            }
        });

        await recorder.start();
        io.out(`Recording to ${file}. Use the app in the browser, close it or press Ctrl+C when you are done.\n`);
        await Promise.race([stop(), new Promise<void>(resolve => session.xrm.page.once("close", () => resolve()))]);
        await recorder.stop();
        await writing;

        // The cleanup can be known only now
        if (recorder.steps.length) {
            await writeFile(file, recorder.toMarkdown(), "utf8");
        }

        io.out(`\n✓ ${recorder.steps.length} step(s) recorded. Give the scenario a name, and replace names of new records by something unique such as {{random}}.`);
    }
    finally {
        await session.close();
    }

    return 0;
};

const replCommand = async (flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags({ ...flags, headed: !flags.headless });
    const session = await openSession(config, { fake: !!flags.fake });

    try {
        const runner = new NaturalRunner(session.xrm, {
            assertTimeout: config.assertTimeout, artifactsDir: config.artifactsDir, variables: config.variables, switchUser: session.switchUser, portal: session.portal, language: config.language, log: message => io.out(message)
        });

        await runRepl(session.xrm, runner, { input: process.stdin, write: io.out, language: config.language });
    }
    finally {
        await session.close();
    }

    return 0;
};

const describeCommand = async (positionals: Array<string>, flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags(flags);
    const table = positionals[0] ?? flags.table;
    const session = await openSession(config, { fake: !!flags.fake });

    try {
        if (table) {
            const info = await session.xrm.Metadata.resolveEntity(table);

            if (flags.record) {
                await session.xrm.Navigation.openRecordByName(info.logicalName, flags.record);
            }
            else {
                await session.xrm.Navigation.openCreateForm(info.logicalName);
            }
        }

        const description = { form: await session.xrm.Form.describe(), buttons: await session.xrm.Button.list() };

        io.out(flags.json ? JSON.stringify(description, undefined, 2) : formatDescription(description));
    }
    finally {
        await session.close();
    }

    return 0;
};

/** Describes the form for new records, with the names which scenarios have to use */
const describeCreateForm = async (xrm: XrmUiTest, table: string): Promise<string> => {
    const info = await xrm.Metadata.resolveEntity(table);

    await xrm.Navigation.openCreateForm(info.logicalName);
    return formatDescription({ form: await xrm.Form.describe(), buttons: await xrm.Button.list() });
};

const generateCommand = async (positionals: Array<string>, flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags(flags);
    let description = [
        positionals.join(" ").trim(),
        flags.file ? (await readFile(flags.file, "utf8")).trim() : undefined,
        flags["work-item"] ? await readWorkItem(flags["work-item"], config) : undefined
    ].filter(Boolean).join("\n\n");

    if (flags["from-form"] && !flags.table) {
        throw new UsageError("--from-form needs the table, e.g. --from-form --table account");
    }

    if (flags.out && existsSync(flags.out)) {
        throw new UsageError(`${flags.out} exists already. Choose another name, or delete it first.`);
    }

    if (!description && !flags["from-form"]) {
        throw new UsageError("Describe what to test, e.g.: d365-test generate \"Create an account, check that the credit limit gets locked when credit hold is set\"");
    }

    const { generateScenario } = await import("../ai/generate.js");
    let formDescription: string | undefined;
    let { table } = flags;

    if (!table && flags["with-form"]) {
        const { splitUseCases } = await import("../ai/cases.js");

        io.out("Claude finds out which form this is about ...");
        table = (await splitUseCases([{ sheet: "", number: 1, cells: { A: description } }], { model: flags.model }).catch(() => []))[0]?.table;
    }

    // Knowing the real labels of the form makes the result a lot better
    if (table) {
        io.out(`Looking at the form of ${table} ...`);

        const session = await openSession(config, { fake: !!flags.fake });

        try {
            formDescription = await describeCreateForm(session.xrm, table);

            if (flags["from-form"]) {
                description = [await describeFormSuite(session.xrm, (await session.xrm.Metadata.resolveEntity(table)).logicalName), description].filter(Boolean).join("\n\n");
            }
        }
        catch (e) {
            // A table which was named has to exist, one which was found out is only an attempt
            if (flags.table) {
                throw e;
            }

            io.err(`The form of ${table} can't be read, its names are guessed: ${(e as Error).message}`);
        }
        finally {
            await session.close();
        }
    }

    if (flags.out) {
        io.out("Claude writes the scenario ...");
    }

    const result = await generateScenario({ description, language: config.language, formDescription, model: flags.model, knownVariables: Object.keys(config.variables ?? {}) });

    if (flags.out) {
        await mkdir(path.dirname(path.resolve(flags.out)), { recursive: true });
        await writeFile(flags.out, result.markdown, { encoding: "utf8", flag: "wx" });
        io.out(`✓ Scenario written to ${flags.out}`);
    }
    else {
        io.out(result.markdown);
    }

    if (result.problems.length) {
        io.err(`\nThe generated scenario still has ${result.problems.length} problem(s), please review:\n${formatProblems(result.problems)}`);
        return 1;
    }

    return 0;
};

/** Reads the use cases of a spreadsheet, or of the file which "import --list --out" wrote */
const readUseCases = async (file: string, flags: Flags, io: CliIo): Promise<Array<UseCase>> => {
    const data = await readFile(file);

    if (/\.json$/i.test(file)) {
        return JSON.parse(data.toString("utf8")) as Array<UseCase>;
    }

    if (!/\.(xlsx|xlsm|xls|csv)$/i.test(file)) {
        throw new UsageError(`${file} is no spreadsheet. Use a file which ends with .xlsx or .csv.`);
    }

    const { readCsv, readWorkbook } = await import("../utils/Table.js");
    const { splitUseCases } = await import("../ai/cases.js");
    const rows = /\.csv$/i.test(file) ? readCsv(data) : readWorkbook(data);

    io.out(`${rows.length} row(s) with text. Claude looks for the use cases ...`);

    return splitUseCases(rows, { model: flags.model, onUnused: unused => io.err(`Claude found no use case in ${unused.length} row(s): ${unused.slice(0, 20).map(r => `${r.sheet ? `${r.sheet} ` : ""}${r.number}`).join(", ")}${unused.length > 20 ? ", ..." : ""}. Look whether something is missing.`) });
};

const importCommand = async (positionals: Array<string>, flags: Flags, io: CliIo): Promise<number> => {
    const config = configFromFlags(flags);
    const [file] = positionals;

    if (!file) {
        throw new UsageError("Name the file with the use cases, e.g.: d365-test import use-cases.xlsx");
    }

    const all = await readUseCases(file, flags, io);
    const only = toList(flags.only)?.map(id => id.toLowerCase());
    const unknown = only?.filter(id => !all.some(c => c.id.toLowerCase() === id)) ?? [];

    if (unknown.length) {
        throw new UsageError(`There is no use case ${unknown.join(", ")}. The file has: ${all.map(c => c.id).join(", ")}`);
    }

    const cases = only ? all.filter(c => only.includes(c.id.toLowerCase())) : all;

    if (flags.list) {
        if (flags.out) {
            await mkdir(path.dirname(path.resolve(flags.out)), { recursive: true });
            await writeFile(flags.out, JSON.stringify(cases, undefined, 2), "utf8");
        }

        io.out(flags.json ? JSON.stringify(cases, undefined, 2) : `${cases.length} use case(s):\n${cases.map(c => `  ${c.id}  ${c.name}${c.table ? `  (${c.table})` : ""}`).join("\n")}`);
        return 0;
    }

    const { generateScenario } = await import("../ai/generate.js");
    const forms = new Map<string, string>();
    const tables = [...new Set(cases.flatMap(c => c.table ?? []))];

    // With the real labels of the forms, the scenarios are a lot better. Each form is looked at once.
    if (tables.length && !flags["without-form"]) {
        const session = await openSession(config, { fake: !!flags.fake });

        try {
            for (const table of tables) {
                try {
                    io.out(`Looking at the form of ${table} ...`);

                    forms.set(table, await describeCreateForm(session.xrm, table));
                }
                catch (e) {
                    io.err(`The form of ${table} can't be read, its names are guessed: ${(e as Error).message}`);
                }
            }
        }
        finally {
            await session.close();
        }
    }

    const folder = flags.out ?? scenarioFolder(config.scenarios);
    const queue = [...cases];
    let bad = 0;

    await mkdir(folder, { recursive: true });
    io.out(`Writing ${cases.length} test(s) ...`);

    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
            const { id, name, table, description } = next;

            try {
                const { markdown, problems } = await generateScenario({ description: `${id} ${name}\n\n${description}`, language: config.language, formDescription: table ? forms.get(table) : undefined, model: flags.model, knownVariables: Object.keys(config.variables ?? {}) });
                const target = newScenarioFile(folder, `${id} ${name}`) ?? path.join(folder, `${id}.d365.md`);

                // The id as a tag of the whole file, so that "--tags" finds the use case
                await writeFile(target, changeTitle(markdown, title => `${title} @${id}`), "utf8");
                bad += problems.length ? 1 : 0;
                io.out(`${problems.length ? "!" : "✓"} ${id} ${name}  → ${target}${problems.length ? `\n${formatProblems(problems)}` : ""}`);
            }
            catch (e) {
                bad++;
                io.err(`✗ ${id} ${name}: ${(e as Error).message}`);
            }
        }
    }));

    io.out(`\n${cases.length - bad} of ${cases.length} test(s) are ready. Read them before you run them, they create and change records.`);
    return bad ? 1 : 0;
};

/**
 * Runs the command line
 *
 * @param argv Arguments without node and script, e.g. ["run", "scenarios", "--headed"]
 * @returns The exit code
 */
export const main = async (argv: Array<string>, io: CliIo = defaultIo): Promise<number> => {
    try {
        let parsed: ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>;

        try {
            parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
        }
        catch (e) {
            throw new UsageError((e as Error).message);
        }

        const { values: flags, positionals } = parsed;
        const [command, ...rest] = positionals;

        if (flags.version) {
            io.out((JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8")) as { version: string }).version);
            return 0;
        }

        // Whoever just types the name wants to see something. Pipelines get the help.
        if (!command && !flags.help && process.stdout.isTTY && io === defaultIo) {
            return await uiCommand([], flags, io);
        }

        if (flags.help || !command || command === "help") {
            io.out(HELP);
            return 0;
        }

        if (["run", "check", "steps", "repl", "generate", "import", "mcp"].includes(command)) {
            loadCustomSteps(resolveConfig({}, flags.config));
        }

        switch (command) {
            case "run": return await runCommand(rest, flags, io);
            case "check": return await checkCommand(rest, flags, io);
            case "report": return await reportCommand(rest, flags, io);
            case "steps": return stepsCommand(flags, io);
            case "record": return await recordCommand(rest, flags, io);
            case "repl": return await replCommand(flags, io);
            case "ui": return await uiCommand(rest, flags, io);
            case "init": return await initCommand(flags, io);
            case "login": return await loginCommand(flags, io);
            case "fake": return await fakeCommand(flags, io);
            case "describe": return await describeCommand(rest, flags, io);
            case "generate": return await generateCommand(rest, flags, io);
            case "demo": {
                const language = flags.lang === "es" ? "es" : "en";

                return await runCommand(rest.length ? rest : [path.join(packageRoot, "examples", "scenarios", language)], { ...flags, lang: language, "no-junit": !flags.junit }, io, true);
            }
            case "import": return await importCommand(rest, flags, io);
            case "mcp": {
                const { serveMcp } = await import("../mcp/server.js");

                await serveMcp();
                return 0;
            }
            default:
                throw new UsageError(`Unknown command "${command}".`);
        }
    }
    catch (e) {
        if (e instanceof UsageError) {
            io.err(`${e.message}\nRun "d365-test --help" for usage.`);
            return 2;
        }

        io.err(e instanceof Error ? e.message : String(e));
        return 1;
    }
};

if (require.main === module) {
    void main(process.argv.slice(2)).then(code => {
        process.exitCode = code;
        // Only if something still runs, e.g. a browser which does not end. Playwright ends its browsers on exit.
        setTimeout(() => process.stdout.write("", () => process.exit(code)), 1000).unref();
    });
}
