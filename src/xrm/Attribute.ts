import { RethrownError } from "../utils/RethrownError";
import { foldText } from "../utils/Text";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * Define behavior during setting of field values
 */
export interface SetValueSettings {
    /**
     * Time to wait after setting a value to give onChange handlers time to work
     */
    settleTime?: number;
    /**
     * Set value no matter whether field is readonly or hidden
     */
    forceValue?: boolean;
}

/**
 * Module for interacting with D365 Attributes
 */
export class Attribute extends XrmModule {
    /**
     * Gets the required level of the specified attribute
     *
     * @param attributeName Name of the attribute
     * @returns Required level of the specified attribute
     */
    getRequiredLevel = async (attributeName: string) => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate((attributeName: string) => {
                const xrm = window.oss_FindXrm();
                const attribute = xrm.Page.getAttribute(attributeName);

                if (!attribute) {
                    throw new Error(`Attribute '${attributeName}' was not found on the form`);
                }

                return attribute.getRequiredLevel();
            }, attributeName);
        }
        catch (e) {
            throw new RethrownError(`Error when getting required level of attribute '${attributeName}'`, e);
        }
    };

    /**
     * Gets the value of the specified attribute
     *
     * @param attributeName Name of the attribute
     * @returns Value of the specified attribute
     */
    getValue = async (attributeName: string): Promise<any> => {
        try {
            await EnsureXrmGetter(this._page);

            const [attributeType, value] = await this._page.evaluate((attributeName: string) => {
                const xrm = window.oss_FindXrm();
                const attribute = xrm.Page.getAttribute(attributeName);

                if (!attribute) {
                    throw new Error(`Attribute '${attributeName}' was not found on the form`);
                }

                const attributeType = attribute.getAttributeType();

                const isDate = attributeType === "datetime";
                const value = attribute.getValue();

                return [attributeType, (isDate && value != null) ? (value as Date).toISOString() : value];
            }, attributeName);

            if (attributeType === "datetime" && typeof (value) === "string") {
                return new Date(Date.parse(value));
            }

            return value;
        }
        catch (e) {
            throw new RethrownError(`Error when getting value of attribute '${attributeName}'`, e);
        }
    };

    /**
     * Gets the options of the specified option set / choice attribute
     *
     * @param attributeName Name of the attribute
     * @returns All options which the attribute supports, regardless of whether a control filters them
     */
    getOptions = async (attributeName: string): Promise<Array<{ text: string; value: number }>> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate((attributeName: string) => {
                const xrm = window.oss_FindXrm();
                const attribute = xrm.Page.getAttribute(attributeName) as any;

                if (!attribute) {
                    throw new Error(`Attribute '${attributeName}' was not found on the form`);
                }

                if (typeof attribute.getOptions !== "function") {
                    throw new Error(`Attribute '${attributeName}' is of type '${attribute.getAttributeType()}', which has no options`);
                }

                return (attribute.getOptions() as Array<any>).map(o => ({ text: `${o.text}`, value: Number(o.value) }));
            }, attributeName);
        }
        catch (e) {
            throw new RethrownError(`Error when getting options of attribute '${attributeName}'`, e);
        }
    };

    /**
     * Sets the value of the specified attribute
     *
     * @param attributeName Name of the attribute
     * @param value Value to set
     * @param settings [{settleTime: 500, forceValue: false}] Settings defining time to wait (ms) after setting value for letting onChange events occur and whether to also write into hidden and readonly fields.
     * @returns Returns promise that resolves once value is set and settleTime is over
     */
    setValue = async (attributeName: string, value: any, settings?: number | SetValueSettings) => {
        try {
            const defaults: Required<SetValueSettings> = {
                settleTime: 500,
                forceValue: false
            };

            const safeSettings = {
                ...defaults,
                ...(typeof (settings) === "number" ? { settleTime: settings } : settings)
            };

            const isDate = Object.prototype.toString.call(value) === "[object Date]";
            await EnsureXrmGetter(this._page);

            await this._page.evaluate(([a, v, s]) => {
                const xrm = window.oss_FindXrm();
                const attribute = xrm.Page.getAttribute(a) as any;

                if (!attribute) {
                    throw new Error(`Attribute '${a}' was not found on the form`);
                }

                const editable = s.forceValue || attribute.controls.get().some((control: any) => {
                    return !control.getDisabled() && control.getVisible() && (!control.getParent() || control.getParent().getVisible()) && (!control.getParent() || !control.getParent().getParent() || control.getParent().getParent().getVisible());
                });

                if (!editable) {
                    throw new Error("Attribute has no unlocked and visible control, users can't set a value like that.");
                }

                // != null on purpose: undefined has to clear the value as well
                attribute.setValue(attribute.getAttributeType() === "datetime" && v != null ? new Date(v) : v);
                attribute.fireOnChange();
            }, [attributeName, isDate ? (value as Date).toISOString() : value, safeSettings] as [string, any, Required<SetValueSettings>]);

            await this._page.waitForTimeout(safeSettings.settleTime);
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when setting value of attribute '${attributeName}'`, e);
        }
    };

    /**
     * Sets multiple attribute values at once
     *
     * @param values JS object with keys matching the attribute names and values containing the values to set
     * @param settings [{settleTime: 500, forceValue: false}] Settings defining time to wait (ms) after setting value for letting onChange events occur and whether to also write into hidden and readonly fields.
     * @returns Returns promise that resolves once values are set and settleTime is over
     * @example XrmUiTest.Attribute.setValues({ name: "Account Name", creditlimit: 50000, customertypecode: 1, transactioncurrencyid: [{entityType: "transactioncurrency", name: "EURO", id: "someId"}] })
     */
    setValues = async (values: { [key: string]: any }, settings?: number | SetValueSettings) => {
        for (const attributeName of Object.keys(values)) {
            await this.setValue(attributeName, values[attributeName], settings);
        }
    };

    /**
     * Types into a lookup and reads which records it offers. Unlike setLookupByName this respects the filters of the lookup.
     * The results stay open, press Escape for closing them.
     *
     * @param attributeName Name of the lookup attribute. The lookup has to be visible and empty.
     * @param text What to type
     * @returns Names of the records
     */
    searchLookup = async (attributeName: string, text: string): Promise<Array<string>> => {
        try {
            const input = this._page.locator(`input[data-id*='LookupResultsDropdown_${attributeName}_textInputBox']`).first();
            const read = () => this._page.locator(`li[data-id*='LookupResultsDropdown_${attributeName}_resultsContainer']`).filter({ visible: true })
                .evaluateAll(items => items.map(e => (e as HTMLElement).innerText.trim().split("\n")[0].trim()));

            await input.waitFor({ timeout: Math.min(this.xrmUiTest.settings.timeout, 10_000) }).catch(() => {
                throw new Error("The lookup can't be typed into. Is its tab open, and is it editable and empty?");
            });

            await input.click();
            await input.fill(text);
            // Opening the lookup shows the recent records, they have to be gone before the results count
            await this._page.waitForTimeout(Math.min(1500, this.xrmUiTest.settings.settleTime));
            await this.xrmUiTest.waitForIdleness();

            let results = await read();

            for (const deadline = Date.now() + 5000; Date.now() < deadline;) {
                await this._page.waitForTimeout(300);

                const next = await read();

                if (next.length && next.join("\n") === results.join("\n")) {
                    break;
                }

                results = next;
            }

            return results;
        }
        catch (e) {
            throw new RethrownError(`Error when searching '${text}' in lookup '${attributeName}'`, e);
        }
    };

    /**
     * Fills a lookup like a user: types a text and picks one of the records which are offered
     *
     * @example await xrmTest.Attribute.pickFromLookup("primarycontactid", "Jane", "Jane Doe");
     */
    pickFromLookup = async (attributeName: string, text: string, recordName: string): Promise<void> => {
        await this.setValue(attributeName, null);

        const results = await this.searchLookup(attributeName, text);
        const index = results.findIndex(r => foldText(r) === foldText(recordName));

        if (index < 0) {
            await this._page.keyboard.press("Escape");
            throw new Error(`Lookup '${attributeName}' does not offer '${recordName}' when searching for '${text}'. It offers: ${results.map(r => `'${r}'`).join(", ") || "nothing. Many lookups are filtered, e.g. only offer contacts of the same account"}`);
        }

        await this._page.locator(`li[data-id*='LookupResultsDropdown_${attributeName}_resultsContainer']`).filter({ visible: true }).nth(index).click();
        await this._page.waitForTimeout(this.xrmUiTest.settings.settleTime > 500 ? 500 : this.xrmUiTest.settings.settleTime);
        await this.xrmUiTest.waitForIdleness();
    };

    /**
     * Fills a lookup like a user, with the "Advanced lookup" dialog
     *
     * @example await xrmTest.Attribute.pickFromAdvancedLookup("primarycontactid", "Jane", "Jane Doe");
     */
    pickFromAdvancedLookup = async (attributeName: string, text: string, recordName: string): Promise<void> => {
        try {
            await this.setValue(attributeName, null);
            await this.searchLookup(attributeName, text);
            // The link is at the end of a list which scrolls
            await this._page.locator(`[data-id*='LookupResultsDropdown_${attributeName}_advancedLookupBtnContainer']`).first().dispatchEvent("click", undefined, { timeout: 5_000 });

            const dialog = this._page.locator("[role='dialog']:has([id^='advanced_lookup_'][id$='_done_button']), [id^='advanced_lookup_'][id$='_container']").last();
            const search = dialog.locator("input[role='searchbox']").first();

            await search.waitFor({ timeout: 20_000 });
            await search.fill(text);
            await search.press("Enter");
            await this.xrmUiTest.waitForIdleness();

            const row = dialog.locator("[role='row'][row-index]").filter({ has: this._page.getByText(recordName, { exact: true }) }).first();

            try {
                await row.waitFor({ timeout: 10_000 });
            }
            catch {
                await dialog.locator("[id$='_cancel_button']").first().click();
                throw new Error(`It does not offer '${recordName}' when searching for '${text}'`);
            }

            // The name is a link which would open the record
            const box = row.locator("input[type='checkbox'], [role='checkbox']").first();

            if (!await box.isChecked()) {
                await box.dispatchEvent("click");
            }

            await dialog.locator("[id$='_done_button']").first().click({ timeout: 5_000 });
            await dialog.waitFor({ state: "hidden", timeout: 10_000 });
            await this.xrmUiTest.waitForIdleness();
        }
        catch (e) {
            throw new RethrownError(`Error when using the advanced lookup of '${attributeName}'`, e);
        }
    };

    /**
     * Sets a lookup attribute by searching the record with the specified name, just like a user would do it.
     *
     * @param attributeName Name of the lookup attribute
     * @param recordName Primary name of the record to set, e.g. the name of an account
     * @param entityType Only needed for lookups which support multiple tables (e.g. customer), if the name exists in more than one of them
     * @param settings Same as for setValue
     * @returns The lookup value which was set
     * @example await xrmTest.Attribute.setLookupByName("primarycontactid", "Jane Doe");
     */
    setLookupByName = async (attributeName: string, recordName: string, entityType?: string, settings?: number | SetValueSettings): Promise<Xrm.LookupValue> => {
        let reference: Xrm.LookupValue;

        try {
            await EnsureXrmGetter(this._page);

            reference = await this._page.evaluate(async ([attributeName, recordName, entityType]) => {
                const xrm = window.oss_FindXrm();
                const attribute = xrm.Page.getAttribute(attributeName) as any;

                if (!attribute) {
                    throw new Error(`Attribute '${attributeName}' was not found on the form`);
                }

                let entityTypes: Array<string> = entityType ? [entityType] : [];

                if (!entityTypes.length) {
                    for (const control of attribute.controls.get() as Array<any>) {
                        const types = typeof control.getEntityTypes === "function" ? control.getEntityTypes() : undefined;

                        if (types?.length) {
                            entityTypes = types;
                            break;
                        }
                    }
                }

                if (!entityTypes.length && typeof attribute.getLookupTypes === "function") {
                    entityTypes = (attribute.getLookupTypes() ?? []).map((t: any) => t.entityType ?? t);
                }

                if (!entityTypes.length) {
                    throw new Error("Could not determine which tables the lookup supports, please pass the entityType");
                }

                const matches: Array<Xrm.LookupValue> = [];

                for (const type of entityTypes) {
                    const metadata: any = await window.oss_Await(xrm.Utility.getEntityMetadata(type, []));
                    const primaryName = metadata.PrimaryNameAttribute;
                    const primaryId = metadata.PrimaryIdAttribute;
                    const filter = encodeURIComponent(`${primaryName} eq '${recordName.replace(/'/g, "''")}'`);

                    const result = await window.oss_Await(xrm.WebApi.retrieveMultipleRecords(type, `?$select=${primaryId},${primaryName}&$filter=${filter}&$top=2`));

                    matches.push(...result.entities.map((e: any) => ({ entityType: type, id: e[primaryId], name: e[primaryName] })));
                }

                if (!matches.length) {
                    throw new Error(`No ${entityTypes.join(" / ")} record named '${recordName}' was found`);
                }

                if (matches.length > 1) {
                    throw new Error(`Found ${matches.length} records named '${recordName}' (${matches.map(m => `${m.entityType} ${m.id}`).join(", ")}). Names have to be unique for setting lookups by name, or pass the entityType.`);
                }

                return matches[0];
            }, [attributeName, recordName, entityType] as [string, string, string | undefined]);
        }
        catch (e) {
            throw new RethrownError(`Error when searching the record '${recordName}' for lookup '${attributeName}'`, e);
        }

        await this.setValue(attributeName, [reference], settings);

        return reference;
    };
}
