import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as path from "node:path";
import { createInterface } from "node:readline";
import { chromium } from "playwright";
import { defaultRegistry } from "../natural/defaults";
import { findScenarioFiles, loadFeature, SCENARIO_EXTENSION, validateFeature } from "../natural/scenario";
import { CONFIG_FILE, readConfigFile, resolveConfig, ResolvedConfig } from "./config";

const packageRoot = path.resolve(__dirname, "..", "..");

/** Runs d365-test with these arguments in the working directory and resolves with its exit code */
export type Execute = (args: Array<string>, onLine: (line: string) => void, signal: AbortSignal) => Promise<number>;

export interface UiOptions {
    /** A free port is chosen if left out */
    port?: number;
    /** How commands are run. A process of its own by default, so that they can be stopped at any time. */
    execute?: Execute;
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

const spawnNode = (args: Array<string>, env: NodeJS.ProcessEnv, onLine: (line: string) => void, signal: AbortSignal) => new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, args, { env, signal, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });

    createInterface({ input: child.stdout }).on("line", onLine);
    createInterface({ input: child.stderr }).on("line", onLine);
    child.once("error", e => signal.aborted ? resolve(1) : reject(e));
    child.once("close", code => resolve(code ?? 1));
});

/** @param env Without the variables of the .env file, as each command reads the current file itself */
const executeInProcess = (env: NodeJS.ProcessEnv): Execute => async (args, onLine, signal) => {
    const { browser, channel } = resolveConfig();
    const needsBrowser = ["run", "login", "record"].includes(args[0]) && browser === "chromium" && !channel && !process.env.D365_UI_TEST_BROWSER_CHANNEL && !process.env.D365_UI_TEST_BROWSER_PATH;
    const useEdge = needsBrowser && !!edgePath();

    // Windows always has a browser which works, so nothing has to be downloaded there
    if (needsBrowser && !useEdge && !existsSync(chromium.executablePath())) {
        const code = await spawnNode([path.join(path.dirname(require.resolve("playwright/package.json")), "cli.js"), "install", "chromium"], env, onLine, signal);

        if (code) {
            return code;
        }
    }

    return spawnNode([path.join(packageRoot, "dist", "cli", "index.js"), ...args], useEdge ? { ...env, D365_UI_TEST_BROWSER_CHANNEL: "msedge" } : env, onLine, signal);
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

const isPlaceholder = (url?: string) => !url || new URL(url).hostname === "yourorg.crm4.dynamics.com";

const listFiles = (config: ResolvedConfig) => findScenarioFiles(config.scenarios.filter(p => existsSync(p)));

const describeFile = async (file: string, config: ResolvedConfig) => {
    try {
        const feature = await loadFeature(file, defaultRegistry.isTableStep);
        // The rows of an outline share a line and run together
        const scenarios = [...new Map(feature.scenarios.map(({ line, name }) => [line, { line, name }])).values()];

        return { file, name: feature.name, scenarios, problems: validateFeature(feature, defaultRegistry, Object.keys(config.variables ?? {})) };
    }
    catch (e) {
        return { file, name: file, scenarios: [], problems: [{ line: 1, step: "", message: (e as Error).message, suggestions: [] }] };
    }
};

const getState = async () => {
    const config = resolveConfig();

    return {
        folder: process.cwd(),
        initialized: existsSync(CONFIG_FILE),
        url: isPlaceholder(config.url) ? undefined : config.url,
        app: config.app || undefined,
        language: existsSync(CONFIG_FILE) ? config.language : undefined,
        signedIn: statSync(config.session, { throwIfNoEntry: false })?.mtime.toISOString(),
        hasPassword: !!config.userName && !!config.password,
        files: await Promise.all((await listFiles(config)).map(file => describeFile(file, config)))
    };
};

/** Only scenario files can be read, written and run through the page */
const knownFile = async (file: unknown): Promise<string> => {
    const found = (await listFiles(resolveConfig())).find(f => f === file);

    if (!found) {
        throw new RequestError(`There is no scenario file "${String(file)}"`, 404);
    }

    return found;
};

const setUp = async ({ url: address, language }: { url?: string; language?: string }, execute: Execute) => {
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

    if (environment) {
        const config = readConfigFile(CONFIG_FILE);
        // Another environment has other apps, and needs a session of its own
        const changes = config.url === environment.url ? {} : { app: "", session: `.auth/${new URL(environment.url).hostname}.json` };

        await writeFile(CONFIG_FILE, `${JSON.stringify({ ...config, ...changes, url: environment.url, ...(environment.app ? { app: environment.app } : {}) }, undefined, 4)}\n`, "utf8");
    }
};

interface Job {
    kind?: "run" | "login" | "record";
    file?: string;
    line?: number;
    fake?: boolean;
    watch?: boolean;
}

const toArguments = async ({ kind, file, line, fake, watch }: Job): Promise<Array<string>> => {
    const { scenarios } = resolveConfig();
    const environment = fake ? ["--fake"] : [];

    switch (kind) {
        case "login": return ["login"];
        case "record": {
            const folder = scenarios.find(s => !s.toLowerCase().endsWith(".md")) ?? "scenarios";
            let number = 1;

            while (existsSync(path.join(folder, `recorded-${number}${SCENARIO_EXTENSION}`))) {
                number++;
            }

            return ["record", path.join(folder, `recorded-${number}${SCENARIO_EXTENSION}`), ...environment];
        }
        case "run": {
            const target = file === undefined ? [] : [`${await knownFile(file)}${Number.isInteger(line) ? `:${line}` : ""}`];

            return ["run", ...target, "--json", "--html", ...(watch ? ["--headed", "--slow-mo", "250"] : ["--headless"]), ...environment];
        }
        default: throw new RequestError(`Unknown job "${String(kind)}"`);
    }
};

const readBody = async (request: http.IncomingMessage): Promise<any> => {
    const chunks: Array<Buffer> = [];
    let size = 0;

    for await (const chunk of request as AsyncIterable<Buffer>) {
        size += chunk.length;

        if (size > 1 << 20) {
            throw new RequestError("The file is too large", 413);
        }

        chunks.push(chunk);
    }

    try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    }
    catch {
        throw new RequestError("The request is no JSON");
    }
};

