import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

export type TimelineEntryType = "note" | "task" | "phonecall";

/**
 * Module for the timeline of the record which is currently open
 */
export class Timeline extends XrmModule {
    /**
     * Adds a note, task or phone call to the current record. It is created through the Web API, the timeline is refreshed afterwards.
     *
     * @param type What to add
     * @param text Text of the note, or subject of the activity
     * @returns The id of the new record. Notes and activities are deleted together with the record they belong to.
     */
    add = async (type: TimelineEntryType, text: string): Promise<string> => {
        try {
            await EnsureXrmGetter(this._page);

            const id = await this._page.evaluate(async ([type, text]) => {
                const xrm = window.oss_FindXrm();
                const { entityType, id } = (xrm.Page.data.entity as any).getEntityReference() as Xrm.LookupValue;

                if (!id) {
                    throw new Error("The record has to be saved first");
                }

                const { EntitySetName } = await window.oss_Await(xrm.Utility.getEntityMetadata(entityType, [])) as any;
                const target = `/${EntitySetName}(${id.replace(/[{}]/g, "")})`;

                const created = await window.oss_Await(type === "note"
                    ? xrm.WebApi.createRecord("annotation", { notetext: text, [`objectid_${entityType}@odata.bind`]: target })
                    : xrm.WebApi.createRecord(type, { subject: text, [`regardingobjectid_${entityType}_${type}@odata.bind`]: target }));

                (xrm.Page.getControl() as any as Array<any>).filter(c => /timeline|notes/i.test(`${c.getControlType?.()} ${c.getName()}`)).forEach(c => c.refresh?.());

                return created.id;
            }, [type, text] as [TimelineEntryType, string]);

            await this.xrmUiTest.waitForIdleness();

            return id;
        }
        catch (e) {
            throw new RethrownError(`Error when adding a ${type} to the timeline`, e);
        }
    };

    /**
     * Gets the texts of the entries which the timeline currently shows, the first one on top
     */
    getEntries = async (): Promise<Array<string>> => {
        return this._page.locator("[id^='timeline_record_container']").evaluateAll(entries => entries.map(e => (e as HTMLElement).innerText.replace(/\s+/g, " ").trim()));
    };
}
