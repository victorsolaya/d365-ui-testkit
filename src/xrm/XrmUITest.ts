import * as playwright from "playwright";
import { RethrownError } from "../utils/RethrownError";
import { Navigation } from "./Navigation";
import { Process } from "./Process";
import { Timeline } from "./Timeline";
import { Entity } from "./Entity";
import { Dialog } from "./Dialog";
import { Control } from "./Control";
import { Attribute } from "./Attribute";
import { Grid } from "./Grid";
import { SubGrid } from "./SubGrid";
import { Form } from "./Form";
import { Button } from "./Button";
import { Tab } from "./Tab";
import { TestSettings } from "../domain/TestSettings";
import { Section } from "./Section";
import { sleep } from "../domain/SharedLogic";
import { WebApi } from "./WebApi";
import { Metadata } from "./Metadata";
import { LoginError, OpenProperties, performLogin } from "./Login";

import type { NaturalRunner } from "../natural/runner";

export { OpenProperties, LoginError } from "./Login";

export type BrowserName = "chromium" | "firefox" | "webkit";

/**
 * Settings after applying the defaults
 */
export type ResolvedTestSettings = TestSettings & Required<Pick<TestSettings, "timeout" | "settleTime" | "pollInterval" | "loginRetries">>;

/**
 * Main class for testing in D365
 */
export class XrmUiTest {
    private _browser?: playwright.Browser;
    private _context?: playwright.BrowserContext;
    private _page?: playwright.Page;
    private _ownsBrowser = false;

    private _crmUrl?: string;
    private _appId?: string;

    private _navigation?: Navigation;
    private _entity?: Entity;
    private _dialog?: Dialog;
    private _control?: Control;
    private _attribute?: Attribute;
    private _form?: Form;
    private _grid?: Grid;
    private _subGrid?: SubGrid;
    private _button?: Button;
    private _process?: Process;
    private _timeline?: Timeline;
    private _tab?: Tab;
    private _section?: Section;
    private _webApi?: WebApi;
    private _metadata?: Metadata;

    /**
     * Settings for D365-UI-Test behavior
     */
    private _settings: ResolvedTestSettings = {
        /**
         * Default navigation timeout to use on operations
         *
         * @default 60000 (60 seconds)
         */
        timeout: 60 * 1000,

        /**
         * Default settle time to use for waiting until an idle page becomes settled
         * @default 2000 (2 seconds)
         */
        settleTime: 2 * 1000,

        pollInterval: 200,

        loginRetries: 3
    };

    /**
     * Construct a new instance of XrmUiTest
     * @param settings Define certain behaviour settings optionally. If not passed, defaults will be used
     */
    constructor(settings?: TestSettings) {
        if (settings) {
            this.settings = settings;
        }
    }

    /**
     * Creates an instance which uses a page you already have, e.g. the `page` fixture of Playwright Test.
     *
     * @param page Page to run D365 in
     * @param settings Define certain behaviour settings optionally
     * @example const xrmTest = XrmUiTest.fromPage(page);
     */
    static fromPage(page: playwright.Page, settings?: TestSettings): XrmUiTest {
        return new XrmUiTest(settings).attach(page);
    }

    /**
     * Default settings for various actions such as navigation
     */
    get settings(): ResolvedTestSettings {
        return this._settings;
    }

