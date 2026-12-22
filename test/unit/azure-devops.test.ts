import { createServer, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { ScenarioResult } from "../../src/natural";
import { publishTestResults, readWorkItem } from "../../src/cli/azureDevOps";

let server: Server;
let url: string;
const calls: Array<{ method?: string; path: string; body: any }> = [];

beforeAll(async () => {
    server = createServer((request, response) => {
        if (request.headers.authorization !== `Basic ${Buffer.from(":secret").toString("base64")}`) {
            response.writeHead(302, { location: "/signin" }).end();
            return;
        }

        const answer = (body: unknown) => { response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body)); };
        const path = request.url!.replace(/^\/contoso\/Sales\/_apis\/|\?.*$/g, "");

        if (path.startsWith("test/")) {
            let text = "";

            request.on("data", chunk => { text += chunk; }).on("end", () => {
                calls.push({ method: request.method, path, body: text && JSON.parse(text) });

                answer(path === "test/points" ? { points: [{ id: 1, url: "x/Plans/42/Suites/6/Points/1", testCase: { id: "7" } }, { id: 2, url: "x/Plans/5/Suites/6/Points/2", testCase: { id: "7" } }, { id: 3, url: "x/Plans/42/Suites/6/Points/3", testCase: { id: "8" } }] }
                    : path === "test/runs" ? { id: 99 }
                        : request.method === "GET" ? { value: [{ id: 100000, testCase: { id: "7" } }, { id: 100001, testCase: { id: "8" } }] } : {});
            });
            return;
        }

        if (path === "wit/workitems/8") {
            answer({ fields: { "System.Title": "Case", "Microsoft.VSTS.TCM.Steps": "<steps id=\"0\" last=\"2\"><step id=\"2\" type=\"ValidateStep\"><parameterizedString isformatted=\"true\">&lt;P&gt;Save &amp;amp; close&lt;/P&gt;</parameterizedString><parameterizedString isformatted=\"true\">&lt;P&gt;Is saved&lt;/P&gt;</parameterizedString><description/></step><step id=\"3\" type=\"ActionStep\"><parameterizedString isformatted=\"true\">Leave</parameterizedString><parameterizedString isformatted=\"true\"></parameterizedString></step></steps>" } });
            return;
        }

        answer({
            fields: {
                "System.Title": "Credit hold",
                "System.Description": "<div>As a <b>clerk</b> I&nbsp;want R&amp;D</div>",
                "Microsoft.VSTS.Common.AcceptanceCriteria": "<ul><li>Limit is locked</li><li>Limit &gt; 0</li></ul>"
            }
        });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/contoso/Sales/`;
});

afterAll(() => { server.close(); });

test("reads a work item as plain text", async () => {
    expect(await readWorkItem("7", { azureDevOps: { url } }, "secret")).toBe("Credit hold\n\nDescription:\nAs a clerk I want R&D\n\nAcceptance criteria (each one becomes at least one scenario):\n- Limit is locked\n- Limit > 0");
});

test("explains what is missing", async () => {
    await expect(readWorkItem("7", { azureDevOps: { url } }, "wrong")).rejects.toThrow("Is AZURE_DEVOPS_PAT valid");
    await expect(readWorkItem("7", {}, "secret")).rejects.toThrow("azureDevOps");
    await expect(readWorkItem("7/../8", { azureDevOps: { url } }, "secret")).rejects.toThrow("not the number");
});

test("reads the steps of a test case", async () => {
    expect(await readWorkItem("8", { azureDevOps: { url } }, "secret")).toContain("@TC8):\n1. Save & close (expected: Is saved)\n2. Leave");
});

test("publishes the results of scenarios which belong to test cases of the plan", async () => {
    const scenario = (name: string, tag: string, status: "passed" | "failed" | "skipped"): ScenarioResult => ({ name, feature: "F", tags: [tag], status, durationMs: 10, steps: [], ...(status === "failed" ? { error: new Error("Wrong") } : {}) });
    const settings = { azureDevOps: { url, testPlan: 42 } };

    expect(await publishTestResults([scenario("a", "@smoke", "passed"), scenario("b", "@TC8", "skipped")], settings, "secret")).toBeUndefined();
    expect(calls).toEqual([]);

    expect(await publishTestResults([scenario("a", "@TC7", "passed"), scenario("b", "@tc7", "failed"), scenario("c", "@TC8", "passed")], settings, "secret")).toEqual({ runId: 99, testCases: 2 });
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(["POST test/points", "POST test/runs", "GET test/runs/99/results", "PATCH test/runs/99/results", "PATCH test/runs/99"]);
    expect(calls[1].body).toMatchObject({ plan: { id: "42" }, pointIds: [1, 3], automated: true });
    expect(calls[3].body).toMatchObject([{ id: 100000, outcome: "Failed", durationInMs: 20, errorMessage: "b\nWrong" }, { id: 100001, outcome: "Passed" }]);
    expect(calls[4].body).toEqual({ state: "Completed" });

    await expect(publishTestResults([], { azureDevOps: { url } }, "secret")).rejects.toThrow("testPlan");
});
