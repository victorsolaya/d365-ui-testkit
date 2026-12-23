import { createInterface } from "node:readline";
import { writeFile } from "node:fs/promises";
import { catalogAsText } from "../natural/catalog";
import { defaultRegistry } from "../natural/defaults";
import type { NaturalRunner } from "../natural/runner";
import type { StepLanguage } from "../natural/types";
import type { XrmUiTest } from "../xrm/XrmUITest";
import { formatDescription } from "./describe";

const HELP = `Type a sentence and press Enter, it runs in the open browser. For example: Open the list of accounts
  .steps [text]     Show the sentences which are understood
  .describe         Show fields, tabs and buttons of the open form
  .save <file>      Write the sentences which worked into a scenario file
  .help  .exit`;

export interface ReplOptions {
    input: NodeJS.ReadableStream;
    write: (text: string) => void;
    language: StepLanguage;
}

/**
 * Runs sentences one after the other as they are typed
 */
export const runRepl = async (xrm: XrmUiTest, runner: NaturalRunner, { input, write, language }: ReplOptions): Promise<void> => {
    const done: Array<string> = [];
    const isTerminal = !!(input as NodeJS.ReadStream).isTTY;
    const lines = createInterface({ input, ...(isTerminal ? { output: process.stdout } : {}), prompt: "d365> " });

    // Input from a pipe may have ended already
    const prompt = () => { if (isTerminal) { lines.prompt(); } };

    write(HELP);
    prompt();

    for await (const raw of lines) {
        const line = raw.trim();
        const [command, ...rest] = line.split(/\s+/);
        const argument = rest.join(" ");

        try {
            if (command === ".exit" || command === ".quit") { break; }
            else if (command === ".help") { write(HELP); }
            else if (command === ".steps") { write(catalogAsText(defaultRegistry, language, argument || undefined)); }
            else if (command === ".describe") { write(formatDescription({ form: await xrm.Form.describe(), buttons: await xrm.Button.list() })); }
            else if (command === ".save") {
                if (!argument) { throw new Error("Name the file, e.g. .save scenarios/accounts.d365.md"); }

                // Does not replace a file which exists
                await writeFile(argument, `# Scenarios\n\n## Scenario\n${done.map(s => `- ${s}`).join("\n")}\n`, { encoding: "utf8", flag: "wx" });
                write(`✓ ${done.length} step(s) written to ${argument}`);
            }
            else if (line) {
                await runner.runStep(line);
                done.push(line);
                write("✓");
            }
        }
        catch (e) {
            write(`✗ ${(e as Error).message}`);
        }

        prompt();
    }

    lines.close();
};
