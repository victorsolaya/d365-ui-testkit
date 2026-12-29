import { RethrownError } from "../utils/RethrownError";
import { foldLabel, isGuid, normalizeGuid, suggest } from "../utils/Text";
import type { FormDescription } from "./Form";
import { EnsureXrmGetter, XrmModule } from "./Global";

export interface AppInfo {
    id: string;
    name: string;
    uniqueName: string;
}

export interface EntityInfo {
    logicalName: string;
    /** Display name in the language of the current user */
    displayName?: string;
    /** Plural display name in the language of the current user */
    displayCollectionName?: string;
    primaryNameAttribute?: string;
    primaryIdAttribute?: string;
    /** Name of the table in the Web API, e.g. accounts */
    entitySetName?: string;
    /** Singular and plural display names in all languages of the organization */
    translations?: Array<string>;
}

interface AttributeTranslations {
    labels: Array<string>;
    /** Labels of the options by their value */
    options: Map<number, Array<string>>;
}

const allLabels = (...labels: Array<any>): Array<string> => {
    return [...new Set(labels.flatMap(l => (l?.LocalizedLabels ?? []) as Array<any>).map(l => l.Label as string).filter(Boolean))];
};

/** Types of attributes which have options. The base type can't be queried. */
const OPTION_TYPES = ["Picklist", "MultiSelectPicklist", "State", "Status", "Boolean"];

/**
 * Module for finding apps, tables and records by the names which users see, instead of ids and logical names
 */
export class Metadata extends XrmModule {
    private _apps?: Array<AppInfo>;
    private _entities?: Array<EntityInfo>;
    private _isMultilingual?: boolean;
    private _translations = new Map<string, Map<string, AttributeTranslations>>();
    private _textColumns = new Map<string, Set<string>>();

