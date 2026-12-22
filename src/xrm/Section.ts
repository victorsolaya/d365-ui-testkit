import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * State of a section
 */
export interface SectionState {
    /**
     * Whether the section is currently visible
     */
    isVisible: boolean;
}

/**
 * Module for interacting with D365 sections
 */
export class Section extends XrmModule {
    /**
     * Gets the state of the specified section
     *
     * @param tabName Name of the parent tab of the section to retrieve
     * @param sectionName Name of the section to retrieve
     * @returns Promise which fulfills with the current section state
     */
    get = async (tabName: string, sectionName: string): Promise<SectionState> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate(([tabName, sectionName]: [string, string]) => {
                const xrm = window.oss_FindXrm();
                const tab = xrm.Page.ui.tabs.get(tabName);

                if (!tab) {
                    throw new Error(`Tab '${tabName}' was not found on the form`);
                }

                const section = tab.sections.get(sectionName);

                if (!section) {
                    throw new Error(`Section '${sectionName}' was not found in tab '${tabName}'`);
                }

                return {
                    isVisible: section.getVisible() && tab.getVisible()
                };
            }, [tabName, sectionName] as [string, string]);
        }
        catch (e) {
            throw new RethrownError(`Error when getting section '${sectionName}'`, e);
        }
    };
}
