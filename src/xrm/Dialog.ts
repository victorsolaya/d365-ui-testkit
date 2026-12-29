import { D365Selectors } from "../domain/D365Selectors";
import { XrmModule } from "./Global";

/**
 * Information on the dialog which is currently open
 */
export interface DialogState {
    isOpen: boolean;
    title?: string;
    text?: string;
}

/**
 * Module for interacting with D365 dialogs, such as confirm and alert dialogs
 */
export class Dialog extends XrmModule {
    private firstVisible = async (selector: string) => {
        const candidates = this._page.locator(selector);
        const count = await candidates.count();

        for (let i = 0; i < count; i++) {
            if (await candidates.nth(i).isVisible()) {
                return candidates.nth(i);
            }
        }

        return undefined;
    };

    private clickButton = async (selector: string, action: string, timeout?: number) => {
        const button = this._page.locator(selector).filter({ visible: true }).first();

        try {
            await button.click({ timeout: timeout ?? this.xrmUiTest.settings.timeout });
        }
        catch (e) {
            throw new Error(`Failed to ${action} the dialog, no matching button became available: ${(e as Error)?.message}`, { cause: e });
        }

        await this.xrmUiTest.waitForIdleness();
    };

    /**
     * Gets title and text of the dialog which is currently shown
     *
     * @returns State with isOpen false if no dialog is shown
     */
    get = async (): Promise<DialogState> => {
        const container = await this.firstVisible(D365Selectors.PopUp.container);

        if (!container) {
            return { isOpen: false };
        }

        const read = async (selector: string) => {
            const element = container.locator(selector).first();

            return (await element.count()) ? ((await element.textContent()) ?? "").trim() : undefined;
        };

        return {
            isOpen: true,
            title: await read(D365Selectors.PopUp.title),
            text: await read(D365Selectors.PopUp.text) ?? ((await container.textContent()) ?? "").trim()
        };
    };

    /**
     * Closes a hint on new features or another message of Microsoft which covers the app, i.e. a hint, or a dialog which only has an icon for closing.
     * Errors and other dialogs which have a button with a text stay open.
     *
     * @returns Whether there was one
     */
    closeHint = async (): Promise<boolean> => {
        const button = this._page.locator(D365Selectors.PopUp.hint)
            .filter({ hasNot: this._page.locator("button").filter({ hasText: /\S/ }) })
            .or(this._page.locator(D365Selectors.PopUp.bubble))
            .filter({ visible: true })
            .locator("button").filter({ hasNotText: /\S/, visible: true }).first();

        return await button.isVisible() && button.click({ timeout: 5000 }).then(() => true, () => false);
    };

    /**
     * Confirms the current dialog, i.e. clicks its confirm / OK button
     *
     * @param timeout Time in ms to wait for the dialog to appear. Defaults to the timeout of the settings.
     */
    confirm = async (timeout?: number): Promise<void> => {
        return this.clickButton(`${D365Selectors.PopUp.confirm}, ${D365Selectors.PopUp.ok}`, "confirm", timeout);
    };

    /**
     * Cancels the current dialog, i.e. clicks its cancel button
     *
     * @param timeout Time in ms to wait for the dialog to appear. Defaults to the timeout of the settings.
     */
    cancel = async (timeout?: number): Promise<void> => {
        return this.clickButton(`${D365Selectors.PopUp.cancel}, ${D365Selectors.SetStateDialog.cancel}`, "cancel", timeout);
    };
}
