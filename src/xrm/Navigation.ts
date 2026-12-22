import { D365Selectors } from "../domain/D365Selectors";
import { sleep } from "../domain/SharedLogic";
import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * Define behavior on navigation, for example handling of blocking popups (e.g. "Do you really want to leave this page?"")
 */
export interface NavigationSettings {
    /**
     * Define whether to confirm or to cancel dialogs that occur on navigation
     */
    popUpAction?: "confirm" | "cancel";
}

/**
 * Define behaviour for opening forms
 */
export interface FormNavigationSettings extends NavigationSettings {
    /**
     * Define the ID of the form to open
     */
    formId?: string;
}

export type PageInput = Xrm.Navigation.PageInputEntityRecord | Xrm.Navigation.PageInputEntityList | Xrm.Navigation.PageInputHtmlWebResource | Xrm.Navigation.CustomPage | Xrm.Navigation.Dashboard;

/**
 * Module for navigating in D365
 */
export class Navigation extends XrmModule {
    private async handlePopUpOnNavigation(navigationPromise: Promise<unknown>, settings?: NavigationSettings) {
        const popUpSelector = (settings?.popUpAction ?? "cancel") === "cancel"
            ? D365Selectors.PopUp.cancel
            : D365Selectors.PopUp.confirm;

        const popUpButton = this._page.locator(popUpSelector).filter({ visible: true }).first();

        let settled = false;
        const navigation = navigationPromise.finally(() => { settled = true; });

        // While a dialog blocks the navigation its promise stays pending. It must never surface as unhandled rejection.
        navigation.catch(() => undefined);

        // Catch dialogs that block navigation
        const watchForPopUp = async (): Promise<boolean> => {
            while (!settled) {
                if (await popUpButton.isVisible().catch(() => false)) {
                    return true;
                }

                await sleep(100);
            }

            return false;
        };

        const popUpShown = await Promise.race([navigation.then(() => false), watchForPopUp()]);

        if (popUpShown) {
            await Promise.all([
                navigation,
                popUpButton.click()
            ]);
        }
    }

    /**
     * Opens a create form for the specified entity
     *
     * @param entityName The entity to open the form for
     * @param settings How to handle dialogs that prevent navigation. Cancel discards the dialog, confirm accepts it. Default is discarding it.
     * @returns Promise which resolves once form is fully loaded
     */
    openCreateForm = async (entityName: string, settings?: FormNavigationSettings) => {
        try {
            await EnsureXrmGetter(this._page);

            const navigationPromise = this._page.evaluate(([entityName, formId]) => {
                const xrm = window.oss_FindXrm();

                return new Promise<void>((resolve, reject) => {
                    xrm.Navigation.openForm({ entityName: entityName, formId: formId ? formId : undefined }).then(() => resolve(), reject);
                });
            }, [entityName, settings?.formId] as [string, string | undefined]);

            await this.handlePopUpOnNavigation(navigationPromise, settings);
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when opening create form for '${entityName}'`, e);
        }
    };

    /**
     * Opens an update form for an existing record
     *
     * @param entityName The entity to open the form for
     * @param entityId The id of the record to open
     * @param settings How to handle dialogs that prevent navigation. Cancel discards the dialog, confirm accepts it. Default is discarding it.
     * @returns Promise which resolves once form is fully loaded
     */
    openUpdateForm = async (entityName: string, entityId: string, settings?: FormNavigationSettings) => {
        try {
            await EnsureXrmGetter(this._page);

            const navigationPromise = this._page.evaluate(([entityName, entityId, formId]) => {
                const xrm = window.oss_FindXrm();

                return new Promise<void>((resolve, reject) => {
                    xrm.Navigation.openForm({ entityName: entityName, entityId: entityId, formId: formId ? formId : undefined }).then(() => resolve(), reject);
                });
            }, [entityName, entityId, settings?.formId] as [string, string, string | undefined]);

            await this.handlePopUpOnNavigation(navigationPromise, settings);
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when opening '${entityName}' record ${entityId}`, e);
        }
    };

    /**
     * Opens an existing record by its name instead of its id
     *
     * @param entityName Logical name or display name of the table, e.g. "account" or "Account"
     * @param recordName Value of the primary name column of the record, e.g. the account name. Has to be unique.
     * @param settings How to handle dialogs that prevent navigation. Cancel discards the dialog, confirm accepts it. Default is discarding it.
     * @returns Reference to the record which was opened
     */
    openRecordByName = async (entityName: string, recordName: string, settings?: FormNavigationSettings): Promise<Xrm.LookupValue> => {
        const reference = await this.xrmUiTest.Metadata.findRecordByName(entityName, recordName);

        await this.openUpdateForm(reference.entityType, reference.id, settings);

        return reference;
    };

    /**
     * Navigate to the specified page
     *
     * @param pageInput Define where to navigate to (entity record, entity list or html web resource)
     * @param navigationOptions Define whether to navigate inline or in a dialog
     * @param settings How to handle dialogs that prevent navigation. Cancel discards the dialog, confirm accepts it. Default is discarding it.
     * @returns Promise which resolves once the page is fully loaded
     */
    navigateTo = async (pageInput: PageInput, navigationOptions?: Xrm.Navigation.NavigationOptions, settings?: NavigationSettings) => {
        try {
            await EnsureXrmGetter(this._page);

            // When opening a dialog (target 2), D365 only resolves once the dialog is closed again. Waiting for that would block the test forever.
            const opensDialog = navigationOptions?.target === 2;

            const navigationPromise = this._page.evaluate(([pageInput, navigationOptions, opensDialog]) => {
                const xrm = window.oss_FindXrm();
                const navigation = xrm.Navigation.navigateTo(pageInput as any, navigationOptions);

                if (opensDialog) {
                    navigation.then(() => undefined, () => undefined);
                    return undefined;
                }

                return new Promise<void>((resolve, reject) => {
                    navigation.then(() => resolve(), reject);
                });
            }, [pageInput, navigationOptions, opensDialog] as [PageInput, Xrm.Navigation.NavigationOptions | undefined, boolean]);

            await this.handlePopUpOnNavigation(navigationPromise, settings);
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when navigating to ${JSON.stringify(pageInput)}`, e);
        }
    };

    /**
     * Opens the list of records of a table
     *
     * @param entityName Logical name of the table
     * @param viewId Id of the view to show. The default view is shown if left out.
     * @param settings How to handle dialogs that prevent navigation. Cancel discards the dialog, confirm accepts it. Default is discarding it.
     */
    openEntityList = async (entityName: string, viewId?: string, settings?: NavigationSettings) => {
        return this.navigateTo({ pageType: "entitylist", entityName, ...(viewId ? { viewId } : {}) }, undefined, settings);
    };

    /**
     * Opens a quick create form for the specified entity
     *
     * @param entityName The entity to open the form for
     * @returns Promise which resolves once form is fully loaded
     */
    openQuickCreate = async (entityName: string) => {
        try {
            await EnsureXrmGetter(this._page);

            await this._page.evaluate((entityName: string) => {
                const xrm = window.oss_FindXrm();

                // For quick create forms D365 only resolves once the record was saved. Waiting for that would block the test forever.
                xrm.Navigation.openForm({ entityName: entityName, useQuickCreateForm: true }).then(() => undefined, () => undefined);
            }, entityName);

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when opening quick create form for '${entityName}'`, e);
        }
    };

    /**
     * Opens the specified UCI app
     *
     * @param appId The id of the app to open
     * @param settings How to handle dialogs that prevent navigation. Cancel discards the dialog, confirm accepts it. Default is discarding it.
     * @returns Promise which resolves once the app is fully loaded
     */
    openAppById = async (appId: string, settings?: NavigationSettings) => {
        this.xrmUiTest.AppId = appId;

        const navigationUrl = this.xrmUiTest.buildUrl(this.xrmUiTest.crmUrl, appId);
        const navigationPromise = this._page.goto(navigationUrl, { waitUntil: "load", timeout: this.xrmUiTest.settings.timeout });

        await this.handlePopUpOnNavigation(navigationPromise, settings);
        await this.xrmUiTest.waitForIdleness();
    };

    /**
     * Opens an UCI app by its display name or unique name
     *
     * @param appName Name of the app as shown in the app switcher, e.g. "Sales Hub", or its unique name
     * @param settings How to handle dialogs that prevent navigation. Cancel discards the dialog, confirm accepts it. Default is discarding it.
     * @returns Promise which resolves with the id of the app once it is fully loaded
     */
    openAppByName = async (appName: string, settings?: NavigationSettings): Promise<string> => {
        const appId = await this.xrmUiTest.Metadata.resolveAppId(appName);

        await this.openAppById(appId, settings);

        return appId;
    };
}
