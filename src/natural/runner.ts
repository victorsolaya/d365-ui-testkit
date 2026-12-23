import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import * as path from "node:path";
import type * as playwright from "playwright";
import type { XrmUiTest } from "../xrm/XrmUITest";
import { defaultRegistry } from "./defaults";
import type { StepRegistry } from "./registry";
import { Feature, ParsedStep, parseSteps, Scenario } from "./scenario";
import type { RawArg } from "./sentence";
import { PortalOptions, StepArg, StepContext, StepLanguage, StepTable, UnknownStepError } from "./types";
import { normalizeGuid } from "../utils/Text";
import { interpolate, lookupVariable, variableName, variableToText } from "./values";

export type StepPhase = "background" | "scenario" | "cleanup";
export type RunStatus = "passed" | "failed" | "skipped";

export interface StepResult {
    text: string;
    line?: number;
    phase: StepPhase;
    status: RunStatus;
    durationMs: number;
    error?: Error;
    /** Path of the screenshot which was taken after the step */
    screenshot?: string;
}

export interface ScenarioResult {
    name: string;
    feature: string;
    file?: string;
    /** Line of its heading */
    line?: number;
    tags: Array<string>;
    status: RunStatus;
    durationMs: number;
    steps: Array<StepResult>;
    /** First error which made the scenario fail */
    error?: Error;
    /** The step which failed */
    failedStep?: StepResult;
    /** Screenshot which was taken when the scenario failed */
    screenshot?: string;
    /** Playwright trace of the scenario */
    trace?: string;
}

export interface FeatureResult {
    name: string;
    file?: string;
    durationMs: number;
    scenarios: Array<ScenarioResult>;
}

/**
 * Gets told what happens during a run, for reporting
 */
export interface RunListener {
    onFeatureStart?: (feature: Feature) => void;
    onScenarioStart?: (scenario: Scenario, feature: Feature) => void;
    onStepStart?: (step: ParsedStep, phase: StepPhase) => void;
    onStepEnd?: (result: StepResult) => void;
    onScenarioEnd?: (result: ScenarioResult) => void;
    onFeatureEnd?: (result: FeatureResult) => void;
}

export interface NaturalRunnerOptions {
    /** The steps to understand. Defaults to the built in steps plus what was added with defineStep. */
    registry?: StepRegistry;
    /** [5000] How long checks wait for the expected state before they fail, in ms */
    assertTimeout?: number;
    /** Folder for screenshots. Without it, no screenshot is taken when a scenario fails. */
    artifactsDir?: string;
    /** [__screenshots__] Folder of the pictures which the step "The form looks like ..." compares with. They belong into source control. */
    baselineDir?: string;
    /** Take these pictures again instead of comparing */
    updateBaselines?: boolean;
    /** Take a screenshot after each step, for the HTML report. Needs artifactsDir. */
    screenshotSteps?: boolean;
    /** Record a Playwright trace of each scenario. Needs artifactsDir. Traces contain the requests of the browser, including its session, so treat them like a password. */
    trace?: boolean;
    /** [true] Take a screenshot when a scenario fails. Needs artifactsDir. */
    screenshotOnFailure?: boolean;
    /** Language which is tried first for steps without a scenario file, e.g. "de". Files name theirs in the front matter. */
    language?: StepLanguage;
    /** Variables which are available in every scenario as {{name}} */
    variables?: Record<string, unknown>;
    log?: (message: string) => void;
    /** The Power Pages site for steps like "Open the website" */
    portal?: PortalOptions;
    /** Continues as another test user, or as the original one if no name is passed. Used by the step "As Salesperson". */
    switchUser?: (name?: string) => Promise<void>;
    listener?: RunListener;
    /**
     * Wraps the execution of every step of a scenario, e.g. into test.step of Playwright Test, so that steps show up in its reports.
     * Has to call run and pass its failure on.
     */
    wrapStep?: (label: string, run: () => Promise<void>) => Promise<void>;
}

export interface ScenarioFilter {
    /** Only run scenarios having at least one of these tags */
    tags?: Array<string>;
    /** Skip scenarios having one of these tags */
    excludeTags?: Array<string>;
    /** Only run scenarios whose name contains this text */
    name?: string;
    /** Only run scenarios for which this returns true */
    select?: (scenario: Scenario, feature: Feature) => boolean;
}

/**
 * Thrown by runSteps if a step fails. The original error is available as cause.
 */
