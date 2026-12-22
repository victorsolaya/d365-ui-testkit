import type * as playwright from "playwright";
import { D365Selectors } from "../domain/D365Selectors";
import { cssEscapeValue } from "../domain/SharedLogic";
import { XrmModule } from "./Global";

/**
 * Scheme to define how to access a button
 * Either by data-id (language independent) or by button label (language dependent, but easily visible in UI)
 */
export interface ButtonIdentifier {
    /**
     * Find button by data-id. You can find this in the HTML DOM when inspecting your form. Good if your tests need to be language independent
     *
     * @example account|NoRelationship|Form|mscrmaddons.am.form.createworkingitem.account
     */
    byDataId?: string;

    /**
     * Find button by label. This is the plain button label that you can see in the UI. Be aware of language dependent button labels
     *
     * @example Delete
     */
    byLabel?: string;

    /**
     * Pass a completely custom CSS selector for finding the button to click
     *
     * @example li[id*='DeletePrimaryRecord']
     */
    custom?: string;
}

/**
 * Module for interacting with D365 Buttons
 */
export class Button extends XrmModule {
    /**
     * Expands the more commands ribbon menu
     *
     * @returns Promise which resolves with true once more commands was clicked, or false if there is no such button
     */
    expandMoreCommands = async (): Promise<boolean> => {
        try {
            const overflowButton = this._page.locator(D365Selectors.CommandBar.overflowButton).first();

            if (!(await overflowButton.isVisible())) {
                return false;
            }

            await overflowButton.click();
            await this.xrmUiTest.waitForIdleness();
            return true;
        }
        catch {
            return false;
        }
    };

    private buildSelector = (identifier: ButtonIdentifier): string => {
        if (identifier.byDataId) {
            return `button[data-id='${cssEscapeValue(identifier.byDataId)}']`;
        }

        if (identifier.byLabel) {
            const label = cssEscapeValue(identifier.byLabel);

            // Labels may be followed by a keyboard shortcut and by a tooltip on a new line, e.g. "Save (CTRL+S)\n\nSave this Account."
            return `button[aria-label='${label}'], button[aria-label^='${label} ('], button[aria-label^='${label}\\a '], button[title='${label}']`;
        }

        if (identifier.custom) {
            return identifier.custom;
        }

        throw new Error("Pass one of byDataId, byLabel or custom for identifying the button");
    };

    private findButton = async (identifier: ButtonIdentifier, openMoreCommands: boolean): Promise<playwright.Locator | undefined> => {
        const selector = this.buildSelector(identifier);
        const all = this._page.locator(selector);
        // The header has a "New" button on every page, the one of the form or list comes first
        const own = all.and(this._page.locator(`:not(${D365Selectors.CommandBar.global} *)`));

        const firstVisible = async (candidates = own) => {
            const count = await candidates.count();

            for (let i = 0; i < count; i++) {
                if (await candidates.nth(i).isVisible()) {
                    return candidates.nth(i);
                }
            }

            return undefined;
        };

        const button = await firstVisible();

        if (button) {
            return button;
        }

        // Commands which do not fit into the command bar are only rendered once the overflow menu is open
        if (openMoreCommands && await this.expandMoreCommands()) {
            const overflowButton = await firstVisible();

            if (!overflowButton) {
                // Close the menu again, as it would cover the form otherwise
                await this._page.keyboard.press("Escape");
            }

            return overflowButton ?? firstVisible(all);
        }

        return firstVisible(all);
    };

    /**
     * Clicks a ribbon button
     *
     * @param buttonIdentifier Identifier for finding button, either by label or by data-id
     * @param openMoreCommands [true] Whether more commands has to be clicked for finding the button. Will be used automatically if button is not found on first try
     * @returns Promise which resolves once button was clicked
     */
    click = async (buttonIdentifier: ButtonIdentifier, openMoreCommands = true): Promise<void> => {
        const button = await this.findButton(buttonIdentifier, openMoreCommands);

        if (!button) {
            throw new Error(`Failed to find button ${JSON.stringify(buttonIdentifier)}. Check the label / data-id, the permissions of the user and whether display rules hide the button.`);
        }

        await button.click();
        return this.xrmUiTest.waitForIdleness();
    };

    /**
     * Checks if a button is visible
     *
     * @param buttonIdentifier Identifier for finding button, either by label or by data-id
     * @param openMoreCommands [true] Whether more commands has to be clicked for finding the button. Will be used automatically if button is not found on first try
     * @returns Promise which resolves with a boolean value indicating if the button was visible
     */
    isVisible = async (buttonIdentifier: ButtonIdentifier, openMoreCommands = true): Promise<boolean> => {
        const button = await this.findButton(buttonIdentifier, openMoreCommands);
        const isVisible = !!button;

        // If we had to open more commands for finding it, close the menu again
        if (isVisible && openMoreCommands && await this._page.locator(D365Selectors.CommandBar.overflowFlyout).first().isVisible().catch(() => false)) {
            await this._page.keyboard.press("Escape");
        }

        return isVisible;
    };

    /**
     * Lists the labels of all buttons which are currently visible. Useful for finding out how a button is called.
     *
     * @returns Labels and data-ids of the visible buttons of all command bars on the page. isGlobal tells the ones of the header.
     */
    list = async (): Promise<Array<{ label: string; dataId: string; isGlobal: boolean }>> => {
        return this._page.evaluate((global) => {
            return Array.from(document.querySelectorAll<HTMLElement>("ul[data-lp-id*='commandbar'] button, [data-id='CommandBar'] button, ul[role='menubar'] button, ul[data-id*='OverflowFlyout'] button, #__flyoutRootNode button"))
                .filter(b => b.offsetParent !== null)
                // The tooltip follows the label on a new line
                .map(b => ({ label: (b.getAttribute("aria-label") ?? b.textContent ?? "").trim().split("\n")[0].trim(), dataId: b.getAttribute("data-id") ?? "", isGlobal: !!b.closest(global) }))
                .filter(b => b.label || b.dataId);
        }, D365Selectors.CommandBar.global);
    };
}
