import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { writeHtml } from "../natural/htmlReport";
import type { FeatureResult, StepPhase } from "../natural/runner";
import type { SavedRecord, StepLanguage } from "../natural/types";
import { translateMessage } from "../utils/Messages";
import { writeWorkbook } from "../utils/Table";
import { STOPPED } from "./control";

export interface StoredStep {
    text: string;
    line?: number;
    phase: StepPhase;
    status: "passed" | "failed" | "skipped";
    durationMs: number;
    error?: string;
    /** Files are named relative to the folder of the run, so that it can be moved */
    screenshot?: string;
}

export interface StoredScenario {
    name: string;
    feature: string;
    file?: string;
    line: number;
    tags: Array<string>;
    status: "passed" | "failed" | "skipped" | "stopped";
    durationMs: number;
    error?: string;
    failedLine?: number;
    screenshot?: string;
    video?: string;
    trace?: string;
    /** Records which the scenario created and which are still there */
    left?: Array<SavedRecord>;
    /** Written in code, for Playwright Test */
    isCode?: boolean;
    /** Where a test in code ran, if it was not the simulated environment. Empty if its configuration has no address. */
    environment?: string;
    /** Notes in the file, e.g. what the AI could not express */
    notes?: Array<string>;
    steps: Array<StoredStep>;
}

export interface StoredRun {
    id: string;
    /** Address of the environment, nothing for the simulated one */
    environment?: string;
    app?: string;
    /** Name of the user in Dynamics 365 */
    user?: string;
    durationMs: number;
    /** Exit code of the run. Runs of earlier versions have none. */
    code?: number;
    /** Somebody stopped it before its end */
    stopped?: boolean;
    /** What the run said, if it ended with an error */
    messages?: Array<string>;
    scenarios: Array<StoredScenario>;
}

/** Whether everything ran which was to run, and passed. Nothing else may be shown as a success. */
export const isGreen = ({ code, stopped, scenarios }: StoredRun): boolean => !code && !stopped && scenarios.some(s => s.status === "passed") && scenarios.every(s => s.status === "passed" || s.status === "skipped");

const FILE = "run.json";

const TITLES = {
    en: { sheet: "Results", columns: ["Tags", "Test", "Group", "File", "Result", "Seconds", "Failed step", "Error", "Records which stay", "Environment", "App", "User", "Run"], passed: "Passed", failed: "Failed", skipped: "Not run", stopped: "Stopped", simulated: "Simulated" },
    es: { sheet: "Resultados", columns: ["Etiquetas", "Prueba", "Grupo", "Archivo", "Resultado", "Segundos", "Paso que falló", "Error", "Registros que se quedan", "Entorno", "Aplicación", "Usuario", "Ejecución"], passed: "Correcta", failed: "Ha fallado", skipped: "Sin ejecutar", stopped: "Detenida", simulated: "Simulado" }
};

/** The results as a table for Excel, with a line for each test */
export const toWorkbook = ({ id, scenarios, environment, app, user }: StoredRun, language?: StepLanguage): Buffer => {
    const titles = language === "es" ? TITLES.es : TITLES.en;
    const rows = scenarios.map(s => [s.tags.map(t => t.slice(1)).join(" "), s.name, s.feature, s.file, titles[s.status], Math.round(s.durationMs / 100) / 10, s.steps.find(step => step.status === "failed")?.text, translateMessage(s.error ?? "", language), s.left?.map(r => `${r.name ?? ""} (${r.entityType} ${r.id})`.trim()).join("\n"), (s.isCode ? s.environment : environment) ?? titles.simulated, s.isCode ? undefined : app, user, id]);

    return writeWorkbook(titles.sheet, [titles.columns, ...rows]);
};

/** For the report. Pictures and videos have full paths there. */
const toFeatures = ({ scenarios, environment }: StoredRun, folder: string): Array<FeatureResult> => {
    const features = new Map<string, FeatureResult>();
    const inFolder = (file?: string) => file && path.join(folder, file);
    const toError = (error?: string) => error ? new Error(error) : undefined;

    for (const { status, error, steps, ...scenario } of scenarios) {
        const place = scenario.isCode && scenario.environment !== environment ? scenario.environment : undefined;
        const name = [scenario.feature || path.basename(scenario.file ?? ""), place].filter(Boolean).join(" · ");
        const feature = features.get(`${scenario.file}:${name}`) ?? { name, file: scenario.file, durationMs: 0, scenarios: [] };

        feature.durationMs += scenario.durationMs;
        feature.scenarios.push({
            ...scenario,
            status: status === "stopped" ? "failed" : status,
            error: status === "stopped" ? new Error(STOPPED) : toError(error),
            screenshot: inFolder(scenario.screenshot),
            video: inFolder(scenario.video),
            trace: inFolder(scenario.trace),
            steps: steps.map(step => ({ ...step, error: toError(step.error), screenshot: inFolder(step.screenshot) }))
        });
        features.set(`${scenario.file}:${name}`, feature);
    }

    return [...features.values()];
};