export class StepFailedError extends Error {
    constructor(public readonly step: string, public readonly line: number | undefined, cause: unknown) {
        super(`Step failed: ${step}\n${cause instanceof Error ? cause.message : String(cause)}`, { cause });
        this.name = "StepFailedError";
    }
}

const normalizeTag = (tag: string) => (tag.startsWith("@") ? tag : `@${tag}`).toLowerCase();
const fileSafe = (name: string) => name.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "scenario";

/**
 * Runs steps which are written in natural language
 */
export class NaturalRunner {
    readonly registry: StepRegistry;
    /** What steps remembered. Reset at the start of each scenario. */
    readonly variables = new Map<string, unknown>();

    private readonly _options: NaturalRunnerOptions;
    /** Language of the scenario which is running */
    private _language?: string;
    /** Records which the scenario created through the Web API */
    private _created: StepContext["created"] = [];
    /** The website which the scenario has open next to D365 */
    private _website?: playwright.Page;
    /** Whether the last step acted on it */
    private _isWebsiteShown = false;
    /** Set while a scenario acts as another user */
    private _user?: string;

    constructor(private readonly xrm: XrmUiTest, options: NaturalRunnerOptions = {}) {
        this._options = options;
        this._language = options.language;
        this.registry = options.registry ?? defaultRegistry;
        this.resetVariables();
    }

    private resetVariables() {
        this.variables.clear();
        this._created = [];

        for (const [name, value] of Object.entries(this._options.variables ?? {})) {
            this.variables.set(name, value);
        }
    }

    /** The page which the last step acted on, for screenshots */
    private get shownPage() {
        return this._isWebsiteShown && this._website ? this._website : this.xrm.page;
    }

