import type * as playwright from "playwright";
import type { XrmUiTest } from "./XrmUITest";

/**
 * Makes sure that `window.oss_FindXrm` is available in the page.
 * It returns the Xrm object of UCI, or of the first visible form iframe when used in the legacy web client.
 */
export const EnsureXrmGetter = async (page: playwright.Page) => {
    await page.evaluate(() => {
        if (typeof window.oss_FindXrm === "function") {
            return;
        }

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
                throw new Error("Xrm is not available on this page. Make sure that Dynamics 365 is open and fully loaded (xrmTest.open).");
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
    }
}
