import { D365Selectors } from "../domain/D365Selectors";
import { sleep } from "../domain/SharedLogic";
import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * Define behavior on navigation, for example handling of blocking popups (e.g. "Do you really want to leave this page?"")
 */
export interface NavigationSettings {
    /**
     * Define whether to confirm or to cancel dialogs that occur on navigation.
     * If auto save is on in the organization, D365 saves changes without asking, no matter what is set here. Call Form.noSubmit before navigating to discard them.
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

/** Error code of Xrm for "Navigation was cancelled by the user". The message is translated, the code is not. */
const navigationCancelled = 2415919106;

/**
 * Module for navigating in D365
 */
export class Navigation extends XrmModule {
    /**
     * Closes a quick create form which is still open. D365 doesn't leave the page while there is one, and doesn't always report that.
     *
     * @param settings How to handle the question about unsaved changes. Default is discarding them.
     * @returns Whether there was one
     */
    closeQuickCreate = async (settings?: NavigationSettings): Promise<boolean> => {
        const cancel = this._page.locator(D365Selectors.QuickCreate.cancel).filter({ visible: true }).first();

        if (await cancel.isVisible()) {
            // Asks what to do with the changes, if there are any
            await this.handlePopUpOnNavigation(cancel.click().then(() => cancel.waitFor({ state: "hidden", timeout: this.xrmUiTest.settings.timeout })), settings);
            return true;
        }

        return false;
    };

    private async openForm(options: Xrm.Navigation.EntityFormOptions, settings?: FormNavigationSettings) {
        await EnsureXrmGetter(this._page);
        await this.closeQuickCreate(settings);

        const open = async (answer = settings) => {
            let isCancelled = false;

            const navigation = this._page.evaluate(([options, cancelledCode]) => {
                return window.oss_Await(window.oss_FindXrm().Navigation.openForm(options).then(() => false, (e: any) => {
                    if (e?.errorCode === cancelledCode) {
                        return true;
                    }

                    throw e;
                }));
            }, [{ ...options, formId: settings?.formId || undefined }, navigationCancelled] as [Xrm.Navigation.EntityFormOptions, number]).then(result => { isCancelled = result; });

            const popUpShown = await this.handlePopUpOnNavigation(navigation, answer);

            return { isCancelled, popUpShown };
        };

        let result = await open();

        // Some start pages, such as the work list of the sales accelerator, refuse to open existing records. Lists don't.
        if (result.isCancelled && !result.popUpShown) {
            await this.openEntityList(options.entityName as string, undefined, settings);
            result = await open();
        }

        // "Cancel" discards the changes of a form. Other pages only ask whether to leave them, where it means staying.
        if (result.isCancelled && result.popUpShown && !settings?.popUpAction) {
            result = await open({ ...settings, popUpAction: "confirm" });
        }

        if (result.isCancelled) {
            throw new Error("D365 cancelled the navigation. Is there a dialog, or a form which can't be saved?");
        }

        await this.xrmUiTest.waitForIdleness();
    }

    /**
     * @returns Whether a dialog had to be answered
     */
    private async handlePopUpOnNavigation(navigationPromise: Promise<unknown>, settings?: NavigationSettings): Promise<boolean> {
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

        return popUpShown;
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
            await this.openForm({ entityName }, settings);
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
            await this.openForm({ entityName, entityId }, settings);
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

            if (!opensDialog) {
                await this.closeQuickCreate(settings);
            }

            const navigationPromise = this._page.evaluate(([pageInput, navigationOptions, opensDialog]) => {
                const xrm = window.oss_FindXrm();
                const navigation = xrm.Navigation.navigateTo(pageInput as any, navigationOptions);

                if (opensDialog) {
                    navigation.then(() => undefined, () => undefined);
                    return undefined;
                }

                return window.oss_Await(navigation).then(() => undefined);
            }, [pageInput, navigationOptions, opensDialog] as [PageInput, Xrm.Navigation.NavigationOptions | undefined, boolean]);

            const popUpShown = await this.handlePopUpOnNavigation(navigationPromise, settings);

            await this.xrmUiTest.waitForIdleness();

            // Nobody tells that a list was not opened, see openForm
            if (popUpShown && !settings?.popUpAction && pageInput.pageType === "entitylist" && await this.xrmUiTest.Grid.getEntityName().catch(() => undefined) !== pageInput.entityName) {
                await this.navigateTo(pageInput, navigationOptions, { popUpAction: "confirm" });
            }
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
     * Opens the list of a table with a view
     *
     * @param viewName Name or id of the view
     * @param entityName Logical name of the table. If left out, the view of the current list is switched.
     */
    openView = async (viewName: string, entityName?: string, settings?: NavigationSettings) => {
        const table = entityName ?? await this.xrmUiTest.Grid.getEntityName();

        if (!table) {
            throw new Error(`The view '${viewName}' can't be opened, as no list is open. Name the table as well.`);
        }

        const view = await this.xrmUiTest.Metadata.resolveView(table, viewName);

        return this.navigateTo({ pageType: "entitylist", entityName: table, viewId: view.id, viewType: view.type }, undefined, settings);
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
        // Only known again once the app is open
        this.xrmUiTest.AppId = undefined;

        const navigationUrl = this.xrmUiTest.buildUrl(this.xrmUiTest.crmUrl, appId);
        const navigationPromise = this._page.goto(navigationUrl, { waitUntil: "load", timeout: this.xrmUiTest.settings.timeout });

        await this.handlePopUpOnNavigation(navigationPromise, settings);
        await this.xrmUiTest.waitForAppLoad();

        this.xrmUiTest.AppId = appId;
    };

    /**
     * Opens a custom page which is part of the current app
     *
     * @param pageName Logical name of the page, e.g. "new_overview_1a2b3", or its display name
     */
    openCustomPage = async (pageName: string): Promise<void> => {
        try {
            const name = await this.xrmUiTest.Metadata.resolveCustomPage(pageName);

            await this._page.evaluate(name => window.oss_Await(window.oss_FindXrm().Navigation.navigateTo({ pageType: "custom", name } as any)), name);
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when opening the custom page '${pageName}'`, e);
        }

        const { isOpen, text } = await this.xrmUiTest.Dialog.get();

        if (isOpen) {
            throw new Error(`The custom page '${pageName}' could not be opened: ${text}`);
        }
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
