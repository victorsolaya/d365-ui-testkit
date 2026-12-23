import type * as playwright from "playwright";
import { EnsureXrmGetter, XrmModule } from "./Global";
import { D365Selectors } from "../domain/D365Selectors";
import { formatSelector, sleep } from "../domain/SharedLogic";
import { RethrownError } from "../utils/RethrownError";
import { foldText } from "../utils/Text";

export interface GridContent {
    /** Logical names and labels of the columns. Only the ones which fit on screen are rendered. */
    columns: Array<{ name: string; label: string }>;
    /** Texts of the cells by the logical name of the column. Only the rows which fit on screen are rendered. */
    rows: Array<{ id: string; cells: Record<string, string> }>;
}

/**
 * Module for interacting with D365 Grids / Entity Lists
 */
export class Grid extends XrmModule {
    private findRow = async (recordNumber: number): Promise<{ row: playwright.Locator; legacy: boolean }> => {
        // Power Apps grid control, row-index is zero based just like our recordNumber
        const row = this._page.locator(formatSelector(D365Selectors.Grid.DataRowWithIndex, recordNumber)).first();
        // Legacy read-only grid. In Dynamics it starts at 1, with 1 being the header row. So real data starts at index 2
        const legacyRow = this._page.locator(formatSelector(D365Selectors.Grid.DataRowWithIndexCheckBox, recordNumber + 2)).first();

        try {
            await row.or(legacyRow).first().waitFor({ state: "attached", timeout: Math.min(this.xrmUiTest.settings.timeout, 10_000) });
        }
        catch {
            throw new Error(`Failed to find grid row ${recordNumber}. Is a grid shown and does it contain at least ${recordNumber + 1} record(s)?`);
        }

        return (await row.count()) ? { row, legacy: false } : { row: legacyRow, legacy: true };
    };

