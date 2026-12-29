import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * Scheme to describe a form reference
 * Either by name or by id
 */
export interface FormIdentifier {
    /**
     * The name of the form
     */
    byName?: string;

    /**
     * The id of the form
     */
    byId?: string;
}

/**
 * Scheme to describe items of form selector
 */
export interface FormSelectorItem {
    /**
     * Id of the form
     */
    id?: string;

    /**
     * Label of the form
     */
    label?: string;
}

/**
 * A control of the current form, as returned by Form.describe
 */
export interface FormControlInfo {
    /** Name of the control, e.g. "name" or "header_ownerid" */
    name: string;
    /** Label as shown on the form */
    label: string;
    /** Type of the control, e.g. standard, lookup, optionset, subgrid */
    type: string;
    /** Logical name of the attribute which the control is bound to */
    attribute?: string;
    /** Whether the control itself, its section and its tab are visible */
    visible: boolean;
    disabled: boolean;
    tab?: string;
    tabLabel?: string;
    section?: string;
    sectionLabel?: string;
    /** For subgrids: logical name of the table which is listed */
    entityName?: string;
    /** For subgrids: names of that table in all languages of the organization. Only set by Metadata.translateForm. */
    translations?: Array<string>;
}

/**
 * An attribute of the current form, as returned by Form.describe
 */
export interface FormAttributeInfo {
    /** Logical name */
    name: string;
    /** Attribute type, e.g. string, memo, integer, decimal, double, money, boolean, optionset, multiselectoptionset, datetime, lookup */
    type: string;
    format?: string;
    requiredLevel: string;
    /** Current value. Dates are returned as ISO strings. */
    value: unknown;
    isDirty: boolean;
    /** Available options of option set and boolean attributes */
    options?: Array<{ text: string; value: number | boolean; translations?: Array<string> }>;
    /** Labels in all languages of the organization. Only set by Metadata.translateForm. */
    translations?: Array<string>;
    /** Tables which a lookup can point to */
    lookupTypes?: Array<string>;
    /** Names of the controls which show this attribute */
    controls: Array<string>;
}

export interface NotificationInfo {
    /** Where it is shown: above the form, for the whole app, at a field, or as a toast in the corner */
    scope: "form" | "app" | "field" | "toast";
    text: string;
    /** For fields: logical name */
    field?: string;
}

export interface FormTabInfo {
    name: string;
    label: string;
    visible: boolean;
    expanded: boolean;
    sections: Array<{ name: string; label: string; visible: boolean }>;
}

/**
 * Everything there is to know about the form which is currently open
 */
export interface FormDescription {
    entityName: string;
    id: string;
    /** 1 = Create, 2 = Update, 3 = Read Only, 4 = Disabled, 6 = Bulk Edit */
    formType: number;
    formId?: string;
    formLabel?: string;
    isDirty: boolean;
    attributes: Array<FormAttributeInfo>;
    controls: Array<FormControlInfo>;
    tabs: Array<FormTabInfo>;
}

/**
 * Module for interacting with D365 Forms
 */
export class Form extends XrmModule {
    /**
     * Sets all attributes to submit mode none. This is useful if you don't want to save and just change the page. No prompt for unsaved data will open.
     *
     * @returns Promise which resolves once all attribute submit modes are set
     * @deprecated Please use noSubmit
     */
    reset = async () => {
        return this.noSubmit();
    };

    /**
     * Sets all attributes to submit mode none. This is useful if you don't want to save and just change the page. No prompt for unsaved data will open.
     *
     * @returns Promise which resolves once all attribute submit modes are set.
     */
    noSubmit = async () => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const xrm = window.oss_FindXrm();

