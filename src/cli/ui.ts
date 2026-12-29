import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as path from "node:path";
import { createInterface } from "node:readline";
import { chromium } from "playwright";
import { findClaudeCode } from "../ai/claudeCode";
import { CATEGORY_ORDER, CATEGORY_TITLES } from "../natural/catalog";
import { defaultRegistry } from "../natural/defaults";
import { FixProposal, proposeFixes } from "../natural/repair";
import { Feature, findScenarioFiles, loadFeature, parseFeature, SCENARIO_EXTENSION, validateFeature } from "../natural/scenario";
import type { StepLanguage } from "../natural/types";
import { translateMessage } from "../utils/Messages";
import type { FormDescription } from "../xrm/Form";
import type { UseCase } from "../ai/cases";
import { isPlaceholder, CONFIG_FILE, readConfigFile, D365TestConfig, resolveConfig, ResolvedConfig } from "./config";
import { canSaveCredentials, credentialsAsEnv, deleteCredentials, hasCredentials, isRefused, refuseCredentials, savedUser, saveCredentials } from "./credentials";
import { loadCustomSteps } from "./customSteps";
import { CODE_FILE, findCodeTests, SAVED_CREDENTIALS } from "./codeTests";
import { endTree } from "./control";
import { changeTitle, completeGitignore, newScenarioFile, packageRoot, scenarioFolder } from "./files";
import { collectRun, isGreen, listRuns, readRun, renameInRuns, StoredRun } from "./results";
import { PASSWORD_REFUSED } from "../xrm/Login";


/**
 * Runs d365-test with these arguments in the working directory and resolves with its exit code
 *
 * @param onStart Gets a function which sends commands to a run, see control.ts
 */
export type Execute = (args: Array<string>, onLine: (line: string) => void, signal: AbortSignal, onStart?: (send: (command: string) => void) => void) => Promise<number>;

export interface UiOptions {
    /** A free port is chosen if left out */
    port?: number;
    /** How commands are run. A process of its own by default, so that they can be stopped at any time. */
    execute?: Execute;
    /** Opens a file or an address with the program of the system */
    open?: (target: string) => void;
    /** Lets the user choose a folder. Without it, folders can only be typed. */
    pickFolder?: (current: string) => Promise<string | undefined>;
    /** Works in another folder from now on. Only programs which can start again offer this. */
    changeProject?: (folder?: string) => Promise<void>;
    /** Variables for the processes which run commands */
    env?: NodeJS.ProcessEnv;
}

export interface UiServer {
    /** Address with the token which the page needs. Whoever knows it can run scenarios as the signed in user. */
    url: string;
    close: () => Promise<void>;
}

/** A message for the user, everything else is a bug */
class RequestError extends Error {
    constructor(message: string, readonly status = 400) {
        super(message);
    }
}

const edgePath = () => process.platform === "win32"
    ? [process.env["ProgramFiles(x86)"], process.env.ProgramFiles].filter(Boolean).map(p => path.join(p!, "Microsoft", "Edge", "Application", "msedge.exe")).find(p => existsSync(p))
    : undefined;

const chromePath = () => process.platform === "win32"
    ? [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean).map(p => path.join(p!, "Google", "Chrome", "Application", "chrome.exe")).find(p => existsSync(p))
    : undefined;

const spawnNode = (args: Array<string>, env: NodeJS.ProcessEnv, onLine: (line: string) => void, signal: AbortSignal, onStart?: (send: (command: string) => void) => void) => new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, args, { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });

    // The command can be over before it reads anything
    child.stdin.on("error", () => undefined);
    onStart?.(command => child.stdin.write(`${command}\n`));

    createInterface({ input: child.stdout }).on("line", onLine);
    createInterface({ input: child.stderr }).on("line", onLine);
    const end = () => endTree(child);

    signal.addEventListener("abort", end);

    if (signal.aborted) {
        end();
    }

    child.once("error", reject);
    child.once("close", code => {
        signal.removeEventListener("abort", end);
        resolve(code ?? 1);
    });
});

/** @param env Without the variables of the .env file, as each command reads the current file itself */
const COMMANDS_WITH_BROWSER = ["run", "login", "record", "generate", "import", "describe"];

const executeInProcess = (env: NodeJS.ProcessEnv): Execute => async (args, onLine, signal, onStart) => {
    const { browser, channel } = resolveConfig();
    const needsBrowser = [...COMMANDS_WITH_BROWSER, "report"].includes(args[0]) && !args.includes("--list") && browser === "chromium" && !channel && !process.env.D365_UI_TEST_BROWSER_CHANNEL && !process.env.D365_UI_TEST_BROWSER_PATH;
    // Edge closes itself once Dynamics 365 accepts a work account in a new profile, so it is only used if there is nothing else
    const needsDownload = needsBrowser && !chromePath() && !existsSync(chromium.executablePath());
    const download = (name: string) => spawnNode([path.join(path.dirname(require.resolve("playwright/package.json")), "cli.js"), "install", name], env, onLine, signal);
    let own = needsBrowser && chromePath() ? "chrome" : undefined;

    if (needsDownload && await download("chromium")) {
        if (!edgePath()) {
            return 1;
        }

        own = "msedge";
    }

    // Does nothing if it is installed already
    if (args.includes("--video")) {
        const code = await download("ffmpeg");

        if (code) {
            return code;
        }
    }

    // What is set by the .env file or the system comes first
    const secrets = COMMANDS_WITH_BROWSER.includes(args[0]) && !args.includes("--fake") && !process.env.D365_UI_TEST_PASSWORD ? { ...await credentialsAsEnv(resolveConfig()), [SAVED_CREDENTIALS]: "1" } : {};

    return spawnNode([path.join(packageRoot, "dist", "cli", "index.js"), ...args], { ...env, ...secrets, ...(own ? { D365_UI_TEST_BROWSER_CHANNEL: own } : {}) }, onLine, signal, onStart);
};

/** Takes any address copied from the browser, and also the app if the address contains it */
export const parseEnvironmentUrl = (text: string): { url: string; app?: string } => {
    const trimmed = text.trim();
    let url: URL;

    try {
        url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    }
    catch {
        throw new RequestError(`"${trimmed}" is not an address. Copy it from the browser, e.g. https://yourorg.crm4.dynamics.com`);
    }

    if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname)) {
        throw new RequestError("The address has to start with https://");
    }

    return { url: url.origin, app: url.searchParams.get("appid") ?? undefined };
};

