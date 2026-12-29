import * as path from "node:path";
import { expect, test as base } from "@playwright/test";
import { createUserSwitch, portalOptions } from "../cli/config";
import type { TestSettings } from "../domain/TestSettings";
import { defaultRegistry } from "../natural/defaults";
import { NaturalRunner } from "../natural/runner";
import { findScenarioFilesSync, loadFeatureSync, parseSteps, ScenarioProblem, validateFeature } from "../natural/scenario";
import { isGuid, normalizeGuid } from "../utils/Text";
import { XrmUiTest } from "../xrm/XrmUITest";

/**
 * How the fixtures connect to Dynamics 365. Set it in playwright.config.ts under `use.d365`.
 */
export interface D365Options {
    /** Url of the environment. Default: `baseURL` of the Playwright config, then the environment variable D365_UI_TEST_URL */
    url?: string;
    /** Name, unique name or id of the app to open. Default: environment variable D365_UI_TEST_APP */
    app?: string;
    /** User for signing in. Default: D365_UI_TEST_USERNAME. Not needed if `storageState` holds a saved session. */
    userName?: string;
    /** Default: D365_UI_TEST_PASSWORD. Never write it into the config file. */
    password?: string;
    /** TOTP secret of the user, if MFA is enforced. Default: D365_UI_TEST_MFA_SECRET */
    mfaSecret?: string;
    /** Hosts besides the ones of Microsoft which may receive the password, e.g. ["adfs.contoso.com"]. Default: D365_UI_TEST_TRUSTED_LOGIN_HOSTS (comma separated) */
    trustedLoginHosts?: Array<string>;
    /** Saved sessions of further test users for the step "As Salesperson", as user: file. Default: .auth/<user>.json, as saved by "d365-test login --as Salesperson" */
    users?: Record<string, string>;
    /** Address of the Power Pages site, for steps like "Open the website". Default: D365_UI_TEST_PORTAL_URL */
    portalUrl?: string;
    /** Timeouts and other behaviour of the testkit */
    settings?: TestSettings;
    /** [5000] How long checks of natural language steps wait for the expected state, in ms */
    assertTimeout?: number;
    /** Variables which are available in every natural language step as {{name}} */
    variables?: Record<string, unknown>;
}

export interface D365Fixtures {
    /** Connection settings, see D365Options */
    d365: D365Options;
    /** App to open for the tests of a file or describe block. Wins over `d365.app`. */
    d365App: string | undefined;
    /** Dynamics 365, signed in and opened in the page of the test */
    xrm: XrmUiTest;
    /** Runs natural language steps. Usually `steps` is all you need. */
    naturalRunner: NaturalRunner;
    /**
     * Runs steps written in plain English or Spanish. Every step shows up as a step in the Playwright report.
     *
     * @example
     * await steps(`
     *     Create a new account
     *     Set Account Name to "Contoso"
     *     Save
     *     The record is saved
     * `);
     */
    steps: (steps: string | Array<string>) => Promise<void>;
}

/**
 * Playwright Test with fixtures for Dynamics 365. Use it instead of the `test` of @playwright/test.
 *
 * @example
 * import { test, expect } from "d365-ui-testkit/playwright";
 *
 * test("credit limit is locked while on credit hold", async ({ xrm, steps }) => {
 *     await steps(`
 *         Create a new account
 *         Set Credit Hold to Yes
 *         Credit Limit is locked
 *     `);
 *
 *     expect(await xrm.Attribute.getValue("creditonhold")).toBe(true);
 * });
 */
