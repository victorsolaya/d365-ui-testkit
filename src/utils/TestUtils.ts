import * as fs from "node:fs";
import * as path from "node:path";
import type * as playwright from "playwright";
import { sleep } from "../domain/SharedLogic";
import { generateTotp, TotpOptions } from "./Totp";

class InflightRequests {
    private readonly _requests = new Set<playwright.Request>();

    constructor(private readonly _page: playwright.Page) {
        this._page.on("request", this._onStarted);
        this._page.on("requestfinished", this._onFinished);
        this._page.on("requestfailed", this._onFinished);
    }

    private readonly _onStarted = (request: playwright.Request) => { this._requests.add(request); };
    private readonly _onFinished = (request: playwright.Request) => { this._requests.delete(request); };

    inflightRequests() { return Array.from(this._requests); }

    dispose() {
        this._page.off("request", this._onStarted);
        this._page.off("requestfinished", this._onFinished);
        this._page.off("requestfailed", this._onFinished);
    }
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace TestUtils {
    /**
     * Clear all files in a folder (or matching a specified file ending)
     *
     * @param pathName Folder where files need to be cleaned
     * @param fileEndings Endings which determine which files to delete. Leave empty to delete all. @default undefined
     * @param createIfNotFound Create folder if not found. @default false
     */
    export const clearFiles = async (pathName: string, fileEndings?: Array<string>, createIfNotFound = false): Promise<void> => {
        if (!fs.existsSync(pathName)) {
            if (createIfNotFound) {
                await fs.promises.mkdir(pathName, { recursive: true });
            }

            return;
        }

        const entries = await fs.promises.readdir(pathName, { withFileTypes: true });

        await Promise.all(entries
            .filter(e => e.isFile())
            .filter(e => !fileEndings || fileEndings.some(ending => e.name.endsWith(ending)))
            .map(e => fs.promises.unlink(path.resolve(pathName, e.name)))
        );
    };

    /**
     * Take screenshots on function failure. Useful for taking screenshots for failed tests. Will rethrow the error.
     *
     * @param pageGetter Function returning the page object of the current playwright session
     * @param filePath Path where the screenshot should be saved on failure. Has to include file ending such as .png.
     * @param func Your actual test
     * @example
     * test("Open UCI", TestUtils.takeScreenShotOnFailure(() => page, "./reports/openUci.png", async () => {
     *     return xrmTest.Navigation.openAppById("default365");
     * }));
     */
    export const takeScreenShotOnFailure = (pageGetter: () => playwright.Page | undefined, filePath: string, func: () => void | Promise<void>): (() => Promise<void>) => {
        return async () => {
            try {
                await func();
            }
            catch (e) {
                // Page can be undefined in case playwright fails to start. Accessing it to take a screenshot would fail and overwrite the root exception
                try {
                    const page = pageGetter();

                    if (page && !page.isClosed()) {
                        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
                        console.log("Saving error screenshot to " + filePath);
                        await page.screenshot({ path: filePath });
                    }
                }
                catch (screenshotError) {
                    console.log(`Failed to save error screenshot: ${(screenshotError as Error)?.message}`);
                }

                throw e;
            }
        };
    };

    /**
     * Checks for a file to exist. Useful for validating if playwright downloads succeeded.
     *
     * @param page playwright page object for current session. Not needed anymore, pass undefined if you have none at hand.
     * @param pathName Folder path to search
     * @param fileEndings File ending to search for. Can be full name as well
     * @param sleepTime [500] Time to wait between checks
     * @param numberOfTries [10] Number of tries to do
     */
    export const checkForFile = async (page: playwright.Page | undefined, pathName: string, fileEndings: Array<string>, sleepTime = 500, numberOfTries = 10): Promise<boolean> => {
        for (let tries = 0; tries < numberOfTries; tries++) {
            const files = fs.existsSync(pathName) ? await fs.promises.readdir(pathName) : [];

            if (files.some(f => fileEndings.some(e => f.endsWith(e)))) {
                return true;
            }

            await sleep(sleepTime);
        }

        throw new Error(`Tried ${numberOfTries} times to find a file ending with ${fileEndings.join(", ")} in ${pathName}, aborting`);
    };

    /**
     * If you come across network timeouts when using this library, you can use this function for finding out which requests were causing this.
     *
     * @param page The page object for the current session
     * @param func The function call that causes the navigation timeout
     * @example await TestUtils.trackTimedOutRequest(page, () => xrmTest.Navigation.openAppById("d365default"));
     */
    export const trackTimedOutRequest = async <T>(page: playwright.Page, func: () => T | Promise<T>): Promise<T> => {
        const tracker = new InflightRequests(page);

        try {
            return await func();
        }
        catch (e) {
            console.log("Navigation failed: " + (e as Error)?.message);
            console.log(tracker.inflightRequests().map(request => "  " + request.url()).join("\n"));

            throw e;
        }
        finally {
            tracker.dispose();
        }
    };

    /**
     * Generates the current one time password for an authenticator secret. This is what D365-UI-Test uses for MFA logins.
     *
     * @param secret Base32 secret of the authenticator registration
     */
    export const generateOtp = (secret: string, options?: TotpOptions): string => generateTotp(secret, options);
}
