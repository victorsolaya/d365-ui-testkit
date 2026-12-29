import { D365Selectors } from "../domain/D365Selectors";
import { sleep } from "../domain/SharedLogic";
import { EnsureXrmGetter, XrmModule } from "./Global";
import { RethrownError } from "../utils/RethrownError";
import { normalizeGuid } from "../utils/Text";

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

                return window.oss_Await(xrm.Page.data.refresh(save)).then(() => undefined);
            }, [saveData]);

            await this.handleDuplicateCheck([refreshPromise], ignoreDuplicateCheck);
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError("Error while refreshing the record", e);
        }
    };

    /**
     * Waits for one of the passed operations to finish and handles the duplicate detection dialog if it shows up in the meantime.
     * If an error dialog shows up, e.g. as a plugin refuses the record, it is closed and an error with its text is thrown.
     *
     * @param promises Operations which might trigger the duplicate detection, e.g. saving
     * @param ignoreDuplicateCheck [false] Whether to ignore duplicates and save anyway. If false, the dialog is closed and an error is thrown
     */
    handleDuplicateCheck = async (promises: Array<Promise<any>>, ignoreDuplicateCheck = false) => {
        const ignoreButton = this._page.locator(D365Selectors.DuplicateDetection.ignore).first();
        const errorDialog = this._page.locator(D365Selectors.ErrorDialog.container).filter({ visible: true }).first();

        let settled = false;
        const operation = Promise.race(promises).finally(() => { settled = true; });

        // While the duplicate dialog is open, the operation stays pending. It must never surface as unhandled rejection.
        operation.catch(() => undefined);

        const closeErrorDialog = () => errorDialog.locator(D365Selectors.ErrorDialog.ok).first().click({ timeout: 1000 }).catch(() => undefined);

        const watchForDialog = async (duplicates: boolean): Promise<boolean> => {
            while (!settled) {
                if (duplicates && await ignoreButton.isVisible().catch(() => false)) {
                    return true;
                }

                if (await errorDialog.isVisible().catch(() => false)) {
                    const details = errorDialog.locator(D365Selectors.ErrorDialog.text).first();
                    const text = ((await details.count()) ? await details.textContent() : await errorDialog.textContent()) ?? "";

                    await closeErrorDialog();
                    throw new Error(text.trim());
                }

                await sleep(100);
            }

            return watchForFailure;
        };

        const watchForFailure = operation.then(() => false, async (e: unknown) => {
            // The dialog may show up shortly after the operation failed, and would block everything which follows
            await closeErrorDialog();
            throw e;
        });

        // The losing one of the race must not surface as unhandled rejection
        watchForFailure.catch(() => undefined);

        // Whichever happens first: the operation finishes, or a dialog blocks it
        const duplicateShown = await Promise.race([watchForFailure, watchForDialog(true)]);

        if (!duplicateShown) {
            return;
        }

        if (ignoreDuplicateCheck) {
            await ignoreButton.click();
            // A plugin may still refuse the record
            await Promise.race([watchForFailure, watchForDialog(false)]);
        }
        else {
            await this._page.locator(D365Selectors.DuplicateDetection.abort).first().click();
            throw new Error("Duplicate records found. Pass true for save parameter 'ignoreDuplicateCheck' for ignore and saving");
        }
    };

    /**
     * Saves the record
     *
     * @param ignoreDuplicateCheck [false] Whether to automatically ignore duplicate check warnings
     * @returns The record which D365 confirmed as saved. Nothing if it did not tell, as the form which is open now can show another one.
     */
    saveAndConfirm = async (ignoreDuplicateCheck = false): Promise<{ id: string; name?: string } | undefined> => {
        try {
            await EnsureXrmGetter(this._page);

            let saved: { id: string; name?: string } | undefined;

            const saveResult = this._page.evaluate((timeout) => {
                const page = window.oss_FindXrm().Page;

                const save = window.oss_Await<any>(page.data.save()).then(
                    result => {
                        const reference = [result?.savedEntityReference].flat()[0];

                        return reference?.id ? { id: String(reference.id), name: reference.name as string | undefined } : undefined;
                    },
                    (e: Error) => {
                        // D365 only says that field requirements are not met, but not of which fields
                        const missing = page.getAttribute()
                            .filter(a => a.getRequiredLevel() === "required" && (a.getValue() === null || a.getValue() === ""))
                            .map(a => a.controls.get()[0]?.getLabel() ?? a.getName());

                        throw missing.length ? new Error(`${e.message} (required fields without a value: ${missing.join(", ")})`) : e;
                    });

                return Promise.race([save, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Timed out after ${timeout}ms while waiting for the record to be saved`)), timeout))]);
            }, this.xrmUiTest.settings.timeout).then(reference => { saved = reference; });

            await this.handleDuplicateCheck([saveResult], ignoreDuplicateCheck);
            // Normal page should switch to idle again
            await this.xrmUiTest.waitForIdleness();

            return saved;
        }
        catch (e) {
            throw new RethrownError("Error while saving", e);
        }
    };

    /**
     * Saves the record and returns the ID (both for quick create and "normal" create)
     *
     * @param ignoreDuplicateCheck [false] Whether to automatically ignore duplicate check warnings
     * @returns The id of the record
     */
    save = async (ignoreDuplicateCheck = false): Promise<string> => {
        const saved = await this.saveAndConfirm(ignoreDuplicateCheck);
        // A quick create form is closed by now, so the current form is the one behind it, or there is none
        const currentId = await this.getId().catch(() => "");

        return saved && normalizeGuid(saved.id) !== normalizeGuid(currentId) ? saved.id : currentId;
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
