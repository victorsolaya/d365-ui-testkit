import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * State of a tab
 */
export interface TabState {
    /**
     * Whether the tab is currently visible
     */
    isVisible: boolean;

    /**
     * Whether the tab is currently expanded, i.e. the one that is shown
     */
    isExpanded?: boolean;

    /**
     * Label of the tab
     */
    label?: string;
}

/**
 * Module for interacting with D365 Tabs
 */
export class Tab extends XrmModule {
    /**
     * Opens the specified tab on the form
     *
     * @param tabName Name of the tab to open
     * @returns Promise which fulfills once the tab is open
     */
    open = async (tabName: string) => {
        try {
            await EnsureXrmGetter(this._page);

            await this._page.evaluate((tabName: string) => {
                const xrm = window.oss_FindXrm();
                const tab = xrm.Page.ui.tabs.get(tabName);

                if (!tab) {
                    throw new Error(`Tab '${tabName}' was not found on the form`);
                }

                tab.setDisplayState("expanded");
            }, tabName);

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when opening tab '${tabName}'`, e);
        }
    };

    /**
     * Gets the state of the specified tab
     *
     * @param name Name of the tab to retrieve
     * @returns Promise which fulfills with the current tab state
     */
    get = async (name: string): Promise<TabState> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate((tabName: string) => {
                const xrm = window.oss_FindXrm();
                const tab = xrm.Page.ui.tabs.get(tabName);

                if (!tab) {
                    throw new Error(`Tab '${tabName}' was not found on the form`);
                }

                return {
                    isVisible: tab.getVisible(),
                    isExpanded: tab.getDisplayState() === "expanded",
                    label: tab.getLabel()
                };
            }, name);
        }
        catch (e) {
            throw new RethrownError(`Error when getting tab '${name}'`, e);
        }
    };
}
