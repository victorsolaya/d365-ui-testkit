import { RethrownError } from "../utils/RethrownError";
import { foldLabel, isGuid, normalizeGuid, suggest } from "../utils/Text";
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
}

/**
 * Module for finding apps, tables and records by the names which users see, instead of ids and logical names
 */
export class Metadata extends XrmModule {
    private _apps?: Array<AppInfo>;
    private _entities?: Array<EntityInfo>;

    private fetchJson = async (query: string): Promise<any> => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(async (query: string) => {
            const xrm = window.oss_FindXrm();
            const clientUrl = xrm.Utility.getGlobalContext().getClientUrl().replace(/\/+$/, "");

            const response = await fetch(`${clientUrl}/api/data/v9.2/${query}`, {
                headers: { "Accept": "application/json", "OData-MaxVersion": "4.0", "OData-Version": "4.0" }
            });

            if (!response.ok) {
                throw new Error(`Request to ${query.split("?")[0]} failed with status ${response.status}`);
            }

            return response.json();
        }, query);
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
                const result = await this.fetchJson("EntityDefinitions?$select=LogicalName,DisplayName,DisplayCollectionName,PrimaryNameAttribute,PrimaryIdAttribute");

                this._entities = (result.value as Array<any>).map(e => ({
                    logicalName: e.LogicalName,
                    displayName: e.DisplayName?.UserLocalizedLabel?.Label ?? undefined,
                    displayCollectionName: e.DisplayCollectionName?.UserLocalizedLabel?.Label ?? undefined,
                    primaryNameAttribute: e.PrimaryNameAttribute ?? undefined,
                    primaryIdAttribute: e.PrimaryIdAttribute ?? undefined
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
     * @param nameOrLabel For example "account", "Account" or "Accounts". Display names are matched in the language of the current user.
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
            ?? entities.find(e => foldLabel(e.displayCollectionName ?? "") === wanted);

        if (!match) {
            const hints = suggest(nameOrLabel, entities.flatMap(e => [e.logicalName, e.displayName ?? "", e.displayCollectionName ?? ""]));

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
                    const metadata: any = await xrm.Utility.getEntityMetadata(logicalName, []);

                    primaryName = metadata.PrimaryNameAttribute;
                    primaryId = metadata.PrimaryIdAttribute;
                }

                const filter = encodeURIComponent(`${primaryName} eq '${recordName.replace(/'/g, "''")}'`);
                const result = await xrm.WebApi.retrieveMultipleRecords(logicalName, `?$select=${primaryId},${primaryName}&$filter=${filter}&$top=2`);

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

    /**
     * Forgets everything which was cached, e.g. after switching to another organization
     */
    clearCache = () => {
        this._apps = undefined;
        this._entities = undefined;
    };
}