    private async openWebsite(url: string) {
        const base = this._options.portal?.url;

        if (!base && !/^https?:\/\//i.test(url)) {
            throw new Error("Set \"portalUrl\" in d365-test.config.json, or open the website by its full address: Open the website \"https://contoso.powerappsportals.com\"");
        }

        if (!this._website) {
            const browser = this.xrm.context.browser();

            if (!browser) {
                throw new Error("Websites can't be opened with a persistent browser context");
            }

            // Its visitors have nothing to do with the user of D365
            this._website = await (await browser.newContext({ viewport: this.xrm.page.viewportSize() })).newPage();
        }

        await this._website.goto(/^https?:\/\//i.test(url) ? url : `${base!.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`);
    }

    /**
     * Closes the website, if steps opened one. Scenarios do this at their end, call it yourself after using runStep and runSteps.
     */
    async closeWebsite(): Promise<void> {
        await this._website?.context().close().catch(() => undefined);
        this._website = undefined;
    }

    private toStepArg(raw: RawArg, isName: boolean): StepArg {
        if (raw.isVariable) {
            const name = variableName(raw.text)!;

            if (isName) {
                return { text: name, quoted: true, items: [name] };
            }

            const value = lookupVariable(name, this.variables);
            const text = variableToText(value);

            return { text, quoted: true, items: [text], variable: value };
        }

        if (isName) {
            return { text: raw.text, quoted: raw.quoted, items: raw.items };
        }

        return { text: interpolate(raw.text, this.variables), quoted: raw.quoted, items: raw.items.map(item => interpolate(item, this.variables)) };
    }

    /**
     * Tells whether a step expects a table, so that nested lists below it can be read as its rows
     */
    isTableStep = (text: string, language = this._language): boolean => this.registry.isTableStep(text, language);

    /**
     * Runs a single step
     *
     * @param text The sentence, e.g. `Set Account Name to "Contoso"`
     * @param table Table of the step, for steps like "Fill in the form"
     */
    async runStep(text: string, table?: StepTable): Promise<void> {
        await this.execute(text, table, this._options.assertTimeout ?? 5000);
    }

    private async execute(text: string, table: StepTable | undefined, assertTimeout: number): Promise<void> {
        const match = this.registry.match(text, this._language);

        if (!match) {
            throw new UnknownStepError(text.trim(), this.registry.suggest(text));
        }

        if (match.step.needsTable && !table?.rows.length) {
            throw new Error("This step needs a table below it with one row per field:\n  | Field | Value |\n  | --- | --- |\n  | Account Name | Contoso |");
        }

        const names = new Set(match.step.rawArgs ?? []);
        const args: Record<string, StepArg> = {};

        for (const [name, raw] of Object.entries(match.args)) {
            args[name] = name === match.step.conditionArg ? { text: raw.source, quoted: true, items: [raw.source] } : this.toStepArg(raw, names.has(name));
        }

        const context: StepContext = {
            xrm: this.xrm,
            variables: this.variables,
            table,
            assertTimeout,
            artifactsDir: this._options.artifactsDir,
            baselineDir: this._options.baselineDir ?? "__screenshots__",
            updateBaselines: this._options.updateBaselines,
            created: this._created,
            website: {
                page: this._website,
                portal: this._options.portal,
                open: async url => {
                    await this.openWebsite(url);
                    context.website.page = this._website;
                }
            },
            log: this._options.log ?? (() => undefined),
            runCheck: async check => {
                if (!this.registry.matchCondition(check, this._language)) {
                    throw new UnknownStepError(check, this.registry.suggest(check));
                }

                await this.execute(check, undefined, 0);
            },
            ...(this._options.switchUser ? {
                switchUser: async name => {
                    await this._options.switchUser!(name);
                    this._user = name;
                }
            } : {})
        };

        this._isWebsiteShown = match.step.category === "website" && args.target?.text !== "custom";
        await match.step.run(context, args);
    }

    /**
     * Runs several steps and stops at the first one which fails
     *
     * @param steps One step per line, or an array of steps
     * @throws StepFailedError naming the step which failed
     */
    async runSteps(steps: string | Array<string>): Promise<void> {
        for (const step of parseSteps(steps, this.isTableStep)) {
            try {
                await this.runStep(step.text, step.table);
            }
            catch (e) {
                throw new StepFailedError(step.text, undefined, e);
            }
        }
    }

    private async runPhase(steps: Array<ParsedStep>, phase: StepPhase, results: Array<StepResult>, skip: boolean, stopOnFailure: boolean): Promise<StepResult | undefined> {
        let failed: StepResult | undefined;

        for (const step of steps) {
            const result: StepResult = { text: step.text, line: step.line, phase, status: "skipped", durationMs: 0 };

            if (!skip && !(failed && stopOnFailure)) {
                const start = Date.now();

                this._options.listener?.onStepStart?.(step, phase);

                try {
                    const run = () => this.runStep(step.text, step.table);

                    if (this._options.wrapStep) {
                        await this._options.wrapStep(phase === "scenario" ? step.text : `(${phase}) ${step.text}`, run);
                    }
                    else {
                        await run();
                    }

                    result.status = "passed";
                }
                catch (e) {
                    result.status = "failed";
                    result.error = e instanceof Error ? e : new Error(String(e));
                    failed ??= result;
                }

                result.durationMs = Date.now() - start;

                if (this._options.screenshotSteps && this._options.artifactsDir) {
                    const file = path.join(this._options.artifactsDir, "steps", `${randomUUID()}.jpg`);

                    await mkdir(path.dirname(file), { recursive: true });
                    result.screenshot = await this.shownPage.screenshot({ path: file, type: "jpeg", quality: 60 }).then(() => file, () => undefined);
                }
            }

            results.push(result);
            this._options.listener?.onStepEnd?.(result);
        }

        return failed;
    }

    /**
     * Brings the app back into a usable state, whatever the previous scenario left behind
     */
    private async recover(): Promise<void> {
        try {
            const dialog = await this.xrm.Dialog.get();

            if (dialog.isOpen) {
                await this.xrm.Dialog.cancel(2000).catch(() => this.xrm.Dialog.confirm(2000)).catch(() => undefined);
            }

            // Unsaved changes of a failed scenario must not block the navigation of the next one
            await this.xrm.Form.noSubmit().catch(() => undefined);
        }
        catch {
            // Nothing to recover if no page is open yet
        }
    }

    /**
     * Runs one scenario including the background and cleanup steps of its feature. Never throws, the result tells what happened.
     */
    async runScenario(scenario: Scenario, feature?: Feature): Promise<ScenarioResult> {
        const start = Date.now();
        const steps: Array<StepResult> = [];
        const owner: Feature = feature ?? { name: scenario.name, description: "", meta: {}, tags: [], background: [], cleanup: [], scenarios: [scenario] };

        this.resetVariables();
        this._language = owner.meta.language ?? this._options.language;
        this._options.listener?.onScenarioStart?.(scenario, owner);

        let failed: StepResult | undefined;
        let screenshot: string | undefined;
        let tracing: playwright.Tracing | undefined;
        let trace: string | undefined;

        try {
            await this.recover();

            if (this._user) {
                await this._options.switchUser?.();
                this._user = undefined;
            }

            if (this._options.trace && this._options.artifactsDir) {
                // Every user has a context, the trace shows the one of the default user
                const { tracing: own } = this.xrm.context;

                await own.start({ screenshots: true, snapshots: true, title: scenario.name });
                tracing = own;
            }

            if (owner.meta.app) {
                const appId = await this.xrm.Metadata.resolveAppId(owner.meta.app);

                // Steps of the previous scenario may have opened another app
                if (appId !== normalizeGuid(this.xrm.AppId ?? "")) {
                    await this.xrm.Navigation.openAppById(appId);
                }
            }
        }
        catch (e) {
            failed = { text: owner.meta.app ? `Open app "${owner.meta.app}"` : "Prepare the scenario", phase: "background", status: "failed", durationMs: Date.now() - start, error: e instanceof Error ? e : new Error(String(e)) };
            steps.push(failed);
            this._options.listener?.onStepEnd?.(failed);
        }

        failed ??= await this.runPhase(owner.background, "background", steps, false, true);
        failed ??= await this.runPhase(scenario.steps, "scenario", steps, !!failed, true);

        if (failed && this._options.artifactsDir && this._options.screenshotOnFailure !== false) {
            try {
                screenshot = path.join(this._options.artifactsDir, `${fileSafe(owner.name)}--${fileSafe(scenario.name)}.png`);

                await mkdir(this._options.artifactsDir, { recursive: true });
                await this.shownPage.screenshot({ path: screenshot, fullPage: true });
            }
            catch {
                screenshot = undefined;
            }
        }

        // Cleanup always runs, and each cleanup step gets its chance
        if (failed) {
            await this.recover();
        }

        const cleanupFailure = await this.runPhase([...scenario.cleanup, ...owner.cleanup], "cleanup", steps, false, false);

        failed ??= cleanupFailure;

        await this.closeWebsite();

        if (tracing) {
            const file = path.join(this._options.artifactsDir!, "traces", `${fileSafe(owner.name)}--${fileSafe(scenario.name)}-${randomUUID().slice(0, 8)}.zip`);

            trace = await tracing.stop({ path: file }).then(() => file, () => undefined);
        }

        const result: ScenarioResult = {
            name: scenario.name,
            feature: owner.name,
            file: owner.file,
            line: scenario.line,
            tags: [...new Set([...owner.tags, ...scenario.tags])],
            status: failed ? "failed" : "passed",
            durationMs: Date.now() - start,
            steps,
            error: failed?.error,
            failedStep: failed,
            screenshot,
            ...(trace ? { trace } : {})
        };

        this._options.listener?.onScenarioEnd?.(result);

        return result;
    }

    /**
     * Runs all scenarios of a feature, respecting the tags `@skip` and `@only`
     */
    async runFeature(feature: Feature, filter: ScenarioFilter = {}): Promise<FeatureResult> {
        const start = Date.now();
        const include = (filter.tags ?? []).map(normalizeTag);
        const exclude = (filter.excludeTags ?? []).map(normalizeTag);
        const tagsOf = (scenario: Scenario) => [...feature.tags, ...scenario.tags];
        const hasOnly = feature.scenarios.some(s => s.tags.includes("@only"));
        const scenarios: Array<ScenarioResult> = [];

        this._options.listener?.onFeatureStart?.(feature);

        for (const scenario of feature.scenarios) {
            const tags = tagsOf(scenario);

            const selected = (!include.length || include.some(tag => tags.includes(tag)))
                && !exclude.some(tag => tags.includes(tag))
                && (!filter.name || scenario.name.toLowerCase().includes(filter.name.toLowerCase()))
                && (!filter.select || filter.select(scenario, feature));

            if (!selected) {
                continue;
            }

            if (tags.includes("@skip") || (hasOnly && !scenario.tags.includes("@only"))) {
                const skipped: ScenarioResult = { name: scenario.name, feature: feature.name, file: feature.file, line: scenario.line, tags, status: "skipped", durationMs: 0, steps: [] };

                scenarios.push(skipped);
                this._options.listener?.onScenarioEnd?.(skipped);
                continue;
            }

            scenarios.push(await this.runScenario(scenario, feature));
        }

        const result: FeatureResult = { name: feature.name, file: feature.file, durationMs: Date.now() - start, scenarios };

        this._options.listener?.onFeatureEnd?.(result);

        return result;
    }
}