    /**
     * Update settings
     */
    set settings(value: TestSettings | undefined) {
        if (!value) {
            return;
        }

        // Explicit undefined values must not overwrite our defaults
        const defined = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));

        this._settings = { ...this._settings, ...defined };
    }

    /**
     * Gets the browser object that was generated when launching playwright
     */
    get browser() {
        return this._browser as playwright.Browser;
    }

    /**
     * Gets the browser context object
     */
    get context() {
        return this._context as playwright.BrowserContext;
    }

    /**
     * Gets the page object that was generated when connecting to D365
     */
    get page(): playwright.Page {
        if (!this._page) {
            throw new Error("There is no browser page yet. Call 'launch' first, or 'attach' to use an existing page.");
        }

        return this._page;
    }

    /**
     * Gets the D365 base URL
     */
    get crmUrl() {
        return this._crmUrl as string;
    }

    /**
     * Gets the subfunctions for navigating in D365
     */
    get Navigation() {
        return this._navigation ??= new Navigation(this);
    }

    /**
     * Gets the subfunctions for using ribbon buttons in D365
     */
    get Button() {
        return this._button ??= new Button(this);
    }

    /**
     * Gets the subfunctions for interacting with the record in D365
     */
    get Entity() {
        return this._entity ??= new Entity(this);
    }

    /**
     * Gets the subfunctions for interacting with attributes in D365, for example getting or setting values
     */
    get Attribute() {
        return this._attribute ??= new Attribute(this);
    }

    /**
     * Gets the subfunctions for interacting with controls in D365, for example getting visibility or disable states
     */
    get Control() {
        return this._control ??= new Control(this);
    }

    /**
     * Gets the subfunctions for interacting with dialogs in D365, for example confirm dialogs
     */
    get Dialog() {
        return this._dialog ??= new Dialog(this);
    }

    /**
     * Gets the subfunctions for interacting with forms in D365, for example opening different forms
     */
    get Form() {
        return this._form ??= new Form(this);
    }

    /**
     * Gets the subfunctions for interacting with grids / entity lists in D365, for example opening specific records
     */
    get Grid() {
        return this._grid ??= new Grid(this);
    }

    /**
     * Gets the subfunctions for interacting with subgrids in D365, for example refreshing or opening specific records
     */
    get SubGrid() {
        return this._subGrid ??= new SubGrid(this);
    }

    /**
     * Gets the subfunctions for business process flows, for example moving to the next stage
     */
    get Process() {
        return this._process ??= new Process(this);
    }

    /**
     * Gets the subfunctions for the timeline of a record, for example adding a note
     */
    get Timeline() {
        return this._timeline ??= new Timeline(this);
    }

    /**
     * Gets the subfunctions for interacting with tabs in D365, for example to open one
     */
    get Tab() {
        return this._tab ??= new Tab(this);
    }

    /**
     * Gets the subfunctions for interacting with sections in D365, for example getting its visibility state
     */
    get Section() {
        return this._section ??= new Section(this);
    }

    /**
     * Gets the subfunctions for interacting with the D365 WebApi using Xrm.WebApi
     */
    get WebApi() {
        return this._webApi ??= new WebApi(this);
    }

    /**
     * Gets the subfunctions for looking up apps, tables and records by their display names
     */
    get Metadata() {
        return this._metadata ??= new Metadata(this);
    }

    /**
     * Gets the currently opened AppId
     */
    get AppId() {
        return this._appId;
    }

    /**
     * Sets the currently opened AppId. Is set automatically by calling Navigation.openAppById
     */
    set AppId(value) {
        this._appId = value;
    }

    /**
     * Function for launching a playwright instance
     *
     * @param {string} [browser] [chromium] Decide which browser to launch, options are chromium, firefox or webkit
     * @param {playwright.launchOptions} [launchOptions] Launch options for launching playwright. Will be used for calling playwright.launch.
     * @param {playwright.BrowserContextOptions} [contextOptions] Options for the browser context, for example `storageState` for reusing a saved session
     * @returns {Array<playwright.Browser, playwright.BrowserContext, playwright.Page>} Started browser instance, browser context and page
     * @remarks viewport in contextOptions is preset to null for using your clients default resolution. Overwrite viewport to change.
     * The environment variables D365_UI_TEST_BROWSER_CHANNEL (e.g. "msedge" for using the installed Edge) and
     * D365_UI_TEST_BROWSER_PATH (path to a browser executable) are used as defaults when set.
     */
    launch = async (browser: BrowserName = "chromium",
        launchOptions?: playwright.LaunchOptions,
        contextOptions?: playwright.BrowserContextOptions
    ): Promise<[playwright.Browser, playwright.BrowserContext, playwright.Page]> => {
        const channel = process.env.D365_UI_TEST_BROWSER_CHANNEL;
        const executablePath = process.env.D365_UI_TEST_BROWSER_PATH;

        this._browser = await playwright[browser].launch({
            ...(channel ? { channel } : {}),
            ...(executablePath ? { executablePath } : {}),
            ...launchOptions
        });

        this._context = await this._browser.newContext({ viewport: null, ...contextOptions });
        this._page = await this._context.newPage();
        this._ownsBrowser = true;

        return [this._browser, this._context, this._page];
    };

    /**
     * Use an existing page instead of launching a browser. This is how you combine D365-UI-Test with Playwright Test.
     *
     * @param page The page to use for all further actions
     * @returns This instance, for chaining
     */
    attach = (page: playwright.Page): this => {
        this._page = page;
        this._context = page.context();
        this._browser = this._context.browser() ?? undefined;
        this._ownsBrowser = false;

        return this;
    };

    /**
     * Checks whether the UCI is loaded and currently has no pending operations
     */
    isIdle = async (): Promise<boolean> => {
        try {
            return await this.page.evaluate(() => (window as any).UCWorkBlockTracker?.isAppIdle?.() === true);
        }
        catch {
            // The execution context is destroyed while navigating, which simply means that we are busy
            return false;
        }
    };

    /**
     * Without an app, D365 shows the list of apps. It is no app itself, so Xrm and the idle state might not be available there.
     */
    private isAppSelection = async (): Promise<boolean> => {
        try {
            return await this.page.evaluate(host => location.host === host
                && document.readyState === "complete"
                && !(window as any).UCWorkBlockTracker
                && (/[?&]pagetype=apps\b/i.test(location.search) || /^\/apps\b/i.test(location.pathname) || !!document.querySelector("iframe#AppLandingPage, iframe[name='AppLandingPage']")),
            new URL(this.crmUrl).host);
        }
        catch {
            return false;
        }
    };

    /**
     * Waits for all pending UCI operations to settle
     *
     * @param timeout Time in ms after which waiting is aborted. Defaults to the timeout of the settings.
     */
    waitForIdleness = async (timeout = this.settings.timeout): Promise<void> => {
        const deadline = Date.now() + timeout;
        let idleSince: number | undefined;
        let hints = 0;

        for (;;) {
            // The limit is for dialogs which stay open
            if (this.settings.closeHints && hints < 5 && await this.Dialog.closeHint()) {
                hints++;
                idleSince = undefined;
            }

            const isIdle = await this.isIdle();
            const now = Date.now();

            if (isIdle) {
                idleSince ??= now;

                if (now - idleSince >= this.settings.settleTime) {
                    this.logIfDebug(`Page has been idle for ${now - idleSince} ms, resolving`);
                    return;
                }
            }
            else {
                if (idleSince !== undefined) {
                    this.logIfDebug("Page became busy again, resetting settle time");
                }

                idleSince = undefined;
            }

            if (now >= deadline) {
                throw new Error(`Timed out after ${timeout}ms while waiting for D365 to become idle. Current URL: ${this.page.url()}`);
            }

            await sleep(this.settings.pollInterval);
        }
    };

    /**
     * Waits until an app is loaded. Without anything in the cache, D365 is busy for about 40 seconds, so this gets twice the usual time.
     */
    waitForAppLoad = async (): Promise<void> => this.waitForIdleness(this.settings.timeout * 2);

    /**
     * Builds the URL for opening D365, optionally in a specific app
     */
    buildUrl = (url: string, appId?: string) => {
        const baseUrl = url.replace(/\/+$/, "").replace(/\/main\.aspx.*$/i, "");

        return `${baseUrl}/main.aspx?forceUCI=1${(appId ? `&appid=${appId}` : "")}${(this.settings.performanceMode ? "&perf=true" : "")}`;
    };

    /**
     * Opens your D365 organization and logs you in
     *
     * @param { String } url Url of your D365 organization
     * @param { Object } extendedProperties Options for logging in. Pass user name and password for logging in explicitly, add mfaSecret if MFA is required. If you launched with a saved session (storageState) or use SSO, nothing has to be passed. If you have a custom authentication page, you should pass userNameFieldSelector if user name has to be reentered and passwordFieldSelector for password entry. These are css selectors for the inputs.
     * @returns {void} Resolves as soon as D365 is logged in and open
     */
    open = async (url: string, extendedProperties: OpenProperties = {}): Promise<void> => {
        if (!url) {
            throw new Error("No D365 url was passed. Pass the url of your organization, e.g. https://yourorg.crm4.dynamics.com");
        }

        this._crmUrl = url.replace(/\/+$/, "").replace(/\/main\.aspx.*$/i, "");
        this._appId = extendedProperties.appId ?? /[?&]appid=([^&#]+)/i.exec(url)?.[1];

        const navigationUrl = this.buildUrl(this._crmUrl, this._appId);
        const retries = Math.max(0, this.settings.loginRetries);

        for (let attempt = 0; ; attempt++) {
            let appSelectionSince: number | undefined;

            // An app which is still loading may look like the list of apps for a moment, so it has to stay like that
            const isAppReady = async () => {
                if (await this.isIdle()) {
                    return true;
                }

                appSelectionSince = (await this.isAppSelection()) ? appSelectionSince ?? Date.now() : undefined;

                return appSelectionSince !== undefined && Date.now() - appSelectionSince >= this.settings.settleTime;
            };

            try {
                await this.page.goto(navigationUrl, { waitUntil: "load", timeout: this.settings.timeout });

                await performLogin({
                    page: this.page,
                    properties: extendedProperties,
                    crmUrl: this._crmUrl,
                    // Includes loading the app, see waitForAppLoad
                    timeout: this.settings.timeout * 2,
                    isAppReady,
                    log: message => this.logIfDebug(message)
                });

                if (!(await this.isAppSelection())) {
                    await this.waitForAppLoad();
                }

                return;
            }
            catch (e) {
                // Wrong credentials won't get better by retrying, but might lock the account
                if (e instanceof LoginError || attempt >= retries) {
                    throw e;
                }

                const waitTime = 5000 * (attempt + 1);

                console.log(`Failed to log in (${(e as Error)?.message}), waiting ${waitTime}ms and retrying. Try number ${attempt + 1}`);
                await sleep(waitTime);
            }
        }
    };

    /**
     * Saves the current session (cookies and local storage) to a file. Pass the file as `storageState` in the context options of `launch`
     * for skipping the login in further runs.
     *
     * @param path File to save the session to. Treat this file like a password and never commit it.
     * @example
     * await xrmTest.saveSession(".auth/d365.json");
     * // Later on
     * await xrmTest.launch("chromium", { headless: true }, { storageState: ".auth/d365.json" });
     * await xrmTest.open(url);
     */
    saveSession = async (path: string): Promise<void> => {
        await this.context.storageState({ path, indexedDB: true });
    };

    /**
     * Executes test steps which are written in plain English or Spanish.
     *
     * @param steps One step per line, or an array of steps
     * @example
     * await xrmTest.runSteps(`
     *     Open new account form
     *     Set "Account Name" to "Contoso"
     *     Save
     *     Check that "Account Name" is "Contoso"
     * `);
     */
    runSteps = async (steps: string | Array<string>): Promise<void> => {
        // Loaded on demand, as the natural language engine itself depends on this class
        const { NaturalRunner } = await import("../natural/runner.js");

        this._naturalRunner ??= new NaturalRunner(this);
        await this._naturalRunner.runSteps(steps);
    };

    private _naturalRunner?: NaturalRunner;
    /** Sessions which are open at the same time, by the file of their user. The one we started with has no file. */
    private readonly _sessions = new Map<string | undefined, { context: playwright.BrowserContext; page: playwright.Page; appId?: string }>();
    private _sessionFile?: string;

    /**
     * Continues as another user, whose session was saved with saveSession or "d365-test login --as". The sessions stay open side by side,
     * so switching back returns to the page where the other user was.
     *
     * @param path File with the saved session. If left out, the user we started with continues.
     * @example await xrmTest.useSession(".auth/Manager.json");
     */
    useSession = async (path?: string): Promise<void> => {
        if (path === this._sessionFile) {
            return;
        }

        const previous = { context: this.context, page: this.page, appId: this._appId };
        const known = this._sessions.get(path);

        this._sessions.set(this._sessionFile, previous);

        try {
            if (known) {
                this._context = known.context;
                this._page = known.page;
                this._appId = known.appId;
            }
            else {
                if (!this._browser || !this._crmUrl) {
                    throw new Error("Open D365 as the first user before switching to another one");
                }

                const timeZone = await previous.page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);

                this._context = await this._browser.newContext({
                    viewport: previous.page.viewportSize(),
                    storageState: path,
                    // Chromium does not accept its own name for a time zone which it doesn't know
                    ...(timeZone && timeZone !== "Etc/Unknown" ? { timezoneId: timeZone } : {})
                });
                this._page = await this._context.newPage();
                await this.open(this._crmUrl, { appId: this._appId });
            }
        }
        catch (e) {
            if (!known && this._context !== previous.context) {
                await this._context?.close().catch(() => undefined);
            }

            this._context = previous.context;
            this._page = previous.page;
            this._appId = previous.appId;

            throw new RethrownError(`Error when switching to the session '${path ?? "of the first user"}'`, e);
        }

        this._sessionFile = path;
        // Another user may have another language and other permissions
        this.Metadata.clearCache();
    };

    /**
     * Closes the playwright browser session. If you attached to an existing page, nothing is closed, as it does not belong to us.
     */
    close = async () => {
        if (this._context && this._page) {
            this._sessions.set(this._sessionFile, { context: this._context, page: this._page });
        }

        // All except the one of the first user, which may not belong to us
        for (const [file, { context }] of this._sessions) {
            if (file) {
                await context.close().catch(() => undefined);
            }
        }

        this._sessions.clear();
        this._sessionFile = undefined;

        if (this._ownsBrowser && this._browser) {
            await this._browser.close();
        }

        this._browser = undefined;
        this._context = undefined;
        this._page = undefined;
    };

    private logIfDebug(message: string) {
        if (this.settings.debugMode) {
            console.log(message);
        }
    }
}
