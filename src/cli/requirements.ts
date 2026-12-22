import type { XrmUiTest } from "../xrm/XrmUITest";
import type { D365TestConfig } from "./config";

/** Rich text fields of work items are HTML */
const htmlToText = (html: string): string => html
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").trim();

/**
 * Reads title, description and acceptance criteria of a work item in Azure DevOps. The token is only read from the environment variable AZURE_DEVOPS_PAT, it needs the scope "Work Items (Read)".
 */
export const readWorkItem = async (id: string, { azureDevOps }: Pick<D365TestConfig, "azureDevOps">, token = process.env.AZURE_DEVOPS_PAT): Promise<string> => {
    if (!/^\d+$/.test(id)) {
        throw new Error(`"${id}" is not the number of a work item`);
    }

    if (!azureDevOps?.url) {
        throw new Error("Set the project in d365-test.config.json, e.g. \"azureDevOps\": { \"url\": \"https://dev.azure.com/contoso/Sales\" }");
    }

    if (!token) {
        throw new Error("Set the environment variable AZURE_DEVOPS_PAT to a personal access token with the scope \"Work Items (Read)\"");
    }

    const response = await fetch(`${azureDevOps.url.replace(/\/+$/, "")}/_apis/wit/workitems/${id}?api-version=7.1`, {
        headers: { Authorization: `Basic ${Buffer.from(`:${token}`).toString("base64")}`, Accept: "application/json" },
        // Without valid credentials, Azure DevOps redirects to its sign in page
        redirect: "manual"
    });

    if (!response.ok) {
        throw new Error(`Work item ${id} can't be read, Azure DevOps answered with status ${response.status}.${[203, 302, 401, 403].includes(response.status) ? " Is AZURE_DEVOPS_PAT valid?" : ""}`);
    }

    const { fields } = await response.json() as { fields: Record<string, string | undefined> };
    const part = (title: string, name: string) => fields[name] ? `${title}:\n${htmlToText(fields[name])}` : undefined;

    return [fields["System.Title"], part("Description", "System.Description"), part("Steps to reproduce", "Microsoft.VSTS.TCM.ReproSteps"), part("Acceptance criteria (each one becomes at least one scenario)", "Microsoft.VSTS.Common.AcceptanceCriteria")]
        .filter(Boolean).join("\n\n");
};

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
