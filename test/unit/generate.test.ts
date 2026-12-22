import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test } from "vitest";
import { buildSystemPrompt, DEFAULT_MODEL, generateScenario, ScenarioClient } from "../../src/ai/generate";

type Request = Parameters<ScenarioClient["beta"]["messages"]["create"]>[0];

const VALID = `# Accounts

## Credit hold locks the credit limit
- Create a new account
- Set Credit Hold to Yes
- Credit Limit is locked
`;

const INVALID = VALID.replace("- Credit Limit is locked", "- Verify that the credit limit can no longer be edited by anyone");

const answer = (text: string, extra: Record<string, unknown> = {}) => ({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: DEFAULT_MODEL,
    stop_reason: "end_turn",
    stop_details: null,
    content: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text }],
    usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 5000 },
    ...extra
});

const fakeClient = (...answers: Array<ReturnType<typeof answer> | Error>) => {
    const requests: Array<Request> = [];

    const client = {
        beta: {
            messages: {
                create: (request: Request) => {
                    // A copy, as the conversation keeps growing
                    requests.push(structuredClone(request));

                    const next = answers.shift();

                    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
                }
            }
        }
    } as unknown as ScenarioClient;

    return { client, requests };
};

describe("generateScenario", () => {
    test("asks Claude with a cached step catalog and returns the checked scenario", async () => {
        const { client, requests } = fakeClient(answer(VALID));
        const result = await generateScenario({ description: "  Check that credit hold locks the credit limit ", formDescription: "Form: account\n  - \"Credit Limit\" · creditlimit · money", client });

        expect(result).toMatchObject({ markdown: VALID, problems: [], attempts: 1, model: DEFAULT_MODEL });
        expect(result.usage).toHaveLength(1);
        expect(requests).toHaveLength(1);

        const [request] = requests;

        expect(request).toMatchObject({
            model: "claude-opus-5-5",
            max_tokens: 16000,
            thinking: { type: "adaptive" },
            output_config: { effort: "medium" },
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default"
        });

        // The stable part is cached, everything which changes per request lives in the messages
        expect(request.system).toEqual([{ type: "text", text: buildSystemPrompt("en"), cache_control: { type: "ephemeral" } }]);
        expect(request.messages).toHaveLength(1);
        expect(request.messages[0].content).toContain("\"Credit Limit\" · creditlimit");
        expect(request.messages[0].content).toMatch(/Check that credit hold locks the credit limit$/);
        expect(JSON.stringify(request.system)).not.toContain("credit hold locks");
    });

    test("the instructions are deterministic and contain the catalog of the language", () => {
        const english = buildSystemPrompt("en");
        const spanish = buildSystemPrompt("es");

        expect(buildSystemPrompt("en")).toBe(english);
        expect(english).toContain("Set Account Name to \"Contoso\"");
        expect(english).toContain("Write the scenario in English");
        expect(spanish).toContain("Guardar");
        expect(spanish).toContain("Write the scenario in Spanish");
    });

    test("lets Claude correct steps which are not understood", async () => {
        const first = answer(INVALID);
        const { client, requests } = fakeClient(first, answer(`\`\`\`markdown\n${VALID}\`\`\``));
        const result = await generateScenario({ description: "Credit hold", client, model: "claude-sonnet-5-5", effort: "low" });

        expect(result).toMatchObject({ markdown: VALID, problems: [], attempts: 2 });
        expect(requests).toHaveLength(2);
        expect(requests[1].model).toBe("claude-sonnet-5-5");
        expect(requests[1].output_config).toEqual({ effort: "low" });
        // Same prefix as the first request, so the cache is hit
        expect(requests[1].system).toEqual(requests[0].system);
        expect(requests[1].messages[0]).toEqual(requests[0].messages[0]);
        // The answer goes back untouched, including the thinking block
        expect(requests[1].messages[1]).toEqual({ role: "assistant", content: first.content });
        expect(requests[1].messages[2].content).toContain("Line 6 (\"Verify that the credit limit can no longer be edited by anyone\"): Step is not understood.");
    });

    test("returns the remaining problems if the correction did not help", async () => {
        const { client, requests } = fakeClient(answer(INVALID), answer(INVALID));
        const result = await generateScenario({ description: "Credit hold", client });

        expect(requests).toHaveLength(2);
        expect(result.attempts).toBe(2);
        expect(result.problems).toHaveLength(1);
        expect(result.problems[0]).toMatchObject({ line: 6, message: "Step is not understood" });

        const none = fakeClient(answer(INVALID));

        expect((await generateScenario({ description: "Credit hold", client: none.client, maxRepairs: 0 })).attempts).toBe(1);
        expect(none.requests).toHaveLength(1);
    });

    test("explains refusals, cut off answers and missing input", async () => {
        const refusal = fakeClient(answer("", { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: "Not allowed" }, content: [] }));
        const cutOff = fakeClient(answer(VALID, { stop_reason: "max_tokens" }));
        const empty = fakeClient(answer("  "));

        await expect(generateScenario({ description: "x", client: refusal.client })).rejects.toThrow("Claude declined to write this scenario: Not allowed");
        await expect(generateScenario({ description: "x", client: cutOff.client })).rejects.toThrow("cut off");
        await expect(generateScenario({ description: "x", client: empty.client })).rejects.toThrow("empty answer");
        await expect(generateScenario({ description: "   " })).rejects.toThrow("A description of what to test is needed");
    });

    test("turns API errors into messages which say what to do", async () => {
        const failing = (status: number, message: string) => fakeClient(Anthropic.APIError.generate(status, { type: "error", error: { type: "error", message } }, message, new Headers())).client;

        await expect(generateScenario({ description: "x", client: failing(401, "invalid x-api-key") })).rejects.toThrow("ant auth login");
        await expect(generateScenario({ description: "x", client: failing(404, "model not found"), model: "claude-nope" })).rejects.toThrow("The model \"claude-nope\" is not available");
        await expect(generateScenario({ description: "x", client: failing(429, "slow down") })).rejects.toThrow("rate limit");
        await expect(generateScenario({ description: "x", client: failing(500, "boom") })).rejects.toThrow("answered with an error (500)");
        await expect(generateScenario({ description: "x", client: fakeClient(new Anthropic.CredentialsError("none")).client })).rejects.toThrow("ANTHROPIC_API_KEY");
    });
});
