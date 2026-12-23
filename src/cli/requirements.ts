import type { XrmUiTest } from "../xrm/XrmUITest";

/**
 * What to ask for if nobody describes the tests: a suite for the form itself
 */
export const describeFormSuite = async (xrm: XrmUiTest, entityName: string): Promise<string> => {
    // Business rules are processes of category 2. Not everybody may read them, the suite is useful without them as well.
    const rules = await xrm.WebApi.retrieveMultipleRecords("workflow", `?$select=name,description&$filter=category eq 2 and type eq 1 and statecode eq 1 and primaryentity eq '${entityName}'`)
        .then(r => r.entities as Array<{ name: string; description?: string }>, () => []);

    return [
        `Propose a test suite for the ${entityName} form which is described above. Cover: creating a record with all required fields, saving without each kind of required field, fields which are locked or hidden, the values of the choices which matter, and the tabs and subgrids.`,
        rules.length ? `These business rules are active. Their logic is not known, only test what name and description say clearly:\n${rules.map(r => `- ${r.name}${r.description ? `: ${r.description}` : ""}`).join("\n")}` : undefined
    ].filter(Boolean).join("\n\n");
};