    /**
     * Opens the record in the grid at the n-th index
     *
     * @param {Number} recordNumber Index of the record to open, zero based
     * @returns {Promise<void>} Promise which fulfills when record is opened
     */
    openNthRecord = async (recordNumber: number) => {
        try {
            const { row, legacy } = await this.findRow(recordNumber);

            if (legacy) {
                await row.dblclick();
            }
            else {
                // Double clicking a link would follow the link and open the record a second time, so prefer plain cells
                const cells = row.locator("div[role='gridcell']:not(:has(a)):not(:has([role='checkbox'])):not(:has(input))");

                await ((await cells.count()) ? cells.first() : row).dblclick();
            }

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when opening record ${recordNumber} of the grid`, e);
        }
    };

    /**
     * Selects the record in the grid at the n-th index
     *
     * @param {Number} recordNumber Index of the record to select, zero based
     * @returns {Promise<void>} Promise which fulfills when record is selected
     */
    selectNthRecord = async (recordNumber: number) => {
        try {
            const { row, legacy } = await this.findRow(recordNumber);

            if (legacy) {
                await row.click();
            }
            else {
                const checkBox = row.locator(D365Selectors.Grid.DataRowCheckBox).first();

                // An overlay covers the check box of the grid control, so the click has to be forced
                await ((await checkBox.count()) ? checkBox.click({ force: true }) : row.click());
            }

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when selecting record ${recordNumber} of the grid`, e);
        }
    };

    /**
     * Reads the grid as it is shown
     */
    getContent = async (): Promise<GridContent> => {
        return this._page.evaluate(() => {
            const text = (e: Element) => (e as HTMLElement).innerText.replace(/[\uE000-\uF8FF]/g, "").replace(/\s+/g, " ").trim();
            const all = (parent: ParentNode, selector: string) => Array.from(parent.querySelectorAll(selector)).filter(e => e.getAttribute("col-id") !== "__row_status");

            return {
                columns: all(document, "div[role='columnheader'][col-id]").map(e => ({ name: e.getAttribute("col-id")!, label: text(e) })),
                rows: all(document, "div.ag-center-cols-container div[role='row'][row-index]")
                    // The order in the DOM is not the one on screen
                    .sort((a, b) => Number(a.getAttribute("row-index")) - Number(b.getAttribute("row-index")))
                    .map(row => ({ id: row.getAttribute("row-id") ?? "", cells: Object.fromEntries(all(row, "[role='gridcell'][col-id]").map(c => [c.getAttribute("col-id")!, text(c)])) }))
            };
        });
    };

    /**
     * Gets the logical name of the table whose list is open
     *
     * @returns undefined if the current page is no list
     */
    getEntityName = async (): Promise<string | undefined> => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const input = (window.oss_FindXrm().Utility as any).getPageContext()?.input;

            return input?.pageType === "entitylist" ? input.entityName as string : undefined;
        });
    };

    /**
     * Searches the list by keyword, just like typing into the search box above it
     *
     * @param text What to search for. An empty text shows all records again.
     */
    search = async (text: string): Promise<void> => {
        try {
            const input = this._page.locator("#SearchBoxWithTypeAhead-input, input[id*='quickFind_text']").first();
            const rows = async () => (await this.getContent()).rows.map(r => r.id).join();

            await input.waitFor({ timeout: Math.min(this.xrmUiTest.settings.timeout, 10_000) }).catch(() => {
                throw new Error("The list has no search box. Is a list open?");
            });

            const before = await rows();

            await input.fill(text);
            await input.press("Enter");
            await this.xrmUiTest.waitForIdleness();

            // The list keeps its old rows for a moment. If the result is the same as before, there is nothing to notice.
            for (const deadline = Date.now() + 5000; Date.now() < deadline && await rows() === before;) {
                await sleep(200);
            }

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when searching the list for '${text}'`, e);
        }
    };

    /**
     * Sorts the list by a column, using the menu of its header
     *
     * @param column Logical name of the column, see getContent
     */
    sortBy = async (column: string, direction: "ascending" | "descending" = "ascending"): Promise<void> => {
        try {
            const header = this._page.locator(`div[role='columnheader'][col-id='${column}']`).first();

            if (await header.getAttribute("aria-sort") !== direction) {
                await header.locator("[data-testid='columnHeader']").first().click();
                // The labels depend on the type of the column and on the language, the order does not: ascending comes first
                await this._page.locator("[role='menuitemradio']").filter({ visible: true }).nth(direction === "ascending" ? 0 : 1).click();
                await this._page.locator(`div[role='columnheader'][col-id='${column}'][aria-sort='${direction}']`).first().waitFor({ timeout: 10_000 });
            }

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when sorting the list by '${column}'`, e);
        }
    };

    /** Opens the menu of a column and clicks the item with the icon. Labels depend on the language, icons do not. */
    private clickColumnMenu = async (column: string, icon: string): Promise<void> => {
        await this._page.locator(`div[role='columnheader'][col-id='${column}'] [data-testid='columnHeader']`).first().click({ timeout: 10_000 });
        await this._page.locator(`[role='menuitem']:has([data-icon-name='${icon}'])`).filter({ visible: true }).first().click({ timeout: 5_000 }).catch(async () => {
            await this._page.keyboard.press("Escape");
            throw new Error(icon === "ClearFilter" ? "The column has no filter" : "The column can't be filtered");
        });
    };

    /**
     * Filters the list by a column, using the menu of its header
     *
     * @param column Logical name of the column
     * @param operator Operator of D365, e.g. "eq", "ne", "like", "not-like", "begins-with", "ends-with", "not-null", "null", and "on", "on-or-after", "on-or-before" for dates
     * @param values What to compare with. Several values are possible for choices. Dates are passed as Date.
     * @example await xrmTest.Grid.filterBy("address1_city", "begins-with", ["Mad"]);
     */
    filterBy = async (column: string, operator: string, values: Array<string | Date> = []): Promise<void> => {
        try {
            await this.clickColumnMenu(column, "Filter");

            const dialog = this._page.locator("[role='alertdialog']").filter({ visible: true }).last();
            const options = this._page.locator("[role='option']").filter({ visible: true });

            await dialog.locator("[role='combobox']").first().click({ timeout: 10_000 });
            await options.first().waitFor({ timeout: 5_000 });

            // The texts of the operators are translated, only the component behind them knows which operator is which
            const keys = await options.first().evaluate(option => {
                const fiberKey = Object.keys(option).find(k => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
                let fiber = fiberKey ? (option as any)[fiberKey] : undefined;

                while (fiber && !Array.isArray(fiber.memoizedProps?.options)) {
                    fiber = fiber.return;
                }

                return ((fiber?.memoizedProps.options ?? []) as Array<{ key: string }>).map(o => o.key);
            });

            if (!keys.includes(operator)) {
                throw new Error(`The column can't be filtered with '${operator}', only with: ${keys.join(", ")}`);
            }

            await options.nth(keys.indexOf(operator)).click();

            if (values.length) {
                await this.fillFilter(dialog, values);
            }

            await dialog.locator("button[type='submit']").click({ timeout: 5_000 });
            await dialog.waitFor({ state: "hidden", timeout: 10_000 });
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            // An open filter would cover the list
            await this._page.keyboard.press("Escape").catch(() => undefined);
            throw new RethrownError(`Error when filtering the list by '${column}'`, e);
        }
    };

    private fillFilter = async (dialog: playwright.Locator, values: Array<string | Date>): Promise<void> => {
        const texts = await Promise.all(values.map(async v => typeof v === "string" ? v : this.formatDate(v)));
        const input = dialog.locator("input:not([type='checkbox'])").first();
        const options = this._page.locator("[role='option']").filter({ visible: true });

        if (!await input.count()) {
            // Choices: a list of check boxes
            await dialog.locator("[role='combobox']").nth(1).click({ timeout: 5_000 });
            await options.first().waitFor({ timeout: 5_000 });

            const labels = await options.evaluateAll(items => items.map(o => o.getAttribute("title") || (o as HTMLElement).innerText.trim()));

            for (const text of texts) {
                const index = labels.findIndex(l => foldText(l) === foldText(text));

                if (index < 0) {
                    throw new Error(`The filter does not offer '${text}', only: ${labels.join(", ")}`);
                }

                // The check box itself is hidden, its label is what users click
                await options.nth(index).dispatchEvent("click");
            }

            await this._page.keyboard.press("Escape");
            return;
        }

        if (texts.length > 1) {
            throw new Error("Only choices can be filtered by several values");
        }

        // No click: it opens the calendar, which discards what is typed and then covers the button
        await input.fill(texts[0]);

        if (values[0] instanceof Date) {
            await input.press("Tab");
        }
        else if (await input.getAttribute("role") === "combobox") {
            // Texts and lookups only accept values which are offered
            const offered = options.filter({ hasText: texts[0] });

            await offered.first().waitFor({ timeout: 10_000 }).catch(() => { throw new Error(`The filter does not offer '${texts[0]}'`); });

            const labels = await offered.evaluateAll(items => items.map(o => (o as HTMLElement).innerText.trim()));

            await offered.nth(Math.max(0, labels.findIndex(l => foldText(l) === foldText(texts[0])))).click();
        }
    };

    /** Date in the format of the user, as it is typed into date pickers */
    private formatDate = async (date: Date): Promise<string> => {
        await EnsureXrmGetter(this._page);

        const pattern = await this._page.evaluate(() => (window.oss_FindXrm().Utility.getGlobalContext().userSettings as any).dateFormattingInfo?.ShortDatePattern as string | undefined) ?? "M/d/yyyy";
        const pad = (value: number, length: number) => `${value}`.padStart(length, "0");

        return pattern.replace(/y+/g, `${date.getFullYear()}`).replace(/M+/g, m => pad(date.getMonth() + 1, m.length)).replace(/d+/g, d => pad(date.getDate(), d.length));
    };

    /**
     * Removes the filter of a column
     *
     * @param column Logical name of the column
     */
    clearFilter = async (column: string): Promise<void> => {
        try {
            await this.clickColumnMenu(column, "ClearFilter");
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when removing the filter of column '${column}'`, e);
        }
    };

    /**
     * Selects all records of the list with the check box in its header
     */
    selectAll = async (): Promise<void> => {
        try {
            // The check box itself is hidden and drawn by an overlay, so click the cell it is in
            await this._page.locator("div[role='columnheader']:has(input[type='checkbox'])").first().click({ timeout: 10_000 });
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError("Error when selecting all records of the list", e);
        }
    };

    /**
     * Gets the number of records which are currently rendered in the grid.
     *
     * @remarks The grid only renders the rows which fit on screen, so for big lists this is less than the total record count.
     */
    getRenderedRecordCount = async (): Promise<number> => {
        const rows = await this._page.locator("div.ag-center-cols-container div[role='row'][row-index]").count();

        return rows || this._page.locator("div[wj-part='root'] > div[wj-part='cells'] > div.wj-row[aria-rowindex] > div.wj-cell.data-selectable").count();
    };
}
