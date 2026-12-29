import * as playwright from "playwright";

/**
 * Selectors of the default Power Pages sign in page. Override them if your portal uses a customized sign in page.
 */
export const PortalSelectors = {
    userName: "#Username",
    password: "#PasswordValue, #Password",
    signInPath: "/SignIn"
};

/**
 * Main class for testing in Portals / Power Pages
 */
export class PortalUiTest {
    private _browser?: playwright.Browser;
    private _context?: playwright.BrowserContext;
    private _page?: playwright.Page;
    private _portalUrl?: string;
    private _ownsBrowser = false;

    get browser() {
        return this._browser as playwright.Browser;
    }

    get context() {
        return this._context as playwright.BrowserContext;
    }

    get page(): playwright.Page {
        if (!this._page) {
            throw new Error("There is no browser page yet. Call 'launch' first, or 'attach' to use an existing page.");
        }

        return this._page;
    }

    /**
     * Function for launching a playwright instance
     *
     * @param {string} [browser] [chromium] Decide which browser to launch, options are chromium, firefox or webkit
     * @param {playwright.launchOptions} [launchOptions] Launch options for launching playwright. Will be used for calling playwright.launch.
     * @returns {Array<playwright.Browser, playwright.BrowserContext, playwright.Page} Started browser instance, browser context, page
     * @remarks viewport in contextOptions is preset to null for using your clients default resolution. Overwrite viewport to change.
     */
    launch = async (browser: "chromium" | "firefox" | "webkit" = "chromium",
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
     * Use an existing page instead of launching a browser, e.g. the page fixture of Playwright Test
     *
     * @param page The page to use for all further actions
     */
    attach = (page: playwright.Page): this => {
        this._page = page;
        this._context = page.context();
        this._browser = this._context.browser() ?? undefined;
        this._ownsBrowser = false;

        return this;
    };

    /**
     * Open the portals instance by url
     *
     * @param {string} [url] Url of the portal you wish to open
     */
    open = async (url: string) => {
        this._portalUrl = url.replace(/\/+$/, "");

        await this.page.goto(this._portalUrl, { waitUntil: "networkidle" });
    };

    /**
     * Log in as portal user
     *
     * @param {string} userName User name of the user to log in
     * @param {string} password Password of the user to log in
     * @param {string} [url] Url of the portal, if it was not opened with 'open'
     */
    login = async (userName: string, password: string, url?: string) => {
        this._portalUrl = url?.replace(/\/+$/, "") ?? this._portalUrl;

        if (!this._portalUrl) {
            throw new Error("Call 'open' with the url of your portal before logging in");
        }

        await this.page.goto(`${this._portalUrl}${PortalSelectors.signInPath}`, { waitUntil: "networkidle" });

        await this.page.locator(PortalSelectors.userName).first().fill(userName);

        const passwordField = this.page.locator(PortalSelectors.password).first();
        // Messages of Playwright contain what was to be typed
        await passwordField.fill(password).catch(() => { throw new Error("The password field of the sign in page could not be filled in"); });

        await passwordField.press("Enter");

        try {
            // A successful login always leaves the sign in page
            const left = this.page.waitForURL(url => !url.pathname.toLowerCase().includes(PortalSelectors.signInPath.toLowerCase()), { waitUntil: "networkidle" });
            const refused = this.page.locator(".validation-summary-errors").first().waitFor().then(() => { throw new Error("The sign in page shows an error"); });

            // Whichever is slower gives up later, which nobody waits for
            left.catch(() => undefined);
            refused.catch(() => undefined);
            await Promise.race([left, refused]);
        }
        catch (e) {
            const validation = await this.page.locator(".validation-summary-errors, .alert-danger").first().textContent({ timeout: 1000 }).catch(() => undefined);

            throw new Error(`Portal login failed${validation ? `: ${validation.trim()}` : ", the sign in page did not redirect"}`, { cause: e });
        }
    };

    /**
     * Shut down
     */
    close = async () => {
        if (this._ownsBrowser && this._browser) {
            await this._browser.close();
        }

        this._browser = undefined;
        this._context = undefined;
        this._page = undefined;
    };
}
