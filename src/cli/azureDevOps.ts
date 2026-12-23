import type { ScenarioResult } from "../natural/runner";
import type { D365TestConfig } from "./config";

type Settings = Pick<D365TestConfig, "azureDevOps">;

/** Rich text fields of work items are HTML */
const htmlToText = (html: string): string => html
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").trim();

/** Steps of a test case are XML, which contains escaped HTML */
const testStepsToText = (xml: string): string => [...xml.matchAll(/<step [\s\S]*?<\/step>/g)].map(([step], index) => {
    const [action, expected] = [...step.matchAll(/<parameterizedString[^>]*>([\s\S]*?)<\/parameterizedString>/g)].map(([, text]) => htmlToText(htmlToText(text)).replace(/\n/g, " "));

    return `${index + 1}. ${action ?? ""}${expected ? ` (expected: ${expected})` : ""}`;
}).join("\n");

/**
 * Calls Azure DevOps. The token is only read from the environment variable AZURE_DEVOPS_PAT.
 */
const request = async <T>(what: string, scope: string, query: string, { azureDevOps }: Settings, token = process.env.AZURE_DEVOPS_PAT, method = "GET", body?: unknown): Promise<T> => {
    if (!azureDevOps?.url) {
        throw new Error("Set the project in d365-test.config.json, e.g. \"azureDevOps\": { \"url\": \"https://dev.azure.com/contoso/Sales\" }");
    }

    if (!token) {
        throw new Error(`Set the environment variable AZURE_DEVOPS_PAT to a personal access token with the scope "${scope}"`);
    }

    const response = await fetch(`${azureDevOps.url.replace(/\/+$/, "")}/_apis/${query}${query.includes("?") ? "&" : "?"}api-version=7.1`, {
        method,
        headers: { Authorization: `Basic ${Buffer.from(`:${token}`).toString("base64")}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        // Without valid credentials, Azure DevOps redirects to its sign in page
        redirect: "manual"
    });

    if (!response.ok || response.status === 203) {
        throw new Error(`${what} failed, Azure DevOps answered with status ${response.status}.${[203, 302, 401, 403].includes(response.status) ? ` Is AZURE_DEVOPS_PAT valid, and does it have the scope "${scope}"?` : ""}`);
    }

    return await response.json() as T;
};

/**
 * Reads title, description, acceptance criteria and test steps of a work item
 */
export const readWorkItem = async (id: string, settings: Settings, token?: string): Promise<string> => {
    if (!/^\d+$/.test(id)) {
        throw new Error(`"${id}" is not the number of a work item`);
    }

    const { fields } = await request<{ fields: Record<string, string | undefined> }>(`Reading work item ${id}`, "Work Items (Read)", `wit/workitems/${id}`, settings, token);
    const part = (title: string, name: string, toText = htmlToText) => fields[name] ? `${title}:\n${toText(fields[name])}` : undefined;

    return [
        fields["System.Title"],
        part("Description", "System.Description"),
        part("Steps to reproduce", "Microsoft.VSTS.TCM.ReproSteps"),
        part("Acceptance criteria (each one becomes at least one scenario)", "Microsoft.VSTS.Common.AcceptanceCriteria"),
        part(`Steps of the test case (they become one scenario with the tag @TC${id})`, "Microsoft.VSTS.TCM.Steps", testStepsToText)
    ].filter(Boolean).join("\n\n");
};

/**
 * Publishes the results of scenarios with a tag like @TC123 to the test case 123 of the configured test plan
 *
 * @returns Number of the test run, undefined if no scenario belongs to a test case of the plan
 */
export const publishTestResults = async (scenarios: Array<ScenarioResult>, settings: Settings, token?: string): Promise<{ runId: number; testCases: number } | undefined> => {
    const planId = settings.azureDevOps?.testPlan;

    if (!planId) {
        throw new Error("Set the number of the test plan in d365-test.config.json, e.g. \"azureDevOps\": { \"url\": \"https://dev.azure.com/contoso/Sales\", \"testPlan\": 42 }");
    }

    const call = <T>(query: string, method = "GET", body?: unknown) => request<T>("Publishing the results", "Test Management (Read & write)", query, settings, token, method, body);
    const byCase = new Map<string, Array<ScenarioResult>>();

    for (const scenario of scenarios.filter(s => s.status !== "skipped")) {
        for (const id of scenario.tags.flatMap(tag => /^@tc[-_]?(\d+)$/i.exec(tag)?.[1] ?? [])) {
            byCase.set(id, [...byCase.get(id) ?? [], scenario]);
        }
    }

    if (!byCase.size) {
        return undefined;
    }

    const { points } = await call<{ points: Array<{ id: number; url: string; testCase: { id: string } }> }>("test/points", "POST", { PointsFilter: { TestcaseIds: [...byCase.keys()].map(Number) } });
    const ofPlan = points.filter(p => new RegExp(`/plans/${planId}/`, "i").test(p.url));

    if (!ofPlan.length) {
        return undefined;
    }

    const { id: runId } = await call<{ id: number }>("test/runs", "POST", { name: `d365-test ${new Date().toISOString()}`, plan: { id: String(planId) }, pointIds: ofPlan.map(p => p.id), automated: true });
    const { value } = await call<{ value: Array<{ id: number; testCase: { id: string } }> }>(`test/runs/${runId}/results`);

    await call(`test/runs/${runId}/results`, "PATCH", value.map(({ id, testCase }) => {
        const results = byCase.get(String(testCase.id)) ?? [];
        const failed = results.filter(r => r.status === "failed");

        return {
            id,
            state: "Completed",
            outcome: failed.length ? "Failed" : "Passed",
            durationInMs: results.reduce((sum, r) => sum + r.durationMs, 0),
            comment: results.map(r => `${r.status}: ${r.name}`).join("\n").slice(0, 1000),
            ...(failed.length ? { errorMessage: failed.map(r => `${r.failedStep?.text ?? r.name}\n${r.error?.message ?? ""}`).join("\n\n") } : {})
        };
    }));
    await call(`test/runs/${runId}`, "PATCH", { state: "Completed" });

    return { runId, testCases: new Set(ofPlan.map(p => p.testCase.id)).size };
};