/** The report of Playwright Test for tests in code */
const CODE_REPORT = path.join("playwright-report", "index.html");

const listFiles = (config: ResolvedConfig) => findScenarioFiles(config.scenarios.filter(p => existsSync(p)));

const describeFile = async (file: string, config: ResolvedConfig) => {
    try {
        const feature = await loadFeature(file, defaultRegistry.isTableStep);
        // The rows of an outline share a line and run together
        const scenarios = [...new Set(feature.scenarios.map(s => s.line))].map(line => {
            const rows = feature.scenarios.filter(s => s.line === line);

            return { line, name: rows[0].outline ?? rows[0].name, names: rows.map(r => r.name), tags: [...new Set([...feature.tags, ...rows[0].tags])] };
        });

        return { file, name: feature.name, scenarios, problems: validateFeature(feature, defaultRegistry, Object.keys(config.variables ?? {})) };
    }
    catch (e) {
        return { file, name: file, scenarios: [], problems: [{ line: 1, step: "", message: (e as Error).message, suggestions: [] }] };
    }
};

const codeFolders = ({ codeTests }: ResolvedConfig) => codeTests ?? ["."];

const listCode = async (config: ResolvedConfig) => (await findCodeTests(codeFolders(config))).map(({ file, tests }) => ({
    file, name: path.basename(file), isCode: true, problems: [], scenarios: tests.map(({ line, name, tags }) => ({ line, name, names: [name], tags }))
}));

/** Folders of other projects whose tests are shown as well */
const loadedFolders = (config: ResolvedConfig) => [...new Set([...config.scenarios, ...codeFolders(config)].filter(f => path.isAbsolute(f)))];

/** The project which a folder belongs to, if it is another one. Its tests need its environment and its own sentences. */
const projectOf = (folder: string): string | undefined => {
    if (existsSync(path.join(folder, CONFIG_FILE))) {
        return path.relative(folder, process.cwd()) ? folder : undefined;
    }

    return path.dirname(folder) === folder ? undefined : projectOf(path.dirname(folder));
};

/** Shows the tests of another folder, which stay where they are */
const loadFolder = async (wanted: unknown) => {
    const text = typeof wanted === "string" ? wanted.trim().replace(/^"(.*)"$/, "$1") : "";
    const folder = path.resolve(text);

    if (!text || !statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
        throw new RequestError(`The folder "${text}" does not exist`);
    }

    const config = resolveConfig();
    const [scenarios, code] = [await findScenarioFiles([folder]), await findCodeTests([folder])];

    if (!scenarios.length && !code.length) {
        throw new RequestError(`There are no tests in ${folder}. Tests are files with a name like login.spec.ts, for Playwright, or login.d365.md`);
    }

    const project = scenarios.length ? projectOf(folder) : undefined;

    if (project) {
        throw new RequestError(`${project} is a project of its own, with its own environment and sentences. Open it as a project: with "Open another project" in the settings of the program, or with "d365-test ui" in that folder.`, 409);
    }

    await changeConfig({
        ...(scenarios.length ? { scenarios: [...new Set([...config.scenarios, folder])] } : {}),
        ...(code.length ? { codeTests: [...new Set([...codeFolders(config), folder])] } : {})
    });
};

const unloadFolder = async (folder: string | null) => {
    const config = resolveConfig();

    if (!folder || !loadedFolders(config).includes(folder)) {
        throw new RequestError("This folder is not shown any more", 404);
    }

    await changeConfig({ scenarios: config.scenarios.filter(f => f !== folder), codeTests: codeFolders(config).filter(f => f !== folder) });
};

/** The apps which "login" found. They are kept next to the session, as both belong to the environment. */
const appsFile = ({ session }: ResolvedConfig) => session.replace(/(\.json)?$/i, ".apps.json");

const readApps = async (config: ResolvedConfig): Promise<Array<{ id: string; name: string }>> => {
    try {
        return JSON.parse(await readFile(appsFile(config), "utf8"));
    }
    catch {
        return [];
    }
};

/** What was read about forms, by table. It is kept next to the session as well, as opening a form takes a while. */
const formsFile = ({ session }: ResolvedConfig, fake?: boolean) => fake ? undefined : session.replace(/(\.json)?$/i, ".forms.json");

const simulatedForms: Record<string, FormNames> = {};

const readForms = async (config: ResolvedConfig, fake?: boolean): Promise<Record<string, FormNames>> => {
    const file = formsFile(config, fake);

    return file ? readFile(file, "utf8").then(text => JSON.parse(text) as Record<string, FormNames>, () => ({})) : simulatedForms;
};

/** Names of a form which can be used in sentences */
export interface FormNames {
    fields: Array<{ name: string; label: string; type: string; required: boolean; options: Array<string> }>;
    tabs: Array<string>;
    sections: Array<string>;
    subgrids: Array<string>;
    buttons: Array<string>;
}

const toFormNames = ({ form, buttons }: { form: FormDescription; buttons: Array<{ label?: string }> }): FormNames => {
    const labelOf = (attribute: string) => form.controls.find(c => c.attribute === attribute && c.label)?.label ?? attribute;
    const names = (values: Array<string | undefined>) => [...new Set(values.map(v => v?.trim()).filter((v): v is string => !!v))];

    return {
        fields: form.attributes.map(({ name, type, requiredLevel, options }) => ({ name, label: labelOf(name), type, required: requiredLevel === "required", options: (options ?? []).map(o => o.text).filter(Boolean) })),
        tabs: names(form.tabs.map(t => t.label ?? t.name)),
        sections: names(form.tabs.flatMap(t => t.sections.map(s => s.label ?? s.name))),
        subgrids: names(form.controls.filter(c => c.type === "subgrid").map(c => c.label ?? c.name)),
        buttons: names(buttons.map(b => b.label))
    };
};

