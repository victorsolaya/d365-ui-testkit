import { isStepLanguage, STEP_LANGUAGES } from "../natural/types";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { D365TestConfig, resolveConfig } from "../cli/config";
import { formatDescription } from "../cli/describe";
import { CliSession, openSession } from "../cli/session";
import { catalogAsText } from "../natural/catalog";
import { defaultRegistry } from "../natural/defaults";
import { formatSummary } from "../natural/reporters";
import { NaturalRunner } from "../natural/runner";
import { parseFeature, parseSteps, ScenarioProblem, SCENARIO_EXTENSION, validateFeature } from "../natural/scenario";

export type { D365TestConfig } from "../cli/config";

/** Versions of the Model Context Protocol this server speaks, newest first */
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export type JsonObject = Record<string, unknown>;
export type RequestId = string | number;

export interface JsonRpcMessage {
    jsonrpc?: string;
    id?: RequestId | null;
    method?: string;
    params?: JsonObject;
}

export type ToolContent = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

export interface ToolResult {
    content: Array<ToolContent>;
    isError?: boolean;
}

export interface ToolProperty {
    type: "string" | "boolean";
    description: string;
    enum?: Array<string>;
}

export interface ToolDefinition {
    name: string;
    title: string;
    description: string;
    properties: Record<string, ToolProperty>;
    required?: Array<string>;
    readOnly?: boolean;
    run: (args: Record<string, string | boolean | undefined>, progress: (message: string) => void) => Promise<ToolResult | string>;
}

export interface McpServerOptions {
    /** Folder in which scenario files are read and written. Default: the working directory */
    cwd?: string;
    /** Settings which win over the config file, e.g. for tests */
    config?: D365TestConfig;
    /** Receives diagnostics. Default: stderr, as stdout belongs to the protocol */
    log?: (message: string) => void;
}

class ToolError extends Error { }

const INSTRUCTIONS = `Tools for writing and running end-to-end tests of Dynamics 365 / Power Apps model-driven apps in plain language.

Scenarios are Markdown files (*${SCENARIO_EXTENSION}): "## heading" starts a scenario, every list item below it is one step. Steps are matched by a deterministic engine against a fixed catalog of sentences, so only sentences from d365_list_steps work.

Recommended way of working:
1. d365_list_steps: learn which sentences exist (English and Spanish).
2. d365_open: start a browser. Pass fake=true for the simulated environment which needs no credentials.
3. d365_describe_form: see the real labels of fields, tabs, subgrids and buttons instead of guessing them.
4. d365_run_steps: try steps one after the other and watch what happens. Variables stay alive between calls.
5. d365_save_scenario: store the finished scenario. d365_run_scenario runs it from the start, including cleanup.

The environment URL and the credentials come from d365-test.config.json and environment variables of the machine. They can't be passed through tools, on purpose.`;

const text = (value: string, isError = false): ToolResult => ({ content: [{ type: "text", text: value }], ...(isError ? { isError: true } : {}) });

const formatProblems = (problems: Array<ScenarioProblem>): string => problems.map(p => {
    const suggestions = p.suggestions.length ? `\n    did you mean: ${p.suggestions.join(" | ")}` : "";

    return `  line ${p.line}: ${p.message}${p.step ? `: ${p.step}` : ""}${suggestions}`;
}).join("\n");

/**
 * A Model Context Protocol server which lets AI agents (Claude Code, Claude Desktop, VS Code, Cursor, ...) write, try out and run scenarios.
 *
 * It is implemented without dependencies: newline delimited JSON-RPC 2.0 messages, as defined by the stdio transport of MCP.
 */
export class D365McpServer {
    readonly tools: ReadonlyArray<ToolDefinition>;

    private readonly _cwd: string;
    private readonly _log: (message: string) => void;
    private readonly _config: D365TestConfig;
    private _session?: CliSession;
    private _runner?: NaturalRunner;
    private _stepLog: Array<string> = [];
    private _queue: Promise<unknown> = Promise.resolve();

