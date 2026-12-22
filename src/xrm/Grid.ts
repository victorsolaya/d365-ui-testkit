import type * as playwright from "playwright";
import { XrmModule } from "./Global";
import { D365Selectors } from "../domain/D365Selectors";
import { formatSelector } from "../domain/SharedLogic";
import { RethrownError } from "../utils/RethrownError";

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
     * Gets the number of records which are currently rendered in the grid.
     *
     * @remarks The grid only renders the rows which fit on screen, so for big lists this is less than the total record count.
     */
    getRenderedRecordCount = async (): Promise<number> => {
        const rows = await this._page.locator("div.ag-center-cols-container div[role='row'][row-index]").count();

        return rows || this._page.locator("div[wj-part='root'] > div[wj-part='cells'] > div.wj-row[aria-rowindex] > div.wj-cell.data-selectable").count();
    };
}