    private fetchJson = async (query: string): Promise<any> => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(async ([query, crmUrl]) => {
            let clientUrl = crmUrl;

            try {
                clientUrl = window.oss_FindXrm().Utility.getGlobalContext().getClientUrl();
            }
            catch (e) {
                // Xrm is not available on the list of apps, from where an app has to be found by its name
                if (!clientUrl) {
                    throw e;
                }
            }

            const response = await fetch(`${clientUrl!.replace(/\/+$/, "")}/api/data/v9.2/${query}`, {
                headers: { "Accept": "application/json", "OData-MaxVersion": "4.0", "OData-Version": "4.0" }
            });

            if (!response.ok) {
                throw new Error(`Request to ${query.split("?")[0]} failed with status ${response.status}`);
            }

            return response.json();
        }, [query, this.xrmUiTest.crmUrl] as [string, string | undefined]);
    };

    /**
     * Gets all model-driven apps of the organization
     */
    getApps = async (): Promise<Array<AppInfo>> => {
        if (!this._apps) {
            try {
                const result = await this.fetchJson("appmodules?$select=appmoduleid,name,uniquename");

                this._apps = (result.value as Array<any>).map(a => ({ id: a.appmoduleid, name: a.name, uniqueName: a.uniquename }));
            }
            catch (e) {
                throw new RethrownError("Error when retrieving the apps of the organization", e);
            }
        }

        return this._apps;
    };

    /**
     * Finds an app by its id, display name or unique name
     *
     * @param nameOrId What you know about the app, e.g. "Sales Hub"
     * @returns The id of the app
     */
    resolveAppId = async (nameOrId: string): Promise<string> => {
        if (isGuid(nameOrId)) {
            return normalizeGuid(nameOrId);
        }

        const apps = await this.getApps();
        const wanted = foldLabel(nameOrId);
        const match = apps.find(a => foldLabel(a.name) === wanted) ?? apps.find(a => foldLabel(a.uniqueName) === wanted);

        if (!match) {
            const hints = suggest(nameOrId, apps.flatMap(a => [a.name, a.uniqueName]));

            throw new Error(`App '${nameOrId}' was not found.${hints.length ? ` Did you mean: ${hints.map(h => `'${h}'`).join(", ")}?` : ` Available apps: ${apps.map(a => a.name).join(", ")}`}`);
        }

        return match.id;
    };

    /**
     * Gets logical and display names of all tables
     */
    getEntities = async (): Promise<Array<EntityInfo>> => {
        if (!this._entities) {
            try {
                const result = await this.fetchJson("EntityDefinitions?$select=LogicalName,DisplayName,DisplayCollectionName,PrimaryNameAttribute,PrimaryIdAttribute,EntitySetName");

                this._entities = (result.value as Array<any>).map(e => ({
                    logicalName: e.LogicalName,
                    displayName: e.DisplayName?.UserLocalizedLabel?.Label ?? undefined,
                    displayCollectionName: e.DisplayCollectionName?.UserLocalizedLabel?.Label ?? undefined,
                    primaryNameAttribute: e.PrimaryNameAttribute ?? undefined,
                    primaryIdAttribute: e.PrimaryIdAttribute ?? undefined,
                    entitySetName: e.EntitySetName ?? undefined,
                    translations: allLabels(e.DisplayName, e.DisplayCollectionName)
                }));
            }
            catch (e) {
                throw new RethrownError("Error when retrieving the table definitions", e);
            }
        }

        return this._entities;
    };

    /**
     * Finds a table by its logical name or its (plural) display name
     *
     * @param nameOrLabel For example "account", "Account" or "Accounts". Display names of the current user's language win, those of the other languages of the organization work as well.
     * @returns The table information including the logical name
     */
    resolveEntity = async (nameOrLabel: string): Promise<EntityInfo> => {
        let entities: Array<EntityInfo>;

        try {
            entities = await this.getEntities();
        }
        catch (e) {
            // Without access to the definitions, logical names still work
            if (/^[a-z][a-z0-9_]*$/.test(nameOrLabel)) {
                return { logicalName: nameOrLabel };
            }

            throw e;
        }

        const wanted = foldLabel(nameOrLabel);

        const match = entities.find(e => e.logicalName === nameOrLabel.toLowerCase())
            ?? entities.find(e => foldLabel(e.displayName ?? "") === wanted)
            ?? entities.find(e => foldLabel(e.displayCollectionName ?? "") === wanted)
            ?? entities.find(e => e.translations?.some(t => foldLabel(t) === wanted));

        if (!match) {
            const hints = suggest(nameOrLabel, [...new Set(entities.flatMap(e => [e.logicalName, e.displayName ?? "", e.displayCollectionName ?? "", ...e.translations ?? []]))]);

            throw new Error(`Table '${nameOrLabel}' was not found by logical name or display name.${hints.length ? ` Did you mean: ${hints.map(h => `'${h}'`).join(", ")}?` : ""}`);
        }

        return match;
    };

    /**
     * Finds a record by its primary name, e.g. an account by its account name
     *
     * @param entityName Logical name or display name of the table
     * @param recordName Value of the primary name column. Has to be unique.
     * @returns Reference to the record
     */
    findRecordByName = async (entityName: string, recordName: string): Promise<Xrm.LookupValue> => {
        const entity = await this.resolveEntity(entityName);

        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate(async ([logicalName, recordName, knownPrimaryName, knownPrimaryId]) => {
                const xrm = window.oss_FindXrm();

                let primaryName = knownPrimaryName;
                let primaryId = knownPrimaryId;

                if (!primaryName || !primaryId) {
                    const metadata: any = await window.oss_Await(xrm.Utility.getEntityMetadata(logicalName, []));

                    primaryName = metadata.PrimaryNameAttribute;
                    primaryId = metadata.PrimaryIdAttribute;
                }

                const filter = encodeURIComponent(`${primaryName} eq '${recordName.replace(/'/g, "''")}'`);
                const result = await window.oss_Await(xrm.WebApi.retrieveMultipleRecords(logicalName, `?$select=${primaryId},${primaryName}&$filter=${filter}&$top=2`));

                if (!result.entities.length) {
                    throw new Error(`No ${logicalName} record named '${recordName}' was found`);
                }

                if (result.entities.length > 1) {
                    throw new Error(`There is more than one ${logicalName} record named '${recordName}'. Use the id for opening it.`);
                }

                return { entityType: logicalName, id: result.entities[0][primaryId as string] as string, name: result.entities[0][primaryName as string] as string };
            }, [entity.logicalName, recordName, entity.primaryNameAttribute, entity.primaryIdAttribute] as [string, string, string | undefined, string | undefined]);
        }
        catch (e) {
            throw new RethrownError(`Error when searching the ${entity.logicalName} record '${recordName}'`, e);
        }
    };

    private getTranslations = async (entityName: string): Promise<Map<string, AttributeTranslations>> => {
        const known = this._translations.get(entityName);

        if (known) {
            return known;
        }

        const attributes = `EntityDefinitions(LogicalName='${entityName}')/Attributes`;

        const [labels, ...options] = await Promise.all([
            this.fetchJson(`${attributes}?$select=LogicalName,DisplayName`),
            ...OPTION_TYPES.map(type => this.fetchJson(`${attributes}/Microsoft.Dynamics.CRM.${type}AttributeMetadata?$select=LogicalName&$expand=OptionSet`))
        ]);

        const translations = new Map((labels.value as Array<any>).map(a => [a.LogicalName as string, { labels: allLabels(a.DisplayName), options: new Map() } as AttributeTranslations]));

        for (const { LogicalName, OptionSet } of options.flatMap(o => o.value as Array<any>)) {
            for (const option of OptionSet?.Options ?? [OptionSet?.FalseOption, OptionSet?.TrueOption]) {
                if (option) {
                    translations.get(LogicalName)?.options.set(option.Value, allLabels(option.Label));
                }
            }
        }

        this._translations.set(entityName, translations);

        return translations;
    };

    /**
     * Adds the labels of all languages of the organization to the description of a form, so that a test which was written with Spanish labels
     * also works for a user who has D365 in English. Labels of tabs and sections are only available in the language of the user.
     *
     * @param form Result of Form.describe
     * @returns The description with translations. Unchanged if the organization has a single language, or if the definitions can't be read.
     */
    translateForm = async (form: FormDescription): Promise<FormDescription> => {
        try {
            this._isMultilingual ??= (await this.fetchJson("RetrieveProvisionedLanguages")).RetrieveProvisionedLanguages.length > 1;

            if (!this._isMultilingual || !form.entityName) {
                return form;
            }

            const [attributes, entities] = await Promise.all([this.getTranslations(form.entityName), this.getEntities()]);

            return {
                ...form,
                attributes: form.attributes.map(a => ({
                    ...a,
                    translations: attributes.get(a.name)?.labels,
                    options: a.options?.map(o => ({ ...o, translations: attributes.get(a.name)?.options.get(Number(o.value)) }))
                })),
                controls: form.controls.map(c => c.type === "subgrid" ? { ...c, translations: entities.find(e => e.logicalName === c.entityName)?.translations } : c)
            };
        }
        catch (e) {
            // Labels of the user's language and logical names work without the definitions.
            // If D365 refuses them, it will do so again. Anything else, e.g. a network error, may work for the next step.
            if (/failed with status 4/.test((e as Error)?.message)) {
                this._isMultilingual = false;
            }

            return form;
        }
    };

    /**
     * Finds columns of a table by their label in any language of the organization
     *
     * @returns Logical names of all columns with this label
     */
    findAttributes = async (entityName: string, label: string): Promise<Array<string>> => {
        const wanted = foldLabel(label);

        return [...await this.getTranslations(entityName)].filter(([, t]) => t.labels.some(l => foldLabel(l) === wanted)).map(([name]) => name);
    };

    /**
     * Checks if a column contains text, single or multiple lines. The Web API refuses numbers for those.
     *
     * @returns False as well if the definitions can't be read
     */
    isText = async (entityName: string, attributeName: string): Promise<boolean> => {
        let columns = this._textColumns.get(entityName);

        if (!columns) {
            try {
                const { value } = await this.fetchJson(`EntityDefinitions(LogicalName='${entityName}')/Attributes?$select=LogicalName,AttributeType`) as { value: Array<any> };

                columns = new Set(value.filter(a => ["String", "Memo"].includes(a.AttributeType)).map(a => a.LogicalName as string));
                this._textColumns.set(entityName, columns);
            }
            catch {
                return false;
            }
        }

        return columns.has(attributeName);
    };

    /**
     * Builds what the Web API needs for setting a lookup column, as the names of its navigation properties can't be derived from the column
     *
     * @returns For example { "parentcustomerid_account@odata.bind": "/accounts(...)" }
     */
    getLookupBinding = async (entityName: string, attributeName: string, target: { id: string; entityType: string }): Promise<Record<string, string>> => {
        try {
            const [{ value }, entity] = await Promise.all([
                this.fetchJson(`EntityDefinitions(LogicalName='${entityName}')/ManyToOneRelationships?$select=ReferencingAttribute,ReferencedEntity,ReferencingEntityNavigationPropertyName&$filter=ReferencingAttribute eq '${attributeName}'`) as Promise<{ value: Array<any> }>,
                this.resolveEntity(target.entityType)
            ]);
            // The owner is related to the table of all owners instead of users and teams
            const relationship = value.find(r => r.ReferencedEntity === target.entityType) ?? value.find(r => r.ReferencedEntity === "owner" && ["systemuser", "team"].includes(target.entityType));

            if (!relationship) {
                throw new Error(value.length ? `It can't refer to the table ${target.entityType}, only to: ${value.map(r => r.ReferencedEntity as string).join(", ")}` : "It is not a lookup");
            }

            return { [`${relationship.ReferencingEntityNavigationPropertyName as string}@odata.bind`]: `/${entity.entitySetName!}(${normalizeGuid(target.id)})` };
        }
        catch (e) {
            throw new RethrownError(`Error when preparing column '${attributeName}' of ${entityName}`, e);
        }
    };

    /**
     * Gets the lookup columns of a table which can refer to another table
     *
     * @returns Logical names of the columns
     */
    getLookupsTo = async (entityName: string, targetEntityName: string): Promise<Array<string>> => {
        try {
            const { value } = await this.fetchJson(`EntityDefinitions(LogicalName='${entityName}')/ManyToOneRelationships?$select=ReferencingAttribute,ReferencedEntity&$filter=ReferencedEntity eq '${targetEntityName}'`) as { value: Array<any> };

            return [...new Set(value.map(r => r.ReferencingAttribute as string))].sort();
        }
        catch (e) {
            throw new RethrownError(`Error when reading the lookups of ${entityName} to ${targetEntityName}`, e);
        }
    };

    /**
     * Finds a custom page by its logical name or display name
     *
     * @returns Its logical name
     */
    resolveCustomPage = async (nameOrLabel: string): Promise<string> => {
        const pages = await this.fetchJson("canvasapps?$select=name,displayname&$filter=canvasapptype eq 2").then(r => r.value as Array<{ name: string; displayname?: string }>, () => undefined);
        const wanted = foldLabel(nameOrLabel);
        const match = pages?.find(p => p.name === nameOrLabel) ?? pages?.find(p => foldLabel(p.displayname ?? "") === wanted);

        if (pages && !match) {
            const hints = suggest(nameOrLabel, pages.flatMap(p => [p.name, p.displayname ?? ""]));

            throw new Error(`There is no custom page '${nameOrLabel}'.${hints.length ? ` Did you mean: ${hints.map(h => `'${h}'`).join(", ")}?` : ""}`);
        }

        // Without access to the pages, their logical name still works
        return match?.name ?? nameOrLabel;
    };

    /**
     * Finds the tables which a solution changes: by itself or through its columns, forms, views and processes
     *
     * @param uniqueName Unique name of the solution
     * @returns Logical names of the tables, and the components which belong to no table, such as scripts and plug-ins. They can affect any table.
     */
    getSolutionTables = async (uniqueName: string): Promise<{ tables: Array<string>; others: Array<string> }> => {
        try {
            const solutions = await this.fetchJson(`solutions?$select=solutionid&$filter=uniquename eq '${uniqueName.replace(/'/g, "''")}'`);

            if (!solutions.value.length) {
                throw new Error("It does not exist");
            }

            const { value } = await this.fetchJson(`msdyn_solutioncomponentsummaries?$select=msdyn_objectid,msdyn_name,msdyn_primaryentityname,msdyn_componenttype&$filter=msdyn_solutionid eq '${solutions.value[0].solutionid as string}'`);

            const components = (value as Array<any>).map(c => ({ name: c.msdyn_name as string, table: ((c.msdyn_componenttype === 1 ? c.msdyn_name : c.msdyn_primaryentityname) as string | undefined)?.toLowerCase() }));

            return {
                tables: [...new Set(components.flatMap(c => c.table || []))].sort(),
                others: components.filter(c => !c.table).map(c => c.name)
            };
        }
        catch (e) {
            throw new RethrownError(`Error when reading the solution '${uniqueName}'`, e);
        }
    };

    /**
     * Finds a view of a table by its id or name. The names of the user's language win, the other languages of the organization work as well.
     *
     * @param entityName Logical name of the table
     * @param nameOrId For example "Active Accounts"
     */
    resolveView = async (entityName: string, nameOrId: string): Promise<{ id: string; type: "savedquery" | "userquery" }> => {
        try {
            const query = `$filter=returnedtypecode eq '${entityName}' and querytype eq 0 and statecode eq 0`;
            const [system, personal] = await Promise.all([
                this.fetchJson(`savedqueries?$select=name,savedqueryid&${query}`),
                this.fetchJson(`userqueries?$select=name,userqueryid&${query}`)
            ]);
            const views = [
                ...(system.value as Array<any>).map(v => ({ id: v.savedqueryid as string, name: v.name as string, type: "savedquery" as const })),
                ...(personal.value as Array<any>).map(v => ({ id: v.userqueryid as string, name: v.name as string, type: "userquery" as const }))
            ];
            const wanted = foldLabel(nameOrId);

            let match = views.find(v => isGuid(nameOrId) ? normalizeGuid(v.id) === normalizeGuid(nameOrId) : foldLabel(v.name) === wanted);

            if (!match && !isGuid(nameOrId)) {
                const translations = await Promise.all(views.filter(v => v.type === "savedquery").map(async v => ({
                    view: v,
                    names: await this.fetchJson(`RetrieveLocLabels(EntityMoniker=@m,AttributeName=@a,IncludeUnpublished=@u)?@m={'@odata.id':'savedqueries(${v.id})'}&@a='name'&@u=false`).then(r => allLabels(r.Label), () => [])
                })));

                match = translations.find(t => t.names.some(n => foldLabel(n) === wanted))?.view;
            }

            if (!match) {
                const hints = suggest(nameOrId, views.map(v => v.name));

                throw new Error(`View '${nameOrId}' was not found.${hints.length ? ` Did you mean: ${hints.map(h => `'${h}'`).join(", ")}?` : ` Available views: ${views.map(v => `'${v.name}'`).join(", ")}`}`);
            }

            return { id: match.id, type: match.type };
        }
        catch (e) {
            throw new RethrownError(`Error when searching the view '${nameOrId}' of ${entityName}`, e);
        }
    };

    /**
     * Forgets everything which was cached, e.g. after switching to another organization
     */
    clearCache = () => {
        this._apps = undefined;
        this._entities = undefined;
        this._isMultilingual = undefined;
        this._translations.clear();
        this._textColumns.clear();
    };
}
