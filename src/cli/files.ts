import { existsSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import * as path from "node:path";
import { SCENARIO_EXTENSION } from "../natural/scenario";
import { foldText } from "../utils/Text";

export const packageRoot = path.resolve(__dirname, "..", "..");

/** Turns the name of a test into a file name which does not exist yet. Undefined if nothing of the name can be used. */
export const newScenarioFile = (folder: string, name: string): string | undefined => {
    const base = foldText(name).replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60).replace(/^-+|-+$/g, "");

    if (!base) {
        return undefined;
    }

    let file = path.join(folder, `${base}${SCENARIO_EXTENSION}`);

    for (let number = 2; existsSync(file); number++) {
        file = path.join(folder, `${base}-${number}${SCENARIO_EXTENSION}`);
    }

    return file;
};

/** Changes the title of a scenario file. A comment in the front matter looks like a title, but is none. */
export const changeTitle = (content: string, change: (title: string) => string): string => {
    const start = /^\uFEFF?---[ \t]*\r?\n(?:.*\r?\n)*?---[ \t]*(?:\r?\n|$)/.exec(content)?.[0].length ?? 0;

    return content.slice(0, start) + content.slice(start).replace(/^# [^\r\n]*/m, change);
};

/** Keeps what is secret or only of use on this computer out of git. Returns what was added. */
export const completeGitignore = async (): Promise<Array<string>> => {
    const ignored = existsSync(".gitignore") ? await readFile(".gitignore", "utf8") : "";
    const lines = ignored.split(/\r?\n/).map(line => line.trim());
    const missing = [".env", ".auth/", "reports/", "use-cases/", ".deleted/"].filter(entry => !lines.includes(entry) && !lines.includes(entry.replace(/\/$/, "")));

    if (missing.length) {
        await appendFile(".gitignore", `${ignored && !ignored.endsWith("\n") ? "\n" : ""}${missing.join("\n")}\n`, "utf8");
    }

    return missing;
};

/** Folder for new scenario files */
export const scenarioFolder = (scenarios: Array<string>): string => scenarios.find(s => !s.toLowerCase().endsWith(".md")) ?? "scenarios";