/** Where Claude is asked: with the credentials of the environment, or with the installed Claude Code */
const findAi = () => process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || existsSync(path.join(homedir(), ".config", "anthropic")) ? "api" : findClaudeCode() ? "claude-code" : undefined;

/** Sessions of environments are named like their host, those of further test users like the user */
const listSessions = ({ session, users }: ResolvedConfig) => {
    const folder = path.dirname(session);
    const names = (existsSync(folder) ? readdirSync(folder) : []).filter(name => /\.json$/i.test(name) && !/\.(apps|forms)\.json$/i.test(name) && path.join(folder, name) !== path.normalize(session)).map(name => name.slice(0, -5));

    return {
        environments: names.filter(name => name.includes(".")).map(host => `https://${host}`),
        users: [...new Set([...Object.keys(users ?? {}), ...names.filter(name => !name.includes(".") && name !== "d365")])]
    };
};

const summarizeRun = (run: StoredRun) => {
    const { id, environment, durationMs, scenarios } = run;
    const count = (status: string) => scenarios.filter(s => s.status === status).length;

    return { id, environment, durationMs, isGreen: isGreen(run), isStopped: !!run.stopped, passed: count("passed"), failed: count("failed"), stopped: count("stopped"), names: scenarios.slice(0, 3).map(s => s.name), total: scenarios.length };
};

/** The latest runs, and how each scenario ended when it ran last, by environment. What works in the simulated one can fail in the real one. */
const readHistory = async ({ artifactsDir }: ResolvedConfig) => {
    const ids = await listRuns(artifactsDir);
    const outcomes: Record<string, Record<string, { status: string; run: string; name?: string }>> = {};
    const runs = await Promise.all(ids.slice(0, 50).map(async id => ({ id, run: await readRun(artifactsDir, id) })));

    for (const { id, run } of runs) {
        const own: typeof outcomes[string] = {};
        const known = outcomes[run?.environment ?? ""] ??= {};
        // Tests in code decide themselves where they run
        const code = outcomes.code ??= {};

        for (const { file, name, line, status, isCode } of run?.scenarios ?? []) {
            // Several tests in code can have the same title, or one which is put together when they run
            const key = `${file}:${isCode ? line : name}`;

            if (status !== "skipped" && own[key]?.status !== "failed") {
                own[key] = { status, run: id, ...(isCode ? { name } : {}) };
            }
        }

        for (const [key, outcome] of Object.entries(own)) {
            (outcome.name === undefined ? known : code)[key] ??= outcome;
        }
    }

    return { runs: runs.map(({ id, run }) => run ? summarizeRun(run) : { id }), outcomes };
};

/** Whoever works on the testkit has to see that it is not the published one which is open */
const getVersion = async () => `${(JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8")) as { version: string }).version}${existsSync(path.join(packageRoot, ".git")) ? " (local)" : ""}`;

const getState = async (options: UiOptions) => {
    let stepsProblem: string | undefined;
    const config = resolveConfig();

    try {
        loadCustomSteps(config);
    }
    catch (e) {
        stepsProblem = (e as Error).message;
    }

    return {
        folder: process.cwd(),
        version: await getVersion(),
        ...await readHistory(config),
        initialized: existsSync(CONFIG_FILE),
        url: isPlaceholder(config.url) ? undefined : config.url,
        app: config.app || undefined,
        apps: await readApps(config),
        language: existsSync(CONFIG_FILE) ? config.language : undefined,
        signedIn: statSync(config.session, { throwIfNoEntry: false })?.mtime.toISOString(),
        hasPassword: !!config.userName && !!config.password || await hasCredentials(config),
        savedUser: await savedUser(config),
        passwordRefused: await isRefused(config),
        canSaveCredentials,
        ...listSessions(config),
        ai: findAi(),
        canPickFolder: !!options.pickFolder,
        canChangeProject: !!options.changeProject,
        settings: { artifactsDir: path.resolve(config.artifactsDir), closeHints: !!config.closeHints, timeout: config.timeout / 1000, portalUrl: config.portalUrl ?? "", variables: Object.fromEntries(Object.entries(config.variables ?? {}).filter(([, value]) => typeof value !== "object")), steps: config.steps ?? [] },
        stepsProblem,
        loaded: loadedFolders(config),
        files: [...await Promise.all((await listFiles(config)).map(file => describeFile(file, config))), ...await listCode(config)]
    };
};

/** Without a session, tests can be written but not run */
const canOpenForms = async (config: ResolvedConfig, fake?: boolean) => !!fake || (!isPlaceholder(config.url) && (existsSync(config.session) || await hasCredentials(config) || (!!config.userName && !!config.password)));

/** Only tests can be read, written and run through the page */
const knownFile = async (file: unknown, withCode = false): Promise<string> => {
    const config = resolveConfig();
    const found = [...await listFiles(config), ...(withCode ? (await listCode(config)).map(c => c.file) : [])].find(f => f === file);

    if (!found) {
        throw new RequestError(`There is no test file "${String(file)}"`, 404);
    }

    return found;
};

const knownRun = async ({ artifactsDir }: ResolvedConfig, id: unknown): Promise<string> => {
    const found = (await listRuns(artifactsDir)).find(r => r === id);

    if (!found) {
        throw new RequestError("This run does not exist any more", 404);
    }

    return found;
};

const changeConfig = (changes: D365TestConfig) => writeFile(CONFIG_FILE, `${JSON.stringify({ ...readConfigFile(CONFIG_FILE), ...changes }, undefined, 4)}\n`, "utf8");

/** Creates a file with a scenario which can be run right away, as a start */
const createFile = async (name: unknown): Promise<string> => {
    const title = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
    const folder = scenarioFolder(resolveConfig().scenarios);
    const file = newScenarioFile(folder, title);

    if (!file) {
        throw new RequestError("Give the test a name");
    }

    await mkdir(folder, { recursive: true });
    await writeFile(file, `# ${title}\n\n## ${title}\n${resolveConfig().language === "es" ? "- Abrir la lista de cuentas\n- Crear una nueva cuenta" : "- Open the list of accounts\n- Create a new account"}\n`, "utf8");

    return file;
};

