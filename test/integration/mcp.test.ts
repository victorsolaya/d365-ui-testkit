import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { MCP_PROTOCOL_VERSIONS, serveMcp } from "../../src/mcp/server";
import { fastSettings } from "../helpers";

/**
 * Connects the official MCP client to our server through a pair of streams, the same way a real client talks to it through stdio
 */
class StreamTransport implements Transport {
    onclose?: () => void;
    onerror?: (error: Error) => void;
    onmessage?: (message: JSONRPCMessage) => void;

    readonly received: Array<JSONRPCMessage> = [];

    constructor(private readonly toServer: PassThrough, private readonly fromServer: PassThrough) { }

    start(): Promise<void> {
        createInterface({ input: this.fromServer }).on("line", line => {
            const message = JSON.parse(line) as JSONRPCMessage;

            this.received.push(message);
            this.onmessage?.(message);
        });

        return Promise.resolve();
    }

    send(message: JSONRPCMessage): Promise<void> {
        this.toServer.write(`${JSON.stringify(message)}\n`);
        return Promise.resolve();
    }

    close(): Promise<void> {
        this.toServer.end();
        this.onclose?.();
        return Promise.resolve();
    }
}

interface ToolAnswer {
    isError?: boolean;
    content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
}

describe("MCP server", () => {
    let folder: string;
    let client: Client;
    let transport: StreamTransport;
    let toServer: PassThrough;
    let served: Promise<void>;

    const call = async (name: string, args: Record<string, unknown> = {}) => {
        const answer = await client.callTool({ name, arguments: args }) as ToolAnswer;

        return { isError: !!answer.isError, text: answer.content.map(c => c.text ?? "").join("\n"), content: answer.content };
    };

    beforeAll(async () => {
        folder = await mkdtemp(path.join(tmpdir(), "d365-mcp-"));
        toServer = new PassThrough();

        const fromServer = new PassThrough();

        served = serveMcp({ input: toServer, output: fromServer, cwd: folder, config: { ...fastSettings, artifactsDir: "reports", assertTimeout: 1500 }, log: () => undefined });
        transport = new StreamTransport(toServer, fromServer);
        client = new Client({ name: "test-client", version: "1.0.0" });

        await client.connect(transport);
    });

    afterAll(async () => {
        await client?.close();
        await served;
        await rm(folder, { recursive: true, force: true });
    });

    test("negotiates the protocol and describes itself", () => {
        expect(client.getServerVersion()).toMatchObject({ name: "d365-ui-testkit" });
        expect(client.getServerCapabilities()).toEqual({ tools: { listChanged: false } });
        expect(client.getInstructions()).toContain("d365_list_steps");
        expect(MCP_PROTOCOL_VERSIONS).toContain((transport.received[0] as unknown as { result: { protocolVersion: string } }).result.protocolVersion);
    });

    test("lists its tools with valid schemas", async () => {
        const { tools } = await client.listTools();

        expect(tools.map(t => t.name)).toEqual(["d365_list_steps", "d365_open", "d365_run_steps", "d365_describe_form", "d365_check_scenario", "d365_run_scenario", "d365_save_scenario", "d365_screenshot", "d365_close"]);
        expect(tools.find(t => t.name === "d365_run_steps")?.inputSchema).toMatchObject({ type: "object", required: ["steps"] });
        // Secrets can't be handed over through a tool
        expect(JSON.stringify(tools)).not.toMatch(/"(password|mfaSecret|url|userName)"/i);

        await expect(client.ping()).resolves.toEqual({});
    });

    test("lists steps and checks scenarios without a browser", async () => {
        const steps = await call("d365_list_steps", { search: "subgrid" });
        const spanish = await call("d365_list_steps", { language: "es" });
        const good = await call("d365_check_scenario", { markdown: "# A\n## One\n- Create a new account\n- Save\n" });
        const bad = await call("d365_check_scenario", { markdown: "# A\n## One\n- Sav the record\n" });

        expect(steps.text).toContain("subgrid Contacts");
        expect(spanish.text).toContain("Guardar");
        expect(good.text).toBe("OK: 1 scenario(s), every step is understood.");
        expect(bad.text).toContain("line 3: Step is not understood: Sav the record");
        expect(bad.text).toContain("did you mean: Save the record");
    });

    test("explains wrong calls instead of failing", async () => {
        expect(await call("d365_run_steps", { steps: "Save" })).toMatchObject({ isError: true, text: expect.stringContaining("Call d365_open first") });
        expect(await call("d365_run_steps")).toMatchObject({ isError: true, text: expect.stringContaining("\"steps\" is required") });
        expect(await call("d365_list_steps", { language: "xx" })).toMatchObject({ isError: true, text: expect.stringContaining("one of: en, es, de, fr, pt") });
        expect(await call("d365_open", { fake: "yes" })).toMatchObject({ isError: true, text: expect.stringContaining("has to be a boolean") });
        expect(await call("d365_nonsense")).toMatchObject({ isError: true, text: expect.stringContaining("Unknown tool") });
        expect(await call("d365_check_scenario")).toMatchObject({ isError: true, text: expect.stringContaining("Pass either") });

        await expect(client.request({ method: "resources/list" }, expect.anything() as never)).rejects.toThrow();
    });

    test("never reads or writes outside of the project folder", async () => {
        const outside = await call("d365_check_scenario", { file: "../../../etc/passwd" });
        const absolute = await call("d365_save_scenario", { file: path.join(tmpdir(), "evil.d365.md"), markdown: "# A\n## One\n- Save\n" });
        const noScenario = await call("d365_check_scenario", { file: "package.json" });

        expect(outside).toMatchObject({ isError: true, text: expect.stringContaining("outside of the project folder") });
        expect(absolute).toMatchObject({ isError: true, text: expect.stringContaining("outside of the project folder") });
        expect(noScenario).toMatchObject({ isError: true, text: expect.stringContaining("is not a scenario file") });
        expect(existsSync(path.join(tmpdir(), "evil.d365.md"))).toBe(false);
    });

    test("drives the simulated environment: open, describe, try steps, save, run, screenshot, close", async () => {
        const opened = await call("d365_open", { fake: true });

        expect(opened).toMatchObject({ isError: false, text: expect.stringContaining("Opened the simulated environment") });

        const form = await call("d365_describe_form", { table: "account" });

        expect(form.text).toContain("Form: account");
        expect(form.text).toContain("\"Credit Limit\" · creditlimit · money · editable");
        expect(form.text).toContain("options: \"Competitor\", \"Customer\", \"Partner\", \"Preferred Customer\"");
        expect(form.text).toContain("Buttons:");

        // Steps as one text with a nested list, and variables which survive between calls
        const first = await call("d365_run_steps", { steps: "Fill in the form:\n  - Account Name: Mcp {{random}}\n  - Relationship Type: Customer\nSave\nRemember the record as customer" });

        expect(first).toMatchObject({ isError: false });
        expect(first.text).toMatch(/✓ Fill in the form:.*\n✓ Save.*\n✓ Remember the record as customer/);

        // Steps as a list are accepted as well
        const second = await client.callTool({ name: "d365_run_steps", arguments: { steps: ["Account Name is \"Mcp {{random}}\"", "Set Relationship Type to \"Custmer\"", "Save"] } }, undefined, { onprogress: () => undefined }) as ToolAnswer;
        const secondText = second.content[0].text ?? "";

        expect(second.isError).toBe(true);
        expect(secondText).toContain("✓ Account Name is \"Mcp {{random}}\"");
        expect(secondText).toContain("✗ Set Relationship Type to \"Custmer\"");
        expect(secondText).toContain("Did you mean: \"Customer\"");
        expect(secondText).toContain("- Save  (not run)");
        expect(transport.received.some(m => "method" in m && m.method === "notifications/progress")).toBe(true);

        const picture = await call("d365_screenshot");

        expect(picture.content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
        expect(Buffer.from(picture.content[0].data ?? "", "base64").subarray(1, 4).toString()).toBe("PNG");

        expect((await call("d365_run_steps", { steps: "Delete {{customer}} via API" })).isError).toBe(false);

        const scenario = "# Mcp\n\n## Passes @smoke\n- Create a new account\n- Set Credit Hold to Yes\n- Credit Limit is locked\n\n## Fails\n- Create a new account\n- Credit Limit is locked\n";
        const invalid = await call("d365_save_scenario", { file: "scenarios/mcp", markdown: "# Mcp\n## One\n- Make me a coffee\n" });
        const saved = await call("d365_save_scenario", { file: "scenarios/mcp", markdown: scenario });
        const again = await call("d365_save_scenario", { file: "scenarios/mcp.d365.md", markdown: scenario });

        expect(invalid).toMatchObject({ isError: true, text: expect.stringContaining("Not saved") });
        expect(saved.text).toContain(`Saved ${path.join("scenarios", "mcp.d365.md")} with 2 scenario(s)`);
        expect(await readFile(path.join(folder, "scenarios", "mcp.d365.md"), "utf8")).toBe(scenario);
        expect(again).toMatchObject({ isError: true, text: expect.stringContaining("already exists") });
        expect((await call("d365_save_scenario", { file: "scenarios/mcp.d365.md", markdown: scenario, overwrite: true })).isError).toBe(false);

        const run = await call("d365_run_scenario", { file: "scenarios/mcp.d365.md" });

        expect(run.isError).toBe(true);
        expect(run.text).toMatch(/✓ Passes/);
        expect(run.text).toMatch(/✗ Fails/);
        expect(run.text).toContain("screenshot: ");
        expect(run.text).toContain("2 scenario(s): 1 passed, 1 failed, 0 skipped");
        expect(existsSync(path.join(folder, "reports"))).toBe(true);

        const filtered = await call("d365_run_scenario", { file: "scenarios/mcp.d365.md", tags: "@smoke" });

        expect(filtered).toMatchObject({ isError: false, text: expect.stringContaining("1 scenario(s): 1 passed") });
        expect(await call("d365_run_scenario", { file: "scenarios/mcp.d365.md", name: "nothing" })).toMatchObject({ isError: true, text: "No scenario matched the filters." });

        expect((await call("d365_close")).text).toBe("Browser closed.");
        expect((await call("d365_close")).text).toBe("No browser was open.");
    });
});