/**
 * Collects what a run reports (see jsonReporter) and keeps it next to its report
 */
export const collectRun = (folder: string, { environment, app }: Pick<StoredRun, "environment" | "app">, language?: StepLanguage) => {
    let user: string | undefined;
    const start = Date.now();
    const scenarios: Array<StoredScenario> = [];
    let current: StoredScenario | undefined;
    // Tests in code can run again, on their own or with the ones before them. The last time counts.
    const byId = new Map<string, StoredScenario>();
    const inside = (file?: string) => file && path.relative(folder, file).replace(/\\/g, "/");

    return {
        add: (line: string) => {
            let parsed: { event: string; step: StoredStep; id?: string } & StoredScenario;

            try {
                parsed = JSON.parse(line) as typeof parsed;
            }
            catch {
                // The process was ended while it wrote the line
                return;
            }

            const { event, step, id, ...rest } = parsed;

            if (event === "session") {
                user ??= (rest as { user?: string }).user;
            }
            else if (event === "scenarioStart") {
                const fresh: StoredScenario = { ...rest, feature: "", tags: [], status: "stopped", durationMs: 0, steps: [] };
                const before = id ? byId.get(id) : undefined;

                if (before) {
                    scenarios[scenarios.indexOf(before)] = fresh;
                }
                else {
                    scenarios.push(fresh);
                }

                current = fresh;

                if (id) {
                    byId.set(id, fresh);
                }
            }
            else if (event === "step" && current) {
                current.steps.push({ ...step, screenshot: inside(step.screenshot) });
            }
            else if (event === "scenarioEnd") {
                const files = { screenshot: inside(rest.screenshot), video: inside(rest.video), trace: inside(rest.trace) };

                const ended = id ? byId.get(id) : current;

                if (!ended) {
                    const skipped = { ...rest, steps: [] };

                    scenarios.push(skipped);

                    if (id) {
                        byId.set(id, skipped);
                    }
                }
                else {
                    Object.assign(ended, rest, files, { steps: ended.steps, ...(rest.error === STOPPED ? { status: "stopped" } : {}) });
                }

                current = undefined;
            }
        },
        save: async (end: Pick<StoredRun, "code" | "stopped" | "messages">) => {
            // Tests in code have an address of their own
            const isCode = scenarios.length > 0 && scenarios.every(s => s.isCode);
            const run: StoredRun = { id: path.basename(folder), environment: isCode ? (scenarios.find(s => s.environment) ?? scenarios[0]).environment : environment, app: isCode ? undefined : app, user, durationMs: Date.now() - start, ...end, scenarios };

            if (scenarios.length) {
                await mkdir(folder, { recursive: true });
                await writeFile(path.join(folder, FILE), JSON.stringify(run), "utf8");
                await writeFile(path.join(folder, "results.xlsx"), toWorkbook(run, language));

                // The command only knows its scenarios
                if (scenarios.some(s => s.isCode)) {
                    await writeHtml(toFeatures(run, folder), path.join(folder, "report.html"), { language, environment: isCode && run.environment === "" ? undefined : run.environment ?? "", app: run.app, user });
                }
            }
        }
    };
};

/** The newest run comes first. Runs of earlier versions only have a report. */
export const listRuns = async (artifactsDir: string): Promise<Array<string>> => {
    const entries = await readdir(artifactsDir).catch(() => []);

    return entries.filter(name => /^\d{4}-\d\d-\d\d_/.test(name) && [FILE, "report.html"].some(file => existsSync(path.join(artifactsDir, name, file)))).sort().reverse();
};

/** Runs keep belonging to a test which got another name */
export const renameInRuns = async (artifactsDir: string, file: string, target: string): Promise<void> => {
    for (const id of await listRuns(artifactsDir)) {
        const run = await readRun(artifactsDir, id);

        if (run?.scenarios.some(s => s.file === file)) {
            await writeFile(path.join(artifactsDir, id, FILE), JSON.stringify({ ...run, scenarios: run.scenarios.map(s => s.file === file ? { ...s, file: target } : s) }), "utf8");
        }
    }
};

export const readRun = async (artifactsDir: string, id: string): Promise<StoredRun | undefined> => {
    try {
        return JSON.parse(await readFile(path.join(artifactsDir, id, FILE), "utf8")) as StoredRun;
    }
    catch {
        return undefined;
    }
};