const setUp = async ({ url: address, language, app }: { url?: string; language?: string; app?: string }, execute: Execute) => {
    const environment = address?.trim() ? parseEnvironmentUrl(address) : undefined;
    const fixed = process.env.D365_UI_TEST_URL;

    if (environment && fixed && new URL(fixed).origin !== environment.url) {
        throw new RequestError(`The environment is set to ${fixed} by the variable D365_UI_TEST_URL, probably in the .env file. Change it there and start again.`);
    }

    if (!existsSync(CONFIG_FILE)) {
        const lines: Array<string> = [];

        if (await execute(["init", "--lang", language === "es" ? "es" : "en"], line => lines.push(line), new AbortController().signal)) {
            throw new RequestError(lines.join("\n"), 500);
        }
    }

    if (language === "es" || language === "en" || app) {
        await changeConfig({ ...(language === "es" || language === "en" ? { language } : {}), ...(app ? { app: String(app) } : {}) });
    }

    if (environment) {
        const config = readConfigFile(CONFIG_FILE);
        // Another environment has other apps, and needs a session of its own
        const changes = config.url === environment.url ? {} : { app: "", session: `.auth/${new URL(environment.url).hostname}.json` };

        await changeConfig({ ...changes, url: environment.url, ...(environment.app ? { app: environment.app } : {}) });
        await completeGitignore();
    }
};

/** Changes the name of a test, of its file and of its title. The tags of the title stay. */
const renameFile = async (file: string, name: unknown, keep: boolean): Promise<string> => {
    const title = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
    const target = newScenarioFile(path.dirname(file), title);

    if (!target) {
        throw new RequestError("Give the test a name");
    }

    const content = await readFile(file, "utf8");

    await writeFile(target, changeTitle(content, line => `# ${[title, ...line.match(/(?<=\s)@[^\s@]+/g) ?? []].join(" ")}`), "utf8");

    if (!keep) {
        await rm(file);
        await renameInRuns(resolveConfig().artifactsDir, file, target);
    }

    return target;
};

/** Tests are put aside, so that a wrong click does no harm */
const deleteFile = async (file: string) => {
    const target = path.join(".deleted", `${stampOf(new Date())}-${path.basename(file)}`);

    await completeGitignore();
    await mkdir(".deleted", { recursive: true });
    await rename(file, target);
};

const stampOf = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace("T", "_").replace(/:/g, "-");

const saveSettings = async (settings: Record<string, unknown>) => {
    const changes: D365TestConfig = {};
    const { artifactsDir, closeHints, timeout, portalUrl, variables } = settings;

    if (typeof artifactsDir === "string" && artifactsDir.trim() && path.resolve(artifactsDir.trim()) !== path.resolve(resolveConfig().artifactsDir)) {
        const folder = path.resolve(artifactsDir.trim());

        await mkdir(folder, { recursive: true }).catch((e: Error) => { throw new RequestError(`The folder ${folder} can't be used: ${e.message}`); });
        changes.artifactsDir = folder;
    }

    if (typeof closeHints === "boolean") {
        changes.closeHints = closeHints;
    }

    if (timeout !== undefined) {
        if (typeof timeout !== "number" || !(timeout >= 5 && timeout <= 600)) {
            throw new RequestError("The time to wait has to be between 5 and 600 seconds");
        }

        changes.timeout = timeout * 1000;
    }

    if (typeof portalUrl === "string") {
        changes.portalUrl = portalUrl.trim() ? parseEnvironmentUrl(portalUrl).url : undefined;
    }

    if (variables && typeof variables === "object") {
        const entries = Object.entries(variables).map(([name, value]) => [name.trim(), value] as const).filter(([name]) => name);
        const wrong = entries.find(([name]) => !/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(name));

        if (wrong) {
            throw new RequestError(`"${wrong[0]}" can't be the name of a variable. Use letters and numbers without spaces.`);
        }

        // Lists and objects can only be edited in the file
        const others = Object.entries(readConfigFile(CONFIG_FILE).variables ?? {}).filter(([, value]) => typeof value === "object");

        changes.variables = Object.fromEntries([...others, ...entries]);
    }

    await changeConfig(changes);
};

/** Corrections for names which a run did not find */
const findFixes = async (config: ResolvedConfig, id: string): Promise<Array<FixProposal>> => {
    const run = await readRun(config.artifactsDir, id);
    const files = await listFiles(config);

    return proposeFixes((run?.scenarios ?? []).filter(s => s.status === "failed" && s.file && files.includes(s.file)).map(s => ({
        name: s.feature,
        file: s.file,
        durationMs: 0,
        scenarios: [{ ...s, status: "failed" as const, steps: [], error: undefined, failedStep: { text: "", line: s.failedLine, phase: "scenario" as const, status: "failed" as const, durationMs: 0, error: new Error(s.error) } }]
    })));
};

const applyFix = async ({ file, lines }: FixProposal) => {
    const content = (await readFile(file, "utf8")).split("\n");

    lines.forEach(({ line, after }) => { content[line - 1] = after.trimEnd() + (content[line - 1].endsWith("\r") ? "\r" : ""); });
    await writeFile(file, content.join("\n"), "utf8");
};

const USE_CASES = "use-cases";

type Translate = <T>(value: T) => T;

/** Puts the messages of an answer into the language of the page. What users wrote themselves stays as it is. */
const translator = ({ headers }: http.IncomingMessage): Translate => {
    // The page does not know its language before the first answer
    let language = headers["x-language"] as StepLanguage | undefined;

    try {
        language ||= resolveConfig().language;
    }
    catch {
        // The config file can't be read, which is the message to be shown
    }

    const isMessage = (key: string) => ["error", "message", "messages", "notes", "stepsProblem", "text"].includes(key);
    const walk = (value: unknown, key = ""): unknown => typeof value === "string" ? isMessage(key) ? translateMessage(value, language) : value
        : Array.isArray(value) ? value.map(v => walk(v, key))
            : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "settings" ? v : walk(v, "phase" in value && k === "text" ? "" : k)]))
                : value;

    return <T>(value: T) => walk(value) as T;
};

