import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * Module for interacting with D365 Web API
 */
export class WebApi extends XrmModule {
    /**
     * Create a single record
     *
     * @param entityLogicalName Entity logical name of the record to create
     * @param data JSON Object with attribute names and values
     * @returns Promise which fulfills once the record has been created
     */
    createRecord = async (entityLogicalName: string, data: any): Promise<Xrm.CreateResponse> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate(async ([entityLogicalName, data]) => {
                const xrm = window.oss_FindXrm();
                const result = await window.oss_Await(xrm.WebApi.createRecord(entityLogicalName, data));

                return { entityType: result.entityType, id: result.id } as Xrm.CreateResponse;
            }, [entityLogicalName, data] as [string, any]);
        }
        catch (e) {
            throw new RethrownError(`Error when creating '${entityLogicalName}' record`, e);
        }
    };

    /**
     * Retrieves a single record
     *
     * @param entityLogicalName Entity LogicalName of the record to retrieve
     * @param id ID of the record to retrieve
     * @param options OData system query options
     * @returns Promise which fulfills with the requested record data
     */
    retrieveRecord = async (entityLogicalName: string, id: string, options?: string): Promise<any> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate(([entityLogicalName, id, options]) => {
                const xrm = window.oss_FindXrm();

                return window.oss_Await(xrm.WebApi.retrieveRecord(entityLogicalName, id, options));
            }, [entityLogicalName, id, options] as [string, string, string | undefined]);
        }
        catch (e) {
            throw new RethrownError(`Error when retrieving '${entityLogicalName}' record ${id}`, e);
        }
    };

    /**
     * Retrieves multiple records
     *
     * @param entityLogicalName Entity logical name of the entity to retrieve
     * @param options OData system query options or FetchXML query
     * @param maxPageSize Specify the number of records to return per page
     * @returns Promise which fulfills with the data once the retrieval succeeds
     */
    retrieveMultipleRecords = async (entityLogicalName: string, options?: string, maxPageSize?: number): Promise<Xrm.RetrieveMultipleResult> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate(([entityLogicalName, options, maxPageSize]) => {
                const xrm = window.oss_FindXrm();

                return window.oss_Await(xrm.WebApi.retrieveMultipleRecords(entityLogicalName, options, maxPageSize));
            }, [entityLogicalName, options, maxPageSize] as [string, string | undefined, number | undefined]);
        }
        catch (e) {
            throw new RethrownError(`Error when retrieving '${entityLogicalName}' records`, e);
        }
    };

    /**
     * Updates a single record
     *
     * @param entityLogicalName Entity logical name of the record to retrieve
     * @param id ID of the record to update
     * @param data JSON Object with attribute names and values
     * @returns Promise which fulfills once the update succeeds
     */
    updateRecord = async (entityLogicalName: string, id: string, data: any): Promise<any> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate(([entityLogicalName, id, data]) => {
                const xrm = window.oss_FindXrm();

                return window.oss_Await(xrm.WebApi.updateRecord(entityLogicalName, id, data));
            }, [entityLogicalName, id, data] as [string, string, any]);
        }
        catch (e) {
            throw new RethrownError(`Error when updating '${entityLogicalName}' record ${id}`, e);
        }
    };

    /**
     * Links two records of a many-to-many relationship
     *
     * @param relationship Name of the relationship, e.g. "accountleads_association"
     */
    associate = async (record: { entityType: string; id: string }, related: { entityType: string; id: string }, relationship: string): Promise<void> => {
        try {
            const [from, to] = await Promise.all([record, related].map(r => this.xrmUiTest.Metadata.resolveEntity(r.entityType)));

            await this._page.evaluate(async ([from, relationship, to]) => {
                const url = `${window.oss_FindXrm().Utility.getGlobalContext().getClientUrl()}/api/data/v9.2/`;
                const response = await fetch(`${url}${from}/${relationship}/$ref`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "OData-MaxVersion": "4.0", "OData-Version": "4.0" },
                    body: JSON.stringify({ "@odata.id": `${url}${to}` })
                });

                if (!response.ok) {
                    throw new Error(((await response.json().catch(() => undefined)) as any)?.error?.message ?? `Status ${response.status}`);
                }
            }, [`${from.entitySetName!}(${record.id})`, encodeURIComponent(relationship), `${to.entitySetName!}(${related.id})`]);
        }
        catch (e) {
            throw new RethrownError(`Error when linking ${record.entityType} and ${related.entityType} through '${relationship}'`, e);
        }
    };

    /**
     * Delete a single record
     *
     * @param entityLogicalName Entity logical name of the record to retrieve
     * @param id ID of the record to delete
     * @returns Promise which fulfills once the deletion succeeds
     */
    deleteRecord = async (entityLogicalName: string, id: string): Promise<any> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate(([entityLogicalName, id]) => {
                const xrm = window.oss_FindXrm();

                return window.oss_Await(xrm.WebApi.deleteRecord(entityLogicalName, id));
            }, [entityLogicalName, id] as [string, string]);
        }
        catch (e) {
            throw new RethrownError(`Error when deleting '${entityLogicalName}' record ${id}`, e);
        }
    };
}