    /** Sends a message to the client which is not an answer, e.g. progress. Set by the transport. */
    notify: (message: JsonObject) => void = () => undefined;

    constructor(options: McpServerOptions = {}) {
        this._cwd = path.resolve(options.cwd ?? process.cwd());
        this._log = options.log ?? (message => process.stderr.write(`[d365-test mcp] ${message}\n`));
        this._config = options.config ?? {};
        this.tools = this.defineTools();
    }

    private get version(): string {
        try {
            return (JSON.parse(readFileSync(path.resolve(__dirname, "..", "..", "package.json"), "utf8")) as { version: string }).version;
        }
        catch {
            return "0.0.0";
        }
    }

    /**
     * Files may only be touched inside the working folder, so that a confused agent can't read or overwrite anything else
     */
    private resolveFile(file: string, forWriting = false): string {
        const withExtension = forWriting && !file.toLowerCase().endsWith(".md") ? `${file}${SCENARIO_EXTENSION}` : file;
        const resolved = path.resolve(this._cwd, withExtension);
        const relative = path.relative(this._cwd, resolved);

        if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
            throw new ToolError(`"${file}" is outside of the project folder ${this._cwd}. Use a path relative to it, e.g. scenarios/accounts${SCENARIO_EXTENSION}`);
        }

        if (!resolved.toLowerCase().endsWith(".md")) {
            throw new ToolError(`"${file}" is not a scenario file. Scenario files end with ${SCENARIO_EXTENSION}`);
        }

