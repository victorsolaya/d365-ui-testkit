import { D365Selectors } from "../domain/D365Selectors";
import { cssEscapeValue, sleep } from "../domain/SharedLogic";
import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * Module for interacting with D365 Subgrids
 */
export class SubGrid extends XrmModule {
    /**
     * Opens the tab of the subgrid and scrolls to it if it is not shown yet, as D365 only loads the records of visible subgrids. Before, it reports that there are none.
     */
    private showSubgrid = async (subgridName: string) => {
        const parentTab = await this._page.evaluate((name) => {
            const control = window.oss_FindXrm().Page.getControl<Xrm.Controls.GridControl>(name) as any;
            const tab = control?.getParent()?.getParent?.();

            return tab?.getVisible() && tab.getDisplayState() !== "expanded" ? tab.getName() as string : undefined;
        }, subgridName);

        if (parentTab) {
            await this.xrmUiTest.Tab.open(parentTab);
        }

        const container = this._page.locator(`div[data-control-name='${cssEscapeValue(subgridName)}']`).filter({ visible: true }).first();
        const top = async () => (await container.boundingBox({ timeout: 1000 }))?.y;

        // Hidden subgrids can't be scrolled to
        if (await container.isVisible()) {
            const before = await top().catch(() => undefined);

            await container.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined);

            if (await top().catch(() => undefined) !== before) {
                await this.xrmUiTest.waitForIdleness();
            }
        }
    };

    /**
     * Gets the record count of the specified subgrid. Opens its tab and scrolls to it if needed, as the records are not loaded before.
     *
     * @param {String} subgridName The control name of the subgrid to use
     * @returns {Promise<number>} Promise which fulfills with the total record count
     */
    getRecordCount = async (subgridName: string) => {
        try {
            await EnsureXrmGetter(this._page);
            await this.showSubgrid(subgridName);

            const deadline = Date.now() + Math.min(10_000, this.xrmUiTest.settings.timeout);

            for (;;) {
                const count = await this._page.evaluate((name) => {
                    const xrm = window.oss_FindXrm();
                    const control = xrm.Page.getControl<Xrm.Controls.GridControl>(name);

                    if (!control) {
                        return undefined;
                    }

                    return control.getGrid().getTotalRecordCount();
                }, subgridName);

                // D365 reports -1 as long as the total is not known
                if (count === undefined || count >= 0) {
                    return count;
                }

                if (Date.now() >= deadline) {
                    throw new Error("D365 does not tell the number of records. Either the subgrid did not load, e.g. as it is hidden, or it has more than 5000 records");
                }

                await sleep(this.xrmUiTest.settings.pollInterval);
            }
        }
        catch (e) {
            throw new RethrownError(`Error when getting record count of subgrid '${subgridName}'`, e);
        }
    };

    /**
     * Opens the record in the subgrid at the n-th index
     *
     * @param {String} subgridName The control name of the subgrid to use
     * @param {Number} recordNumber Index of the record to open, zero based
     * @returns {Promise<void>} Promise which fulfills when record is opened
     */
    openNthRecord = async (subgridName: string, recordNumber: number) => {
        try {
            await EnsureXrmGetter(this._page);
            await this.showSubgrid(subgridName);

            const recordReference = await this._page.evaluate(([name, position]: [string, number]) => {
                const xrm = window.oss_FindXrm();
                const control = xrm.Page.getControl<Xrm.Controls.GridControl>(name);

                if (!control) {
                    throw new Error(`Subgrid '${name}' was not found on the form`);
                }

                const rows = control.getGrid().getRows();

                if (position < 0 || position >= rows.getLength()) {
                    throw new Error(`Subgrid '${name}' only contains ${rows.getLength()} record(s)`);
                }

                const reference = rows.get(position)!.getData().getEntity().getEntityReference();

                return { entityType: reference.entityType, id: reference.id };
            }, [subgridName, recordNumber] as [string, number]);

            return await this.xrmUiTest.Navigation.openUpdateForm(recordReference.entityType, recordReference.id);
        }
        catch (e) {
            throw new RethrownError(`Error when opening record ${recordNumber} of subgrid '${subgridName}'`, e);
        }
    };

    /**
     * Opens the create record form by using this subgrid "Add New" button
     * @param {String} subgridName The control name of the subgrid to use
     */
    createNewRecord = async (subgridName: string) => {
        try {
            await EnsureXrmGetter(this._page);
            await this.showSubgrid(subgridName);

            const subgridEntity = await this._page.evaluate(([name]: [string]) => {
                const xrm = window.oss_FindXrm();
                const control = xrm.Page.getControl<Xrm.Controls.GridControl>(name);

                if (!control) {
                    throw new Error(`Subgrid '${name}' was not found on the form`);
                }

                return control.getEntityName();
            }, [subgridName] as [string]);

            await this.xrmUiTest.waitForIdleness();

            const container = `div[data-control-name='${cssEscapeValue(subgridName)}']`;
            const addNewSelector = `button[data-id*='Mscrm.SubGrid.${cssEscapeValue(subgridEntity)}.AddNewStandard']`;

            // Normal selector for button inside this subgrid's command bar
            const addNewButton = this._page.locator(`${container} ${addNewSelector}`).first();

            if (await addNewButton.isVisible()) {
                await addNewButton.click();
            }
            else {
                // Find this subgrid's overflow button for expanding additional commands
                const overflowButton = this._page.locator(`${container} ${D365Selectors.CommandBar.overflowButton}`).first();

                if (!(await overflowButton.isVisible())) {
                    throw new Error("Failed to find the add new button on your subgrid as well as the overflow button. Please check user permissions, button hide rules and whether you use custom create buttons, as we search for the default create button");
                }

                await overflowButton.click();
                // Ribbon button inside the overflow flyout is not child of the subgrid anymore, but of the overflowflyout. Adapted selector
                await this._page.locator(D365Selectors.CommandBar.overflowFlyout).locator(addNewSelector).first().click({ timeout: this.xrmUiTest.settings.timeout });
            }

            return await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when trying to create new record in subgrid '${subgridName}'`, e);
        }
    };

    /**
     * Refreshes the specified subgrid
     *
     * @param {String} subgridName The control name of the subgrid to refresh
     * @returns {Promise<void>} Promise which fulfills once refreshing is done
     */
    refresh = async (subgridName: string) => {
        try {
            await EnsureXrmGetter(this._page);

            await this._page.evaluate((name) => {
                const xrm = window.oss_FindXrm();
                const control = xrm.Page.getControl<Xrm.Controls.GridControl>(name);

                if (!control) {
                    throw new Error(`Subgrid '${name}' was not found on the form`);
                }

                control.refresh();
            }, subgridName);

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when refreshing subgrid '${subgridName}'`, e);
        }
    };
}
