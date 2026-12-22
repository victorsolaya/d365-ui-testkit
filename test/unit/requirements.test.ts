import { createServer, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { readWorkItem } from "../../src/cli/requirements";

let server: Server;
let url: string;

beforeAll(async () => {
    server = createServer((request, response) => {
        if (request.headers.authorization !== `Basic ${Buffer.from(":secret").toString("base64")}`) {
            response.writeHead(302, { location: "/signin" }).end();
            return;
        }

        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
            fields: {
                "System.Title": "Credit hold",
                "System.Description": "<div>As a <b>clerk</b> I&nbsp;want R&amp;D</div>",
                "Microsoft.VSTS.Common.AcceptanceCriteria": "<ul><li>Limit is locked</li><li>Limit &gt; 0</li></ul>"
            }
        }));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/contoso/Sales/`;
});

afterAll(() => { server.close(); });

test("reads a work item as plain text", async () => {
    expect(await readWorkItem("7", { azureDevOps: { url } }, "secret")).toBe("Credit hold\n\nDescription:\nAs a clerk I want R&D\n\nAcceptance criteria (each one becomes at least one scenario):\n- Limit is locked\n- Limit > 0");
});

test("explains what is missing", async () => {
    await expect(readWorkItem("7", { azureDevOps: { url } }, "wrong")).rejects.toThrow("Is AZURE_DEVOPS_PAT valid?");
    await expect(readWorkItem("7", {}, "secret")).rejects.toThrow("azureDevOps");
    await expect(readWorkItem("7/../8", { azureDevOps: { url } }, "secret")).rejects.toThrow("not the number");
});
