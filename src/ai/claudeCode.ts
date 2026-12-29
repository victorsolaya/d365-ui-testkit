import type Anthropic from "@anthropic-ai/sdk" with { "resolution-mode": "import" };
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import type { ScenarioClient } from "./generate";

const TIMEOUT = 10 * 60 * 1000;

/** Finds the command line of Claude Code, if it is installed */
export const findClaudeCode = (env: NodeJS.ProcessEnv = process.env): string | undefined => {
    const names = process.platform === "win32" ? ["claude.exe", "claude.cmd"] : ["claude"];
    const folders = Object.entries(env).find(([name]) => name.toUpperCase() === "PATH")?.[1]?.split(path.delimiter) ?? [];

    return folders.filter(Boolean).flatMap(folder => names.map(name => path.join(folder, name))).find(file => existsSync(file));
};

const textOf = (content: Anthropic.Beta.BetaMessageParam["content"]): string => typeof content === "string"
    ? content
    : (content ?? []).map(block => block.type === "text" ? block.text : "").filter(Boolean).join("\n");

const run = (command: string, args: Array<string>, input: string, cwd: string) => new Promise<string>((resolve, reject) => {
    // Node only starts .cmd files with a shell. All arguments are ours, what the user wrote goes through the standard input.
    const shell = command.toLowerCase().endsWith(".cmd");
    const quote = (text: string) => `"${text}"`;
    // A session of Claude Code which started us must not be taken for the one we start, and passwords are none of its business
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^CLAUDECODE$|^CLAUDE_CODE_(ENTRYPOINT|SSE_PORT|SESSION)|^D365_UI_TEST_|^AZURE_DEVOPS_/i.test(name)));
    const child = spawn(shell ? [command, ...args].map(quote).join(" ") : command, shell ? [] : args, { cwd, env, shell, windowsHide: true });
    const timer = setTimeout(() => {
        reject(new Error("Claude Code did not answer within 10 minutes. Describe fewer things at once."));

        // A .cmd file starts another program, which would go on
        if (process.platform === "win32" && child.pid) {
            spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" }).on("error", () => undefined);
        }
        else {
            child.kill();
        }
    }, TIMEOUT);
    let out = "";
    let err = "";

    child.stdout.setEncoding("utf8").on("data", (text: string) => { out += text; });
    child.stderr.setEncoding("utf8").on("data", (text: string) => { err += text; });
    child.stdin.on("error", () => undefined);
    child.once("error", e => {
        clearTimeout(timer);
        reject(e);
    });
    child.once("close", code => {
        clearTimeout(timer);

        if (out.trim()) {
            resolve(out);
        }
        else {
            reject(new Error(`Claude Code ended with an error (${code}): ${err.trim() || "no message"}`));
        }
    });
    child.stdin.end(input);
});

/**
 * Lets the installed Claude Code answer, with the account which is signed in there. No API key is needed.
 *
 * It only writes text: it has no tools, and the settings, hooks and plugins of the user are left out, as they would change the answer.
 */
export const claudeCodeClient = (command: string): ScenarioClient => ({
    beta: {
        messages: {
            create: (async (request: Anthropic.Beta.MessageCreateParamsNonStreaming): Promise<Partial<Anthropic.Beta.BetaMessage>> => {
                if (!/^[\w.:[\]-]*$/.test(request.model)) {
                    throw new Error(`"${request.model}" is not the name of a model`);
                }

                const folder = await mkdtemp(path.join(tmpdir(), "d365-ai-"));

                try {
                    const systemFile = path.join(folder, "system.md");
                    const { system, messages } = request;

                    await writeFile(systemFile, typeof system === "string" ? system : (system ?? []).map(block => block.text).join("\n\n"), "utf8");

                    const prompt = messages.length === 1
                        ? textOf(messages[0].content)
                        : messages.map(m => `<${m.role === "assistant" ? "your_answer" : "request"}>\n${textOf(m.content)}\n</${m.role === "assistant" ? "your_answer" : "request"}>`).join("\n\n");

                    const answer = await run(command, ["-p", "--output-format", "json", "--safe-mode", "--strict-mcp-config", "--no-session-persistence", "--tools", "", "--model", request.model, "--system-prompt-file", systemFile], prompt, folder);
                    const result = JSON.parse(answer) as { is_error?: boolean; result?: string; usage?: Anthropic.Beta.BetaUsage };

                    if (result.is_error || typeof result.result !== "string") {
                        throw new Error(`Claude Code could not answer: ${result.result ?? "no message"}. Start "claude" once and check that you are signed in.`);
                    }

                    return { model: request.model, stop_reason: "end_turn", usage: result.usage, content: [{ type: "text", text: result.result, citations: null }] };
                }
                finally {
                    await rm(folder, { recursive: true, force: true }).catch(() => undefined);
                }
            }) as unknown as ScenarioClient["beta"]["messages"]["create"]
        }
    }
});