/** The parts of an example which are to be replaced, e.g. the field and the value */
const slotsOf = (example: string): Array<{ name: string; source: string; text: string }> => Object.entries(defaultRegistry.match(example, resolveConfig().language)?.args ?? {})
    // Constants of a pattern are not part of the sentence
    .filter(([, { quoted, source }]) => !quoted || /^["'“«]/.test(source))
    .map(([name, { source, text }]) => ({ name, source, text }))
    .filter(({ source }) => example.includes(source))
    .sort((x, y) => example.indexOf(x.source) - example.indexOf(y.source));

const NEW_RECORD = ["navigation.newRecord", "navigation.quickCreate", "subgrid.newRecord"];
const DELETES = ["data.cleanup", "data.delete", "record.delete"];

/** What can be run, but is probably not what somebody wants: records which stay, and names which can't be told apart in the results */
const findHints = ({ scenarios, background, cleanup, meta }: Feature): Array<{ kind: "keepsRecords" | "sameName"; line: number }> => [...new Map(scenarios.map(s => [s.line, s])).values()].flatMap(scenario => {
    const { line, name } = scenario;
    const ids = [...background, ...scenario.steps, ...scenario.cleanup, ...cleanup].map(s => defaultRegistry.match(s.text, meta.language)?.step.id ?? "");
    const isCreating = ids.includes("data.create") || ids.includes("record.save") && ids.some(id => NEW_RECORD.includes(id));

    return [
        ...(isCreating && !ids.some(id => DELETES.includes(id)) ? [{ kind: "keepsRecords" as const, line }] : []),
        ...(scenarios.some(s => s.name === name && s.line < line) ? [{ kind: "sameName" as const, line }] : [])
    ];
});

/** Files with use cases were uploaded before, so only their name is accepted */
const useCaseFile = (name: unknown): string => {
    const file = path.join(USE_CASES, path.basename(String(name)));

    if (!/\.(xlsx|xlsm|xls|csv)$/i.test(file) || !existsSync(file)) {
        throw new RequestError(`There is no file "${String(name)}" with use cases. Choose it again.`, 404);
    }

    return file;
};

interface Job {
    kind?: "run" | "login" | "record" | "generate" | "change" | "cases" | "import" | "describe" | "pdf";
    /** What to test, in the words of the user */
    description?: string;
    /** Table whose form is looked at, for using its names */
    table?: string;
    /** Ids of the use cases to write tests for */
    only?: Array<string>;
    video?: boolean;
    file?: string;
    line?: number;
    /** Several scenarios to run */
    targets?: Array<{ file: string; line?: number }>;
    /** Content of the editor, which may not be saved yet */
    content?: string;
    /** Id of a run */
    run?: string;
    /** Milliseconds between the actions of the browser */
    slowMo?: number;
    /** For runs: takes the pictures for comparing again */
    acceptLook?: boolean;
    /** Name of a further test user */
    user?: string;
    /** Tests for the rules of the form: required fields, options, saving */
    fromForm?: boolean;
    fake?: boolean;
    watch?: boolean;
}

const toArguments = async ({ kind, file, line, fake, watch, video, description, table, only, targets, slowMo, acceptLook, user, content, run, fromForm }: Job): Promise<Array<string>> => {
    const environment = fake ? ["--fake"] : [];
    const config = resolveConfig();
    const { scenarios, artifactsDir } = config;

    switch (kind) {
        case "login": {
            const name = user?.trim();

            if (name && !/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) {
                throw new RequestError("The name of a user can only have letters, numbers and spaces");
            }

            return ["login", "--json", ...(name ? [`--as=${name}`] : [])];
        }
        case "describe": {
            if (!table?.trim()) {
                throw new RequestError("Name the table, e.g. account");
            }

            return ["describe", `--table=${table.trim()}`, "--json", ...environment];
        }
        case "pdf": return ["report", path.join(artifactsDir, await knownRun(config, run))];
        case "record": {
            const folder = scenarioFolder(scenarios);
            let number = 1;

            while (existsSync(path.join(folder, `recorded-${number}${SCENARIO_EXTENSION}`))) {
                number++;
            }

            return ["record", path.join(folder, `recorded-${number}${SCENARIO_EXTENSION}`), ...environment];
        }
        case "run": {
            const wanted = targets ?? (file === undefined ? [] : [{ file, line }]);
            const target = await Promise.all(wanted.map(async t => `${await knownFile(t.file, true)}${Number.isInteger(t.line) ? `:${t.line}` : ""}`));

            return ["run", ...target, "--json", "--html", // A folder for each run, so that evidence is not overwritten
                "--artifacts", path.join(artifactsDir, stampOf(new Date())), "--live", "--skip-invalid", ...(video ? ["--video"] : []), ...(acceptLook ? ["--update-screenshots"] : []), watch ? "--headed" : "--headless", ...(slowMo ? ["--slow-mo", String(Math.min(5000, Math.max(0, Math.trunc(slowMo))))] : []), ...environment];
        }
        case "generate": {
            const text = typeof description === "string" ? description.trim() : "";
            const form = fromForm ? table?.trim() : undefined;

            if (fromForm && (!form || !await canOpenForms(config, fake))) {
                throw new RequestError(form ? "Sign in first, so that the form can be read" : "Name the table of the form, e.g. account");
            }

            const target = newScenarioFile(scenarioFolder(scenarios), text.split(/\s+/).slice(0, 8).join(" ") || form || "");

            if (!target) {
                throw new RequestError("Describe what to test");
            }

            // As a file, so that nothing of the text is taken for an option
            const request = path.join(tmpdir(), `d365-request-${randomBytes(8).toString("hex")}.md`);

            await writeFile(request, text, "utf8");

            return ["generate", `--file=${request}`, `--out=${target}`, ...(!await canOpenForms(config, fake) ? [] : [table?.trim() ? `--table=${table.trim()}` : "--with-form"]), ...(form ? ["--from-form"] : []), ...environment];
        }
        case "change": {
            const wish = typeof description === "string" ? description.trim() : "";

            if (!wish || typeof content !== "string") {
                throw new RequestError("Describe what to change");
            }

            const request = path.join(tmpdir(), `d365-request-${randomBytes(8).toString("hex")}.md`);

            await writeFile(request, `Change this existing scenario file and answer with the complete file. Keep whatever is not affected as it is, including names, tags and front matter. Never remove or weaken a check because it failed, as that can be a bug of the app.\n\n<file>\n${content}\n</file>\n\nWhat to change:\n${wish}`, "utf8");

            // The answer is only a proposal, nothing of the project is written
            return ["generate", `--file=${request}`, `--out=${request.replace(/\.md$/, SCENARIO_EXTENSION)}`, ...(table?.trim() && await canOpenForms(config, fake) ? [`--table=${table.trim()}`] : []), ...environment];
        }
        case "cases": {
            const source = useCaseFile(file);

            return ["import", source, "--list", `--out=${source}.json`];
        }
        case "import": {
            if (!Array.isArray(only) || !only.length) {
                throw new RequestError("Choose at least one use case");
            }

            return ["import", `${useCaseFile(file)}.json`, `--only=${only.join(",")}`, ...(await canOpenForms(config, fake) ? [] : ["--without-form"]), ...environment];
        }
        default: throw new RequestError(`Unknown job "${String(kind)}"`);
    }
};

const readRaw = async (request: http.IncomingMessage, limit: number): Promise<Buffer> => {
    const chunks: Array<Buffer> = [];
    let size = 0;

    for await (const chunk of request as AsyncIterable<Buffer>) {
        size += chunk.length;

        if (size > limit) {
            throw new RequestError("The file is too large", 413);
        }

        chunks.push(chunk);
    }

    return Buffer.concat(chunks);
};

const readBody = async (request: http.IncomingMessage): Promise<any> => {
    const body = await readRaw(request, 1 << 20);

    try {
        return JSON.parse(body.toString("utf8"));
    }
    catch {
        throw new RequestError("The request is no JSON");
    }
};

/**
 * Serves the page of "d365-test ui" for the working directory
 */
export const startUi = async (options: UiOptions = {}): Promise<UiServer> => {
    const execute = options.execute ?? executeInProcess({ ...process.env, ...options.env });
    const token = randomBytes(24).toString("base64url");
    let running: AbortController | undefined;
    let control: ((command: string) => void) | undefined;
    // A command which came before the run could take it
    let waiting: string | undefined;
    let finished: Promise<void> = Promise.resolve();
    const show = options.open ?? openWithSystem;

    const keepApps = async (line: string) => {
        const { apps } = JSON.parse(line) as { apps: Array<{ id: string; name: string }> };
        const config = resolveConfig();

        await mkdir(path.dirname(appsFile(config)), { recursive: true });
        await writeFile(appsFile(config), JSON.stringify(apps), "utf8");

        if (!config.app && apps.length === 1) {
            await changeConfig({ app: apps[0].id });
        }
    };

    const send = (response: http.ServerResponse, status: number, body: string | Buffer, type = "application/json") => {
        response.writeHead(status, {
            "Content-Type": `${type}; charset=utf-8`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        });
        response.end(body);
    };

    const runJob = async (job: Job, response: http.ServerResponse, translate: Translate) => {
        if (running) {
            throw new RequestError("Something is running already. Wait for it or stop it first.", 409);
        }

        const controller = running = new AbortController();
        let finish = () => { };

        finished = new Promise(resolve => { finish = resolve; });

        try {
            const args = await toArguments(job);
            const config = resolveConfig();
            const collected = job.kind === "run" ? collectRun(args[args.indexOf("--artifacts") + 1], { environment: job.fake ? undefined : config.url, app: job.fake ? undefined : config.app }, config.language) : undefined;
            const lines: Array<string> = [];
            const messages: Array<string> = [];
            let isStopped = false;
            let keeping: Promise<void> | undefined;
            let refusing: Promise<void> | undefined;
            const write = (event: object) => response.write(`${JSON.stringify(translate(event))}\n`);

            // The page stops a job by closing the connection. A run still cleans up what it created.
            response.once("close", () => {
                isStopped = true;

                if (collected && control) {
                    control("stop");
                }
                else {
                    controller.abort();
                }
            });
            controller.signal.addEventListener("abort", () => { isStopped = true; });
            response.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });

            if (collected) {
                write({ event: "run", id: path.basename(args[args.indexOf("--artifacts") + 1]) });
            }

            try {
                let isInCode = !!job.targets?.length && job.targets.every(({ file }) => CODE_FILE.test(file));
                const code = await execute(args, line => {
                    // Tests in code run last, and never get the saved password. What they say about theirs does not matter.
                    isInCode ||= line.startsWith("{\"event\":\"scenario") && line.includes("\"isCode\":true");

                    // Sending it again could lock the account
                    if (!isInCode && line.includes(PASSWORD_REFUSED) && !process.env.D365_UI_TEST_PASSWORD) {
                        refusing = refuseCredentials(config);
                    }

                    if (job.kind === "describe") {
                        if (line.startsWith("Approve the sign in")) {
                            write({ event: "log", text: line });
                            return;
                        }

                        lines.push(line);
                        return;
                    }

                    if (line.startsWith("{\"event\":\"apps\"")) {
                        keeping = keepApps(line);
                        return;
                    }

                    // Reports of a run are JSON already, everything else is text for the user
                    if (line.startsWith("{\"event\":")) {
                        if (line.startsWith("{\"event\":\"frame\"")) {
                            response.write(`${line}\n`);
                            return;
                        }

                        collected?.add(line);
                        write(JSON.parse(line) as object);
                    }
                    else if (line.trim()) {
                        messages.push(line);
                        write({ event: "log", text: line });
                    }
                }, controller.signal, sendCommand => {
                    control = command => {
                        isStopped ||= command === "stop";
                        sendCommand(command);
                    };

                    if (waiting) {
                        control(waiting);
                    }
                });

                await keeping;
                await refusing;

                if (job.kind === "describe") {
                    if (code) {
                        lines.forEach(text => write({ event: "log", text }));
                    }
                    else {
                        // Messages of the browser installation can come first
                        const form = toFormNames(JSON.parse(lines.slice(lines.indexOf("{")).join("\n")));
                        const forms = { ...await readForms(config, job.fake), [job.table!.trim().toLowerCase()]: form };
                        const file = formsFile(config, job.fake);

                        if (file) {
                            await mkdir(path.dirname(file), { recursive: true });
                            await writeFile(file, JSON.stringify(forms), "utf8");
                        }
                        else {
                            Object.assign(simulatedForms, forms);
                        }
                    }
                }

                if (job.kind === "change") {
                    const answer = args[2].slice("--out=".length);

                    if (existsSync(answer)) {
                        write({ event: "proposal", content: await readFile(answer, "utf8") });
                        await rm(answer);
                    }
                }

                await collected?.save({ code, stopped: isStopped, ...(code ? { messages: messages.slice(-20) } : {}) });
                write({ event: "end", code });
            }
            catch (e) {
                await collected?.save({ code: 1, stopped: isStopped, messages: [...messages.slice(-20), (e as Error).message] }).catch(() => undefined);
                write({ event: "log", text: (e as Error).message });
                write({ event: "end", code: 1 });
            }

            response.end();

            if (args[0] === "generate") {
                await rm(args[1].slice("--file=".length), { force: true });
            }
        }
        finally {
            running = control = waiting = undefined;
            finish();
        }
    };

    const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
        const tell = translator(request);
        const answerState = async () => send(response, 200, JSON.stringify(tell(await getState(options))));
        const url = new URL(request.url ?? "/", "http://127.0.0.1");
        const route = `${request.method} ${url.pathname}`;

        // Other websites must not reach this server under a name of their own
        if (request.headers.host !== `127.0.0.1:${(server.address() as AddressInfo).port}`) {
            throw new RequestError("Forbidden", 403);
        }

        if (route === "GET /") {
            send(response, 200, await readFile(path.join(packageRoot, "ui", "index.html")), "text/html");
            return;
        }

        const asset = /^GET \/(app\.js|texts\.js|app\.css)$/.exec(route)?.[1];

        if (asset) {
            send(response, 200, await readFile(path.join(packageRoot, "ui", asset)), asset.endsWith(".css") ? "text/css" : "text/javascript");
            return;
        }

        if (request.headers["x-token"] !== token) {
            throw new RequestError("Open the address which \"d365-test ui\" printed, this one is not valid any more.", 403);
        }

        switch (route) {
            case "GET /api/state":
                await answerState();
                return;
            case "POST /api/setup":
                await setUp(await readBody(request), execute);
                await answerState();
                return;
            case "GET /api/file":
                send(response, 200, JSON.stringify({ content: await readFile(await knownFile(url.searchParams.get("file"), true), "utf8") }));
                return;
            case "POST /api/file": {
                const file = await createFile((await readBody(request)).name);

                send(response, 200, JSON.stringify({ file }));
                return;
            }
            case "GET /api/steps": {
                const { language } = resolveConfig();

                send(response, 200, JSON.stringify(defaultRegistry.catalog(language)
                    .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category))
                    .map(({ id, category, description, examples, needsTable }) => ({ id, category: CATEGORY_TITLES[category][language], description, needsTable, examples }))));
                return;
            }
            // Which sentence a step is, and which parts of it can be replaced
            case "POST /api/match": {
                const text = String((await readBody(request)).text);
                const found = defaultRegistry.match(text, resolveConfig().language)?.step;

                send(response, 200, JSON.stringify(found ? { id: found.id, needsTable: defaultRegistry.isTableStep(text), slots: slotsOf(text) } : {}));
                return;
            }
            case "PUT /api/file": {
                const { file, content, before } = await readBody(request) as { file?: string; content?: unknown; before?: unknown };

                if (typeof content !== "string") {
                    throw new RequestError("The content is missing");
                }

                const target = await knownFile(file, true);
                const withoutReturns = (text: string) => text.replace(/\r\n?/g, "\n");

                const current = await readFile(target, "utf8");

                if (typeof before === "string" && withoutReturns(current) !== withoutReturns(before)) {
                    throw new RequestError("Another program changed this test since it was opened", 409);
                }

                // The page only knows \n, and a tool like git would show every line as changed
                await writeFile(target, current.includes("\r\n") ? withoutReturns(content).replace(/\n/g, "\r\n") : content, "utf8");
                await answerState();
                return;
            }
            case "POST /api/file/rename":
            case "POST /api/file/copy": {
                const { file, name } = await readBody(request);

                send(response, 200, JSON.stringify({ file: await renameFile(await knownFile(file), name, url.pathname.endsWith("copy")) }));
                return;
            }
            case "DELETE /api/file":
                await deleteFile(await knownFile(url.searchParams.get("file")));
                send(response, 200, "{}");
                return;
            case "POST /api/check": {
                const { content } = await readBody(request);
                const config = resolveConfig();
                const feature = parseFeature(String(content), undefined, defaultRegistry.isTableStep);

                send(response, 200, JSON.stringify({ problems: tell(validateFeature(feature, defaultRegistry, Object.keys(config.variables ?? {}))), hints: findHints(feature) }));
                return;
            }
            case "GET /api/forms":
                send(response, 200, JSON.stringify(await readForms(resolveConfig(), url.searchParams.get("fake") === "true")));
                return;
            case "POST /api/settings":
                await saveSettings(await readBody(request));
                await answerState();
                return;
            case "POST /api/credentials": {
                const { userName, password, mfaSecret } = await readBody(request) as Record<string, unknown>;
                const config = resolveConfig();

                if (isPlaceholder(config.url)) {
                    throw new RequestError("Save the address of your environment first, as the password belongs to it");
                }

                if (typeof userName !== "string" || !userName.trim() || typeof password !== "string" || !password) {
                    throw new RequestError("Enter the user and the password");
                }

                const key = typeof mfaSecret === "string" ? mfaSecret.replace(/\s/g, "") : "";

                if (key && !/^[A-Z2-7]{16,}=*$/i.test(key)) {
                    throw new RequestError("This is not the key of an authenticator app. It has at least 16 letters and numbers. The 6 digits which the app shows are not the key.");
                }

                await completeGitignore();
                await saveCredentials(config, { userName: userName.trim(), password, ...(key ? { mfaSecret: key } : {}) });
                await answerState();
                return;
            }
            case "DELETE /api/credentials":
                await deleteCredentials(resolveConfig());
                await answerState();
                return;
            case "POST /api/folder": {
                const folder = await options.pickFolder?.(path.resolve(resolveConfig().artifactsDir));

                send(response, 200, JSON.stringify({ folder }));
                return;
            }
            case "POST /api/tests": {
                const { folder } = await readBody(request);

                await loadFolder(folder);
                await answerState();
                return;
            }
            case "DELETE /api/tests":
                await unloadFolder(url.searchParams.get("folder"));
                await answerState();
                return;
            case "POST /api/project": {
                if (running) {
                    throw new RequestError("Something is running already. Wait for it or stop it first.", 409);
                }

                const { folder } = await readBody(request);

                await options.changeProject?.(typeof folder === "string" ? projectOf(path.resolve(folder)) : undefined);
                send(response, 200, "{}");
                return;
            }
            case "POST /api/control": {
                const { command } = await readBody(request);

                if (command === "kill") {
                    running?.abort();
                }
                else if (["pause", "continue", "next", "stop"].includes(command) && running) {
                    if (control) {
                        control(command);
                    }
                    else {
                        waiting = command;
                    }
                }
                else {
                    throw new RequestError("There is no run which can be controlled", 409);
                }

                send(response, 200, "{}");
                return;
            }
            case "GET /api/run":
            {
                const { artifactsDir } = resolveConfig();
                const id = await knownRun(resolveConfig(), url.searchParams.get("id"));

                send(response, 200, JSON.stringify(tell({ ...await readRun(artifactsDir, id), hasReport: existsSync(path.join(artifactsDir, id, "report.html")), hasCodeReport: existsSync(path.join(artifactsDir, id, CODE_REPORT)) })));
                return;
            }
            case "DELETE /api/run": {
                const config = resolveConfig();

                await rm(path.join(config.artifactsDir, await knownRun(config, url.searchParams.get("id"))), { recursive: true, force: true });
                await answerState();
                return;
            }
            case "GET /api/media": {
                const config = resolveConfig();
                const folder = path.resolve(config.artifactsDir, await knownRun(config, url.searchParams.get("run")));
                const file = path.resolve(folder, url.searchParams.get("file") ?? "");
                const type = { ".jpg": "image/jpeg", ".png": "image/png", ".webm": "video/webm" }[path.extname(file).toLowerCase()];

                if (!type || !file.startsWith(folder + path.sep) || !existsSync(file)) {
                    throw new RequestError("This file does not exist any more", 404);
                }

                send(response, 200, await readFile(file), type);
                return;
            }
            case "GET /api/fixes": {
                const config = resolveConfig();

                send(response, 200, JSON.stringify(await findFixes(config, await knownRun(config, url.searchParams.get("id")))));
                return;
            }
            case "POST /api/fixes": {
                const { id, file, wanted } = await readBody(request);
                const config = resolveConfig();
                // Found again, as the file may have been changed in the meantime
                const fix = (await findFixes(config, await knownRun(config, id))).find(f => f.file === file && f.wanted === wanted);

                if (!fix) {
                    throw new RequestError("This correction does not fit any more", 409);
                }

                await applyFix(fix);
                await answerState();
                return;
            }
            case "POST /api/report": {
                const { id, what } = await readBody(request);
                const config = resolveConfig();
                const folder = path.resolve(config.artifactsDir, ...(id === undefined ? [] : [await knownRun(config, id)]));
                const target = { report: path.join(folder, "report.html"), code: path.join(folder, CODE_REPORT), pdf: path.join(folder, "report.pdf"), table: path.join(folder, "results.xlsx"), folder }[String(what)];

                if (!target || !existsSync(target)) {
                    throw new RequestError("This does not exist any more", 404);
                }

                // The programs of the user, as the videos are files next to the report
                show(target);
                send(response, 200, "{}");
                return;
            }
            case "POST /api/upload": {
                const name = path.basename(url.searchParams.get("name") ?? "").replace(/[^\p{L}\p{N} ._()-]+/gu, "_");

                if (!/\.(xlsx|xlsm|xls|csv)$/i.test(name)) {
                    throw new RequestError("Choose an Excel file (.xlsx) or a CSV file");
                }

                const content = await readRaw(request, 20 << 20);

                await completeGitignore();
                await mkdir(USE_CASES, { recursive: true });
                await writeFile(path.join(USE_CASES, name), content);
                send(response, 200, JSON.stringify({ file: name }));
                return;
            }
            case "GET /api/cases": {
                const cases = JSON.parse(await readFile(`${useCaseFile(url.searchParams.get("file"))}.json`, "utf8")) as Array<UseCase>;

                send(response, 200, JSON.stringify(cases));
                return;
            }
            case "POST /api/job":
                await runJob(await readBody(request) as Job, response, tell);
                return;
            default:
                throw new RequestError("Not found", 404);
        }
    };

    const server = http.createServer((request, response) => {
        handle(request, response).catch((e: unknown) => {
            if (response.headersSent) {
                response.end();
                return;
            }

            send(response, e instanceof RequestError ? e.status : 500, JSON.stringify(translator(request)({ error: (e as Error).message })));
        });
    });

    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(options.port ?? 0, "127.0.0.1", resolve);
    });

    return {
        // What follows the # is never sent, so the token does not end up in logs
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/#${token}`,
        close: async () => {
            // A run gets some time to delete the records it created
            if (control) {
                control("stop");
                await Promise.race([finished, new Promise(resolve => { setTimeout(resolve, 120_000).unref(); })]);
            }

            running?.abort();
            await new Promise<void>((resolve, reject) => {
                server.close(e => e ? reject(e) : resolve());
                server.closeAllConnections();
            });
        }
    };
};

const start = (command: string, ...args: Array<string>) => {
    // The address is printed too, so it does not matter if there is nothing which opens it
    spawn(command, args, { detached: true, stdio: "ignore" }).on("error", () => undefined).unref();
};

const openWithSystem = (target: string) => process.platform === "win32"
    ? start("rundll32", "url.dll,FileProtocolHandler", target)
    : start(process.platform === "darwin" ? "open" : "xdg-open", target);

/** Opens the page in a window of its own if Edge is installed, or else in the default browser */
export const openWindow = (url: string): void => {
    const edge = edgePath();

    if (edge) {
        start(edge, `--app=${url}`, "--window-size=1280,900");
    }
    else {
        openWithSystem(url);
    }
};
