import type * as playwright from "playwright";
import type { XrmUiTest } from "./XrmUITest";

/**
 * Makes sure that `window.oss_FindXrm` is available in the page.
 * It returns the Xrm object of UCI, or of the first visible form iframe when used in the legacy web client.
 *
 * Also adds `window.oss_Await`. Xrm rejects with plain objects such as { errorCode, message }, of which Playwright only passes on "Object".
 * Every promise of Xrm has to go through it, so that the message arrives.
 */
export const EnsureXrmGetter = async (page: playwright.Page) => {
    await page.evaluate(() => {
        if (typeof window.oss_FindXrm === "function") {
            return;
        }

        window.oss_Await = promise => new Promise((resolve, reject) => {
            promise.then(resolve, (e: any) => {
                const text = [e?.title, e?.message].filter(part => typeof part === "string" && part).join(" - ");
                // The text is in the language of the user, only the code is the same for everybody
                const code = typeof e?.errorCode === "number" && e.errorCode ? `0x${(e.errorCode >>> 0).toString(16)}` : "";
                const message = text && code && !text.toLowerCase().includes(code) ? `${text} (${code})` : text;

                reject(e instanceof Error ? e : new Error(message || JSON.stringify(e) || "Unknown error"));
            });
        });

        window.oss_FindXrm = () => {
            const internal = (window.Xrm as any)?.Internal;

            if (internal?.isUci?.()) {
                return window.Xrm;
            }

            const frames = Array.from(document.querySelectorAll("iframe"))
                .filter(f => f.style.visibility !== "hidden")
                .map(f => { try { return (f.contentWindow as any)?.Xrm as Xrm.XrmStatic | undefined; } catch { return undefined; } })
                .filter((xrm): xrm is Xrm.XrmStatic => !!xrm && !!(xrm as any).Page);

            const xrm = frames.length ? frames[0] : window.Xrm;

            if (!xrm) {
                throw new Error("Xrm is not available on this page. Make sure that Dynamics 365 is open and fully loaded (xrmTest.open), and that an app is open (Navigation.openAppByName).");
            }

            return xrm;
        };
    });
};

/**
 * Base class of all modules which interact with D365 through a XrmUiTest instance
 */
export abstract class XrmModule {
    constructor(protected readonly xrmUiTest: XrmUiTest) { }

    /**
     * Always resolves the current page of the XrmUiTest instance, so modules keep working after (re)launching or attaching to another page
     */
    protected get _page(): playwright.Page {
        return this.xrmUiTest.page;
    }
}

declare global {
    interface Window {
        oss_FindXrm: () => Xrm.XrmStatic;
        oss_Await: <T>(promise: PromiseLike<T>) => Promise<T>;
    }
}