        return resolved;
    }

    private async readScenario(args: Record<string, string | boolean | undefined>) {
        if (typeof args.markdown === "string" && args.markdown.trim()) {
            return parseFeature(args.markdown, typeof args.file === "string" ? args.file : undefined, defaultRegistry.isTableStep);
        }

        if (typeof args.file === "string" && args.file) {
            const file = this.resolveFile(args.file);

            if (!existsSync(file)) {
                throw new ToolError(`The file ${args.file} does not exist.`);
            }

            return parseFeature(await readFile(file, "utf8"), args.file, defaultRegistry.isTableStep);
        }

        throw new ToolError("Pass either \"markdown\" with the content of a scenario, or \"file\" with the path of a scenario file.");
    }

    private requireSession(): { session: CliSession; runner: NaturalRunner } {
        if (!this._session || !this._runner) {
            throw new ToolError("No browser is open. Call d365_open first (with fake=true for the simulated environment).");
        }

        return { session: this._session, runner: this._runner };
    }

    private async describe(): Promise<string> {
        const { session } = this.requireSession();

        return formatDescription({ form: await session.xrm.Form.describe(), buttons: await session.xrm.Button.list() });
    }

    private defineTools(): Array<ToolDefinition> {
        return [
            {
                name: "d365_list_steps",
                title: "List the sentences which can be used as steps",
                description: "Returns the catalog of sentences the test engine understands, with examples. Only these sentences work as steps of a scenario. Call this before writing steps.",
                properties: {
                    language: { type: "string", enum: [...STEP_LANGUAGES], description: "Language of the sentences. Default: en" },
                    search: { type: "string", description: "Only show steps which contain this text, e.g. \"subgrid\" or \"lookup\"" }
                },
                readOnly: true,
                run: args => Promise.resolve(catalogAsText(defaultRegistry, isStepLanguage(args.language) ? args.language : "en", typeof args.search === "string" ? args.search : undefined))
            },
            {
                name: "d365_open",
                title: "Open a browser with Dynamics 365",
                description: "Starts a browser, signs in and opens the environment. The URL and the credentials are taken from the configuration of the machine and can't be passed here. With fake=true the simulated environment which ships with the testkit is used: it needs no credentials and has the tables account, contact and opportunity. An already open browser is closed first.",
                properties: {
                    fake: { type: "boolean", description: "Use the simulated environment instead of the configured one. Default: false" },
                    app: { type: "string", description: "Name of the app to open, e.g. \"Sales Hub\". Default: the app of the configuration" },
                    language: { type: "string", enum: ["en", "es"], description: "Language of the simulated environment. Default: en" },
                    headed: { type: "boolean", description: "Show the browser window. Default: false" }
                },
                run: async args => {
                    await this.close();

                    const fake = args.fake === true;
                    const config = resolveConfig({
                        ...this._config,
                        ...(typeof args.app === "string" && args.app ? { app: args.app } : {}),
                        ...(args.language === "es" || args.language === "en" ? { language: args.language } : {}),
                        ...(args.headed === true ? { headless: false } : {})
                    });

                    if (!fake && !config.url) {
                        throw new ToolError("No environment is configured on this machine. Ask the user to set \"url\" in d365-test.config.json or the environment variable D365_UI_TEST_URL, or use fake=true for the simulated environment.");
                    }

                    this._session = await openSession(config, { fake });
                    this._stepLog = [];
                    this._runner = new NaturalRunner(this._session.xrm, {
                        assertTimeout: config.assertTimeout,
                        artifactsDir: path.resolve(this._cwd, config.artifactsDir),
                        variables: config.variables,
                        switchUser: this._session.switchUser,
                        portal: this._session.portal,
                        log: message => this._stepLog.push(message)
                    });

                    return `Opened ${fake ? "the simulated environment" : new URL(this._session.url).host}${config.app && !fake ? `, app "${config.app}"` : ""}.\nNext: d365_run_steps for acting (e.g. "Create a new account"), d365_describe_form for the names of fields and buttons.`;
                }
            },
            {
                name: "d365_run_steps",
                title: "Run steps in the open browser",
                description: "Runs one or more steps in the open browser, in order, and stops at the first one which fails. Use it for trying out a scenario step by step. One step per line; rows of a table step are written as an indented list below it (\"  - Field: value\"). Remembered variables stay alive until the browser is closed.",
                properties: {
                    steps: { type: "string", description: "The steps, one per line, e.g. \"Create a new account\\nSet Account Name to \\\"Contoso\\\"\\nSave\"" }
                },
                required: ["steps"],
                run: async (args, progress) => {
                    const { runner } = this.requireSession();
                    const steps = parseSteps(String(args.steps), runner.isTableStep);

                    if (!steps.length) {
                        throw new ToolError("No steps were passed.");
                    }

                    const lines: Array<string> = [];
                    let failed = false;

                    this._stepLog = [];

                    for (const [index, step] of steps.entries()) {
                        if (failed) {
                            lines.push(`- ${step.text}  (not run)`);
                            continue;
                        }

                        const start = Date.now();

                        progress(`${index + 1}/${steps.length} ${step.text}`);

                        try {
                            await runner.runStep(step.text, step.table);
                            lines.push(`✓ ${step.text}  (${Date.now() - start} ms)`);
                        }
                        catch (e) {
                            failed = true;
                            lines.push(`✗ ${step.text}`, ...(e instanceof Error ? e.message : String(e)).split("\n").map(line => `    ${line}`));
                        }
                    }

                    if (this._stepLog.length) {
                        lines.push("", "Log:", ...this._stepLog.map(line => `  ${line}`));
                    }

                    if (failed) {
                        lines.push("", "The browser stays as it is. d365_describe_form shows the current form, d365_screenshot what is visible.");
                    }

                    return text(lines.join("\n"), failed);
                }
            },
            {
                name: "d365_describe_form",
                title: "Describe a form",
                description: "Lists fields (label, logical name, type, state, value, options), tabs, sections, subgrids and buttons of a form, with exactly the names to use in steps. Without arguments the currently open form is described. With table, the form for creating a record of that table is opened first, or with record an existing record.",
                properties: {
                    table: { type: "string", description: "Table to open, by display name or logical name, e.g. \"account\" or \"Cuenta\"" },
                    record: { type: "string", description: "Name of an existing record of the table to open instead of a new one" }
                },
                run: async args => {
                    const { session } = this.requireSession();

                    if (typeof args.table === "string" && args.table) {
                        const info = await session.xrm.Metadata.resolveEntity(args.table);

                        if (typeof args.record === "string" && args.record) {
                            await session.xrm.Navigation.openRecordByName(info.logicalName, args.record);
                        }
                        else {
                            await session.xrm.Navigation.openCreateForm(info.logicalName);
                        }
                    }

                    return this.describe();
                }
            },
            {
                name: "d365_check_scenario",
                title: "Check a scenario without running it",
                description: "Checks whether every step of a scenario is understood, whether table steps have their rows and whether variables are defined before they are used. Needs no browser.",
                properties: {
                    markdown: { type: "string", description: "Content of the scenario file" },
                    file: { type: "string", description: `Path of a scenario file relative to the project, instead of markdown, e.g. scenarios/accounts${SCENARIO_EXTENSION}` }
                },
                readOnly: true,
                run: async args => {
                    const feature = await this.readScenario(args);
                    const problems = validateFeature(feature, defaultRegistry, Object.keys(resolveConfig(this._config).variables ?? {}));

                    return problems.length
                        ? `${problems.length} problem(s):\n${formatProblems(problems)}`
                        : `OK: ${feature.scenarios.length} scenario(s), every step is understood.`;
                }
            },
            {
                name: "d365_run_scenario",
                title: "Run a scenario file",
                description: "Runs all scenarios of a file in the open browser, each one from a clean state including background and cleanup steps, and reports which passed. A screenshot is saved for every failed scenario.",
                properties: {
                    markdown: { type: "string", description: "Content of the scenario file" },
                    file: { type: "string", description: "Path of a scenario file relative to the project, instead of markdown" },
                    name: { type: "string", description: "Only run scenarios whose name contains this text" },
                    tags: { type: "string", description: "Only run scenarios with one of these tags, comma separated, e.g. \"@smoke\"" }
                },
                run: async (args, progress) => {
                    const { runner } = this.requireSession();
                    const feature = await this.readScenario(args);
                    const problems = validateFeature(feature, defaultRegistry, [...runner.variables.keys()]);

                    if (problems.length) {
                        return text(`Nothing was run, the scenario has ${problems.length} problem(s):\n${formatProblems(problems)}`, true);
                    }

                    progress(`Running ${feature.scenarios.length} scenario(s)`);

                    const result = await runner.runFeature(feature, {
                        name: typeof args.name === "string" ? args.name : undefined,
                        tags: typeof args.tags === "string" ? args.tags.split(",").map(t => t.trim()).filter(Boolean) : undefined
                    });
                    const lines = result.scenarios.map(s => `${s.status === "passed" ? "✓" : s.status === "failed" ? "✗" : "-"} ${s.name}${s.status === "skipped" ? "  (skipped)" : `  (${s.durationMs} ms)`}${s.screenshot ? `\n    screenshot: ${path.relative(this._cwd, s.screenshot)}` : ""}`);

                    if (!result.scenarios.length) {
                        return text("No scenario matched the filters.", true);
                    }

                    return text(`${lines.join("\n")}\n${formatSummary([result])}`, result.scenarios.some(s => s.status === "failed"));
                }
            },
            {
                name: "d365_save_scenario",
                title: "Save a scenario file",
                description: `Writes a scenario file into the project, after checking that every step is understood. Files end with ${SCENARIO_EXTENSION} and usually live in the folder "scenarios". An existing file is only replaced with overwrite=true.`,
                properties: {
                    file: { type: "string", description: `Path relative to the project, e.g. scenarios/accounts${SCENARIO_EXTENSION}` },
                    markdown: { type: "string", description: "Content of the scenario file" },
                    overwrite: { type: "boolean", description: "Replace the file if it exists. Default: false" }
                },
                required: ["file", "markdown"],
                run: async args => {
                    const file = this.resolveFile(String(args.file), true);
                    const feature = await this.readScenario({ markdown: args.markdown });
                    const problems = validateFeature(feature, defaultRegistry, Object.keys(resolveConfig(this._config).variables ?? {}));

                    if (problems.length) {
                        return text(`Not saved, the scenario has ${problems.length} problem(s):\n${formatProblems(problems)}`, true);
                    }

                    if (existsSync(file) && args.overwrite !== true) {
                        throw new ToolError(`${path.relative(this._cwd, file)} already exists. Pass overwrite=true for replacing it, or choose another name.`);
                    }

                    await mkdir(path.dirname(file), { recursive: true });
                    await writeFile(file, `${String(args.markdown).trimEnd()}\n`, "utf8");

                    const relative = path.relative(this._cwd, file);

                    return `Saved ${relative} with ${feature.scenarios.length} scenario(s). Run it with: npx d365-test run ${relative}`;
                }
            },
            {
                name: "d365_screenshot",
                title: "Take a screenshot",
                description: "Returns a picture of what the browser shows right now. Useful for finding out why a step failed.",
                properties: {
                    fullPage: { type: "boolean", description: "Capture the whole page instead of the visible part. Default: false" }
                },
                readOnly: true,
                run: async args => {
                    const { session } = this.requireSession();
                    const image = await session.xrm.page.screenshot({ type: "png", fullPage: args.fullPage === true });

                    return { content: [{ type: "image", data: image.toString("base64"), mimeType: "image/png" }] };
                }
            },
            {
                name: "d365_close",
                title: "Close the browser",
                description: "Closes the browser and forgets all remembered variables.",
                properties: {},
                run: async () => {
                    const wasOpen = !!this._session;

                    await this.close();

                    return wasOpen ? "Browser closed." : "No browser was open.";
                }
            }
        ];
    }

    private async callTool(params: JsonObject, progressToken: unknown): Promise<ToolResult> {
        const tool = this.tools.find(t => t.name === params.name);

        if (!tool) {
            return text(`Unknown tool "${String(params.name)}". Available: ${this.tools.map(t => t.name).join(", ")}`, true);
        }

        const raw = (params.arguments ?? {}) as JsonObject;
        const args: Record<string, string | boolean | undefined> = {};

        for (const [name, property] of Object.entries(tool.properties)) {
            const value = raw[name];

            if (value === undefined || value === null) {
                if (tool.required?.includes(name)) {
                    return text(`Argument "${name}" is required: ${property.description}`, true);
                }

                continue;
            }

            // Lists of steps are as natural as one string with line breaks
            if (property.type === "string" && Array.isArray(value)) {
                args[name] = value.map(String).join("\n");
            }
            else if (typeof value !== property.type) {
                return text(`Argument "${name}" has to be a ${property.type}.`, true);
            }
            else if (property.enum && !property.enum.includes(value as string)) {
                return text(`Argument "${name}" has to be one of: ${property.enum.join(", ")}.`, true);
            }
            else {
                args[name] = value as string | boolean;
            }
        }

        let sent = 0;
        const progress = (message: string) => {
            if (typeof progressToken === "string" || typeof progressToken === "number") {
                this.notify({ jsonrpc: "2.0", method: "notifications/progress", params: { progressToken, progress: ++sent, message } });
            }
        };

        try {
            const result = await tool.run(args, progress);

            return typeof result === "string" ? text(result) : result;
        }
        catch (e) {
            if (!(e instanceof ToolError)) {
                this._log(`${tool.name} failed: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
            }

            return text(e instanceof Error ? e.message : String(e), true);
        }
    }

    /**
     * Handles one message of the client
     *
     * @returns The answer, or undefined for notifications
     */
    async handle(message: JsonRpcMessage): Promise<JsonObject | undefined> {
        const id = message.id;
        const isRequest = id !== undefined && id !== null;
        const reply = (result: unknown): JsonObject => ({ jsonrpc: "2.0", id, result });
        const fail = (code: number, error: string): JsonObject => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message: error } });

        if (message.jsonrpc !== "2.0" || typeof message.method !== "string") {
            // Answers to requests of ours are not expected, as none are sent
            return isRequest && message.method === undefined ? undefined : fail(-32600, "Invalid request");
        }

        if (!isRequest) {
            return undefined;
        }

        const params = message.params ?? {};

        switch (message.method) {
            case "initialize": {
                const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : "";

                return reply({
                    protocolVersion: MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0],
                    capabilities: { tools: { listChanged: false } },
                    serverInfo: { name: "d365-ui-testkit", title: "Dynamics 365 UI Testkit", version: this.version },
                    instructions: INSTRUCTIONS
                });
            }
            case "ping":
                return reply({});
            case "tools/list":
                return reply({
                    tools: this.tools.map(tool => ({
                        name: tool.name,
                        title: tool.title,
                        description: tool.description,
                        inputSchema: { type: "object", properties: tool.properties, ...(tool.required?.length ? { required: tool.required } : {}), additionalProperties: false },
                        annotations: { title: tool.title, readOnlyHint: !!tool.readOnly, openWorldHint: !tool.readOnly }
                    }))
                });
            case "tools/call": {
                if (typeof params.name !== "string") {
                    return fail(-32602, "The name of the tool is missing");
                }

                // There is one browser, so tools run one after the other
                const run = this._queue.then(() => this.callTool(params, (params._meta as JsonObject | undefined)?.progressToken));

                this._queue = run.catch(() => undefined);

                return reply(await run);
            }
            default:
                return fail(-32601, `Method not found: ${message.method}`);
        }
    }

    /**
     * Closes the browser, if one is open
     */
    async close(): Promise<void> {
        const session = this._session;

        this._session = undefined;
        this._runner = undefined;

        await session?.close();
    }
}

export interface ServeOptions extends McpServerOptions {
    /** Default: stdin */
    input?: Readable;
    /** Default: stdout */
    output?: Writable;
}

/**
 * Serves MCP over stdio until the client closes the connection.
 *
 * Register it in an MCP client with the command `npx d365-test mcp`, e.g. for Claude Code: `claude mcp add d365 -- npx d365-test mcp`
 */
export const serveMcp = async (options: ServeOptions = {}): Promise<void> => {
    const input = options.input ?? process.stdin;
    const output = options.output ?? process.stdout;
    const server = new D365McpServer(options);
    const send = (message: unknown): void => { output.write(`${JSON.stringify(message)}\n`); };
    const pending = new Set<Promise<void>>();

    // stdout carries the protocol, so nothing else may be printed there while serving
    const originalLog = console.log;
    const originalInfo = console.info;

    if (output === process.stdout) {
        console.log = console.error;
        console.info = console.error;
    }

    server.notify = send;

    const handleLine = async (line: string): Promise<void> => {
        let parsed: unknown;

        try {
            parsed = JSON.parse(line);
        }
        catch {
            send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
            return;
        }

        // Batches were part of older protocol versions
        if (Array.isArray(parsed)) {
            const answers = (await Promise.all(parsed.map(message => server.handle(message as JsonRpcMessage)))).filter(Boolean);

            if (answers.length) {
                send(answers);
            }

            return;
        }

        const answer = await server.handle(parsed as JsonRpcMessage);

        if (answer) {
            send(answer);
        }
    };

    try {
        for await (const line of createInterface({ input, crlfDelay: Infinity })) {
            if (!line.trim()) {
                continue;
            }

            // Not awaited: a ping has to be answered while a scenario is running
            const task: Promise<void> = handleLine(line)
                .catch((e: unknown) => send({ jsonrpc: "2.0", id: null, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } }))
                .finally(() => pending.delete(task));

            pending.add(task);
        }

        await Promise.all(pending);
    }
    finally {
        await server.close();
        console.log = originalLog;
        console.info = originalInfo;
    }
};