/**
 * Serves the page of "d365-test ui" for the working directory
 */
export const startUi = async (options: UiOptions = {}): Promise<UiServer> => {
    const execute = options.execute ?? executeInProcess({ ...process.env });
    const token = randomBytes(24).toString("base64url");
    let running: AbortController | undefined;

    const send = (response: http.ServerResponse, status: number, body: string | Buffer, type = "application/json") => {
        response.writeHead(status, {
            "Content-Type": `${type}; charset=utf-8`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        });
        response.end(body);
    };

    const runJob = async (job: Job, response: http.ServerResponse) => {
        if (running) {
            throw new RequestError("Something is running already. Wait for it or stop it first.", 409);
        }

        const controller = running = new AbortController();

        try {
            const args = await toArguments(job);
            const write = (event: object) => response.write(`${JSON.stringify(event)}\n`);

            // The page stops a job by closing the connection
            response.once("close", () => controller.abort());
            response.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });

            try {
                const code = await execute(args, line => {
                    // Reports of a run are JSON already, everything else is text for the user
                    if (line.startsWith("{\"event\":")) {
                        response.write(`${line}\n`);
                    }
                    else if (line.trim()) {
                        write({ event: "log", text: line });
                    }
                }, controller.signal);

                write({ event: "end", code });
            }
            catch (e) {
                write({ event: "log", text: (e as Error).message });
                write({ event: "end", code: 1 });
            }

            response.end();
        }
        finally {
            running = undefined;
        }
    };

    const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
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

        if (request.headers["x-token"] !== token) {
            throw new RequestError("Open the address which \"d365-test ui\" printed, this one is not valid any more.", 403);
        }

        switch (route) {
            case "GET /api/state":
                send(response, 200, JSON.stringify(await getState()));
                return;
            case "POST /api/setup":
                await setUp(await readBody(request), execute);
                send(response, 200, JSON.stringify(await getState()));
                return;
            case "GET /api/file":
                send(response, 200, JSON.stringify({ content: await readFile(await knownFile(url.searchParams.get("file")), "utf8") }));
                return;
            case "PUT /api/file": {
                const { file, content } = await readBody(request) as { file?: string; content?: unknown };

                if (typeof content !== "string") {
                    throw new RequestError("The content is missing");
                }

                await writeFile(await knownFile(file), content, "utf8");
                send(response, 200, JSON.stringify(await getState()));
                return;
            }
            case "GET /api/report": {
                const file = path.join(resolveConfig().artifactsDir, "report.html");

                if (!existsSync(file)) {
                    throw new RequestError("There is no report yet", 404);
                }

                send(response, 200, await readFile(file), "text/html");
                return;
            }
            case "POST /api/job":
                await runJob(await readBody(request) as Job, response);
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

            send(response, e instanceof RequestError ? e.status : 500, JSON.stringify({ error: (e as Error).message }));
        });
    });

    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(options.port ?? 0, "127.0.0.1", resolve);
    });

    return {
        // What follows the # is never sent, so the token does not end up in logs
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/#${token}`,
        close: () => new Promise<void>((resolve, reject) => {
            running?.abort();
            server.closeAllConnections();
            server.close(e => e ? reject(e) : resolve());
        })
    };
};

/** Opens the page in a window of its own if Edge is installed, or else in the default browser */
export const openWindow = (url: string): void => {
    const edge = edgePath();
    const [command, ...args] = edge
        ? [edge, `--app=${url}`, "--window-size=1200,860"]
        : process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", url] : [process.platform === "darwin" ? "open" : "xdg-open", url];

    // The address is printed too, so it does not matter if there is nothing which opens it
    spawn(command, args, { detached: true, stdio: "ignore" }).on("error", () => undefined).unref();
};