            xrm.Page.getAttribute().forEach(a => a.setSubmitMode("never"));
        });
    };

    /**
     * Gets data about the currently selected form
     *
     * @returns Object containing id and label of current form
     */
    getCurrentFormSelectorItem = async (): Promise<FormSelectorItem> => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const xrm = window.oss_FindXrm();
            const form = xrm.Page.ui.formSelector.getCurrentItem();

            return {
                id: form.getId(),
                label: form.getLabel()
            };
        });
    };

    /**
     * Gets a list of all forms that are currently available in the form selector
     *
     * @returns Array of objects with id and label
     */
    getAvailableFormSelectorItems = async (): Promise<Array<FormSelectorItem>> => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const xrm = window.oss_FindXrm();

            return xrm.Page.ui.formSelector.items.get().map(i => ({ id: i.getId(), label: i.getLabel() }));
        });
    };

    /**
     * Switches to the specified form
     *
     * @param identifier Defines which form to switch to
     * @returns Promise which resolves once the selected form is loaded
     */
    switch = async (identifier: FormIdentifier) => {
        if (!identifier?.byId && !identifier?.byName) {
            throw new Error("Choose to search by id or name");
        }

        try {
            await EnsureXrmGetter(this._page);

            await this._page.evaluate(({ byId, byName }) => {
                const xrm = window.oss_FindXrm();
                const items = xrm.Page.ui.formSelector.items.get() as Array<any>;
                const normalizeId = (id?: string) => (id ?? "").replace(/[{}]/g, "").toLowerCase();

                const item = byId
                    ? items.find(i => normalizeId(i.getId()) === normalizeId(byId))
                    : items.find(i => i.getLabel() === byName);

                if (!item) {
                    throw new Error(`Form was not found. Available forms: ${items.map(i => `${i.getLabel()} (${i.getId()})`).join(", ")}`);
                }

                item.navigate();
            }, identifier);

            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when switching to form '${identifier.byName ?? identifier.byId}'`, e);
        }
    };

    /**
     * Checks whether the form has unsaved changes
     */
    isDirty = async (): Promise<boolean> => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => {
            const xrm = window.oss_FindXrm();

            return !!xrm.Page.data.getIsDirty();
        });
    };

    /**
     * Loads the data of the form again, together with its subgrids and timeline. Does nothing if the form has unsaved changes or is not saved yet.
     */
    reload = async (): Promise<void> => {
        await EnsureXrmGetter(this._page);

        await this._page.evaluate(async () => {
            const page = window.oss_FindXrm().Page as any;

            if (!page?.data?.entity?.getId() || page.data.getIsDirty()) {
                return;
            }

            await window.oss_Await(page.data.refresh(false));
            (page.getControl() as Array<any>).filter(c => /subgrid|timeline|notes/i.test(`${c.getControlType?.()} ${c.getName()}`)).forEach(c => c.refresh?.());
        });

        await this.xrmUiTest.waitForIdleness();
    };

    /**
     * Gets the notifications which are currently shown: of the form, of the app, of fields and toasts
     */
    getNotifications = async (): Promise<Array<NotificationInfo>> => {
        // Several notifications are collapsed into "You have 2 notifications. Select to view."
        const collapsed = this._page.locator("[data-id='notificationWrapper'][aria-expanded='false']").filter({ visible: true }).first();

        if (await collapsed.isVisible()) {
            await collapsed.click();
            await this._page.locator("[data-id='notificationWrapper'][aria-expanded='true']").first().waitFor({ timeout: 5000 }).catch(() => undefined);
        }

        return this._page.evaluate(() => {
            const visible = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(e => e.getClientRects().length);
            const text = (e: HTMLElement) => e.innerText.replace(/\s+/g, " ").trim();
            const dataId = (e: HTMLElement) => e.getAttribute("data-id")!;

            return [
                ...visible("span[data-id$='Notification']").map(e => ({ scope: e.closest("#notificationWrapperglobal-notification-list") ? "app" as const : "form" as const, text: text(e) })),
                ...visible("[data-id$='-error-message']").map(e => ({ scope: "field" as const, text: text(e), field: dataId(e).slice(0, -"-error-message".length) })),
                ...visible("[data-id^='ToastNotification_']").map(e => ({ scope: "toast" as const, text: text(e) }))
            ].filter(n => n.text);
        });
    };

    /**
     * Describes the form which is currently open: all attributes with their values, options and required levels, all controls with their labels,
     * visibility and disabled states and all tabs with their sections.
     *
     * This is what the natural language steps use for finding fields by their label. It is also very handy for exploring a form when writing tests.
     *
     * @param quickView Name or label of a quick view on the form, for describing its fields instead
     */
    describe = async (quickView?: string): Promise<FormDescription> => {
        let formOpen: boolean;

        try {
            await EnsureXrmGetter(this._page);

            formOpen = await this._page.evaluate(() => {
                const page = window.oss_FindXrm().Page as any;

                return !!(page && page.data && page.data.entity);
            });
        }
        catch (e) {
            throw new RethrownError("Error when describing the current form. Is a form open?", e);
        }

        if (!formOpen) {
            const dialog = await this.xrmUiTest.Dialog.get();

            if (dialog.isOpen) {
                throw new Error(`The form can't be read, because Dynamics 365 shows a dialog: ${[dialog.title, dialog.text].filter(Boolean).join(" - ")}`);
            }

            throw new Error("No form is open. Open a record or the form for a new one first, e.g. with the step \"Create a new account\" or Navigation.openCreateForm(\"account\").");
        }

        try {
            return await this._page.evaluate((quickView) => {
                const xrm = window.oss_FindXrm();
                const main = xrm.Page as any;
                let page = main;

                if (quickView !== undefined) {
                    const quickViews = (main.ui.quickForms?.get() ?? []) as Array<any>;
                    const fold = (text: string) => `${text ?? ""}`.trim().toLowerCase();
                    const found = quickViews.find(q => [q.getName(), q.getLabel?.()].some(n => fold(n) === fold(quickView)));

                    if (!found) {
                        throw new Error(`The form has no quick view '${quickView}'. Available: ${quickViews.map(q => `'${q.getLabel?.() || q.getName()}' (${q.getName()})`).join(", ") || "none"}`);
                    }

                    if (!found.isLoaded()) {
                        throw new Error(`The quick view '${quickView}' shows no record. Its lookup may be empty, or its tab was not opened yet.`);
                    }

                    page = { getControl: () => found.getControl(), getAttribute: () => found.getAttribute(), data: main.data, ui: { getFormType: () => 3 } };
                }

                const safe = <T>(func: () => T, fallback: T): T => {
                    try {
                        const value = func();

                        return value === undefined ? fallback : value;
                    }
                    catch {
                        return fallback;
                    }
                };

                const serialize = (value: unknown): unknown => {
                    if (value instanceof Date) {
                        return value.toISOString();
                    }

                    if (Array.isArray(value)) {
                        return value.map(v => (v && typeof v === "object" && "entityType" in v)
                            ? { id: (v as any).id, name: (v as any).name, entityType: (v as any).entityType }
                            : v);
                    }

                    return value ?? null;
                };

                const controls: Array<any> = safe(() => page.getControl() as Array<any>, []);
                const attributes: Array<any> = safe(() => page.getAttribute() as Array<any>, []);
                const tabs: Array<any> = safe(() => page.ui.tabs.get() as Array<any>, []);

                const controlInfos = controls.map(control => {
                    const section = safe(() => control.getParent(), undefined);
                    const tab = section ? safe(() => section.getParent(), undefined) : undefined;

                    return {
                        name: safe(() => control.getName() as string, ""),
                        label: safe(() => control.getLabel() as string, ""),
                        type: safe(() => control.getControlType() as string, "standard"),
                        attribute: safe(() => control.getAttribute().getName() as string | undefined, undefined),
                        visible: safe(() => !!control.getVisible(), true) && (!section || safe(() => !!section.getVisible(), true)) && (!tab || safe(() => !!tab.getVisible(), true)),
                        disabled: safe(() => !!control.getDisabled(), false),
                        tab: tab ? safe(() => tab.getName() as string, undefined) : undefined,
                        tabLabel: tab ? safe(() => tab.getLabel() as string, undefined) : undefined,
                        section: section ? safe(() => section.getName() as string, undefined) : undefined,
                        sectionLabel: section ? safe(() => section.getLabel() as string, undefined) : undefined,
                        entityName: safe(() => (typeof control.getEntityName === "function" ? control.getEntityName() as string : undefined), undefined)
                    };
                });

                const attributeInfos = attributes.map(attribute => {
                    const type = safe(() => attribute.getAttributeType() as string, "string");
                    const hasOptions = typeof attribute.getOptions === "function";

                    return {
                        name: attribute.getName() as string,
                        type,
                        format: safe(() => attribute.getFormat() as string | undefined, undefined),
                        requiredLevel: safe(() => attribute.getRequiredLevel() as string, "none"),
                        value: serialize(safe(() => attribute.getValue(), undefined)),
                        isDirty: safe(() => !!attribute.getIsDirty(), false),
                        options: hasOptions ? safe(() => (attribute.getOptions() as Array<any>).map(o => ({ text: `${o.text}`, value: o.value })), undefined) : undefined,
                        lookupTypes: type === "lookup"
                            ? safe(() => (attribute.controls.get() as Array<any>).map(c => (typeof c.getEntityTypes === "function" ? c.getEntityTypes() : undefined)).find(t => t?.length) as Array<string> | undefined, undefined)
                            : undefined,
                        controls: safe(() => (attribute.controls.get() as Array<any>).map(c => c.getName() as string), [])
                    };
                });

                const currentForm = safe(() => page.ui.formSelector.getCurrentItem(), undefined);

                return {
                    entityName: safe(() => page.data.entity.getEntityName() as string, ""),
                    id: safe(() => page.data.entity.getId() as string, ""),
                    formType: safe(() => page.ui.getFormType() as number, 0),
                    formId: currentForm ? safe(() => currentForm.getId() as string, undefined) : undefined,
                    formLabel: currentForm ? safe(() => currentForm.getLabel() as string, undefined) : undefined,
                    isDirty: safe(() => !!page.data.getIsDirty(), false),
                    attributes: attributeInfos,
                    controls: controlInfos,
                    tabs: tabs.map(tab => ({
                        name: safe(() => tab.getName() as string, ""),
                        label: safe(() => tab.getLabel() as string, ""),
                        visible: safe(() => !!tab.getVisible(), true),
                        expanded: safe(() => tab.getDisplayState() === "expanded", true),
                        sections: safe(() => (tab.sections.get() as Array<any>).map(section => ({
                            name: safe(() => section.getName() as string, ""),
                            label: safe(() => section.getLabel() as string, ""),
                            visible: safe(() => !!section.getVisible(), true)
                        })), [])
                    }))
                };
            }, quickView);
        }
        catch (e) {
            throw new RethrownError("Error when describing the current form. Is a form open?", e);
        }
    };
}