export const test = base.extend<D365Fixtures>({
    // The window hands over its own session, so that nobody has to sign in again
    storageState: async ({ storageState }, use) => { await use(storageState ?? process.env.D365_UI_TEST_SESSION); },
    d365: [{}, { option: true }],
    d365App: [undefined, { option: true }],

    xrm: async ({ page, baseURL, d365, d365App }, use) => {
        const url = d365.url ?? baseURL ?? process.env.D365_UI_TEST_URL;

        if (!url) {
            throw new Error("No Dynamics 365 environment is configured. Set use.baseURL (or use.d365.url) in playwright.config.ts, or the environment variable D365_UI_TEST_URL.");
        }

        const xrm = XrmUiTest.fromPage(page, d365.settings);
        const app = d365App ?? d365.app ?? process.env.D365_UI_TEST_APP;
        // With its id, the app is opened right away. A name can only be looked up once we are signed in.
        const appId = app && isGuid(app) ? normalizeGuid(app) : undefined;

        await xrm.open(url, {
            appId,
            userName: d365.userName ?? process.env.D365_UI_TEST_USERNAME,
            password: d365.password ?? process.env.D365_UI_TEST_PASSWORD,
            mfaSecret: d365.mfaSecret ?? process.env.D365_UI_TEST_MFA_SECRET,
            trustedLoginHosts: d365.trustedLoginHosts ?? process.env.D365_UI_TEST_TRUSTED_LOGIN_HOSTS?.split(",")
        });

        if (app && !appId) {
            await xrm.Navigation.openAppByName(app);
        }

        await use(xrm);

        // The page belongs to Playwright Test, this only detaches from it
        await xrm.close();
    },

    naturalRunner: async ({ xrm, d365 }, use, testInfo) => {
        const runner = new NaturalRunner(xrm, {
            assertTimeout: d365.assertTimeout,
            variables: d365.variables,
            switchUser: createUserSwitch(xrm, { users: d365.users }),
            portal: portalOptions(d365.portalUrl),
            artifactsDir: testInfo.outputDir,
            baselineDir: testInfo.snapshotDir,
            updateBaselines: testInfo.config.updateSnapshots === "all",
            wrapStep: (label, run) => base.step(label, run)
        });

        await use(runner);
        await runner.closeWebsite();
    },

    steps: async ({ naturalRunner }, use) => {
        await use(async steps => {
            for (const step of parseSteps(steps, naturalRunner.isTableStep)) {
                await base.step(step.text, () => naturalRunner.runStep(step.text, step.table));
            }
        });
    }
});

export { expect };

export interface DefineScenariosOptions {
    /** The test function to register with, if you extended `test` with fixtures of your own */
    test?: typeof test;
    /** Names of the variables which are set through `use.d365.variables`, so that using them is not reported as a mistake */
    knownVariables?: Array<string>;
}

const describeProblems = (problems: Array<ScenarioProblem>) => problems
    .map(p => `${p.file ?? "scenario"}:${p.line}  ${p.message}${p.step ? `: ${p.step}` : ""}${p.suggestions.length ? `\n    did you mean: ${p.suggestions.join(" | ")}` : ""}`)
    .join("\n");

/**
 * Turns scenario files (*.d365.md) into Playwright tests: one `describe` per file, one test per scenario, one step per sentence.
 * Tags of scenarios become Playwright tags, so `npx playwright test --grep @smoke` works. `@skip` and `@only` are honoured.
 *
 * @param paths Files or folders, relative to the working directory. Folders are searched recursively.
 * @example
 * // tests/scenarios.spec.ts
 * import { defineScenarios } from "d365-ui-testkit/playwright";
 *
 * defineScenarios("scenarios");
 */
export const defineScenarios = (paths: string | Array<string>, options: DefineScenariosOptions = {}): void => {
    const register = options.test ?? test;

    for (const file of findScenarioFilesSync(Array.isArray(paths) ? paths : [paths])) {
        const feature = loadFeatureSync(file, defaultRegistry.isTableStep);
        const problems = validateFeature(feature, defaultRegistry, options.knownVariables);
        // The app is opened by the xrm fixture, so that it is not opened twice
        const { app, ...meta } = feature.meta;
        const runnable = { ...feature, meta };

        register.describe(feature.name || path.basename(file), () => {
            if (app) {
                register.use({ d365App: app });
            }

            if (!feature.scenarios.length) {
                register("is a valid scenario file", () => {
                    throw new Error(describeProblems(problems));
                });
            }

            for (const scenario of feature.scenarios) {
                const tags = [...new Set([...feature.tags, ...scenario.tags])];
                const details = { tag: tags.filter(tag => tag !== "@skip" && tag !== "@only") };
                const own = problems.filter(p => p.scenario === scenario.name);

                if (own.length) {
                    // Reported without starting a browser
                    register(scenario.name, details, () => {
                        throw new Error(`The scenario can't be run:\n${describeProblems(own)}`);
                    });
                    continue;
                }

                const body = async ({ naturalRunner }: Pick<D365Fixtures, "naturalRunner">, testInfo: { attach: (name: string, options: { path: string; contentType: string }) => Promise<void> }) => {
                    const result = await naturalRunner.runScenario(scenario, runnable);

                    if (result.screenshot) {
                        await testInfo.attach("failure", { path: result.screenshot, contentType: "image/png" });
                    }

                    if (result.error) {
                        throw result.error;
                    }
                };

                if (tags.includes("@skip")) {
                    register.skip(scenario.name, details, body);
                }
                else if (tags.includes("@only")) {
                    register.only(scenario.name, details, body);
                }
                else {
                    register(scenario.name, details, body);
                }
            }
        });
    }
};
