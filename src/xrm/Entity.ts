import { D365Selectors } from "../domain/D365Selectors";
import { sleep } from "../domain/SharedLogic";
import { EnsureXrmGetter, XrmModule } from "./Global";
import { RethrownError } from "../utils/RethrownError";

/**
 * Module for interacting with D365 entity records
 */
export class Entity extends XrmModule {
    /**
     * Sets all attributes to submit mode none. This is useful if you don't want to save and just change the page. No prompt for unsaved data will open.
     *
     * @returns Promise which resolves once all attribute submit modes are set
     * @deprecated Use Form.noSubmit instead
     */
    noSubmit = async () => {
        return this.xrmUiTest.Form.noSubmit();
    };

    /**
     * Refreshes the current form record
     *
     * @param saveData Whether to save any unsubmitted data
     * @param ignoreDuplicateCheck [false] Whether to automatically ignore duplicate check warnings
     */
    refresh = async (saveData: boolean, ignoreDuplicateCheck = false) => {
        try {
            await EnsureXrmGetter(this._page);

            const refreshPromise = this._page.evaluate(([save]) => {
                const xrm = window.oss_FindXrm();

                return new Promise<void>((resolve, reject) => {
                    xrm.Page.data.refresh(save).then(() => resolve(), reject);
                });
            }, [saveData]);

            await this.handleDuplicateCheck([refreshPromise], ignoreDuplicateCheck);
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError("Error while refreshing the record", e);
        }
    };

    /**
     * Waits for one of the passed operations to finish and handles the duplicate detection dialog if it shows up in the meantime
     *
     * @param promises Operations which might trigger the duplicate detection, e.g. saving
     * @param ignoreDuplicateCheck [false] Whether to ignore duplicates and save anyway. If false, the dialog is closed and an error is thrown
     */
    handleDuplicateCheck = async (promises: Array<Promise<any>>, ignoreDuplicateCheck = false) => {
        const ignoreButton = this._page.locator(D365Selectors.DuplicateDetection.ignore).first();

        let settled = false;
        const operation = Promise.race(promises).finally(() => { settled = true; });

        // While the duplicate dialog is open, the operation stays pending. It must never surface as unhandled rejection.
        operation.catch(() => undefined);

        const watchForDialog = async (): Promise<boolean> => {
            while (!settled) {
                if (await ignoreButton.isVisible().catch(() => false)) {
                    return true;
                }

                await sleep(100);
            }

            return false;
        };

        // Whichever happens first: the operation finishes, or the duplicate dialog blocks it
        const duplicateShown = await Promise.race([operation.then(() => false), watchForDialog()]);

        if (!duplicateShown) {
            return;
        }

        if (ignoreDuplicateCheck) {
            await ignoreButton.click();
            await operation;
        }
        else {
            await this._page.locator(D365Selectors.DuplicateDetection.abort).first().click();
            throw new Error("Duplicate records found. Pass true for save parameter 'ignoreDuplicateCheck' for ignore and saving");
        }
    };

    /**
     * Saves the record and returns the ID (both for quick create and "normal" create)
     *
     * @param ignoreDuplicateCheck [false] Whether to automatically ignore duplicate check warnings
     * @returns The id of the record
     */
    save = async (ignoreDuplicateCheck = false): Promise<string> => {
        try {
            await EnsureXrmGetter(this._page);

            const quickCreateNotification = this._page.locator(D365Selectors.QuickCreate.savedNotification).first();

            const saveResult = this._page.evaluate(() => {
                const xrm = window.oss_FindXrm();

                return new Promise<void>((resolve, reject) => {
                    xrm.Page.data.save().then(() => resolve(), reject);
                });
            });

            const promises = [
                // This is the id of the notification that gets shown once a quick create record is saved
                quickCreateNotification.waitFor({ state: "attached", timeout: this.xrmUiTest.settings.timeout }),
                saveResult
            ];

            // The notification never shows up for normal forms, its timeout must not surface as unhandled rejection
            promises[0].catch(() => undefined);

            await this.handleDuplicateCheck(promises, ignoreDuplicateCheck);
            // Normal page should switch to idle again
            await this.xrmUiTest.waitForIdleness();

            if (await quickCreateNotification.count()) {
                const id = await quickCreateNotification.getAttribute("id");

                if (id) {
                    return id.slice("quickcreate_".length);
                }
            }

            return await this.getId();
        }
        catch (e) {
            throw new RethrownError("Error while saving", e);
        }
    };

    /**
     * Get the id of the currently opened record
     *
     * @returns Promise which resolves with the id
     */
    getId = async () => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const xrm = window.oss_FindXrm();

            return xrm.Page.data.entity.getId();
        });
    };

    /**
     * Get the logical name of the currently opened record
     *
     * @returns Promise which resolves with the name
     */
    getEntityName = async () => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const xrm = window.oss_FindXrm();

            return xrm.Page.data.entity.getEntityName();
        });
    };

    /**
     * Get the entity reference of the currently opened record
     *
     * @returns Promise which resolves with the entity reference
     */
    getEntityReference = async () => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const xrm = window.oss_FindXrm();
            const reference = xrm.Page.data.entity.getEntityReference();

            return { entityType: reference.entityType, id: reference.id, name: reference.name };
        });
    };

    /**
     * Delete the current record
     *
     * @returns Promise which resolves once deletion is done
     * @remarks Delete button on form will be used
     */
    delete = async () => {
        try {
            await this.xrmUiTest.Button.click({ custom: D365Selectors.CommandBar.delete });
            await this.xrmUiTest.Dialog.confirm();
        }
        catch (e) {
            throw new RethrownError("Error while deleting the record", e);
        }
    };

    /**
     * Deactivate the current record
     *
     * @returns Promise which resolves once deactivation is done
     * @remarks Deactivate button on form will be used
     */
    deactivate = async () => {
        try {
            await this.xrmUiTest.Button.click({ custom: D365Selectors.CommandBar.deactivate });
            await this.confirmStateChange();
        }
        catch (e) {
            throw new RethrownError("Error while deactivating the record", e);
        }
    };

    /**
     * Activate the current record
     *
     * @returns Promise which resolves once activation is done
     * @remarks Activate button on form will be used
     */
    activate = async () => {
        try {
            await this.xrmUiTest.Button.click({ custom: D365Selectors.CommandBar.activate });
            await this.confirmStateChange();
        }
        catch (e) {
            throw new RethrownError("Error while activating the record", e);
        }
    };

    private confirmStateChange = async () => {
        await this._page.locator(`${D365Selectors.SetStateDialog.ok}, ${D365Selectors.PopUp.confirm}`).filter({ visible: true }).first().click({ timeout: this.xrmUiTest.settings.timeout });
        await this.xrmUiTest.waitForIdleness();
    };
}
