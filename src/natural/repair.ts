import { readFile } from "node:fs/promises";
import * as path from "node:path";
import { foldText } from "../utils/Text";
import { defaultRegistry } from "./defaults";
import type { StepRegistry } from "./registry";
import type { FeatureResult } from "./runner";
import { EXAMPLES_TITLES } from "./scenario";

export interface FixProposal {
    file: string;
    /** The name which was not found, and the one it probably has now */
    wanted: string;
    suggestion: string;
    lines: Array<{ line: number; before: string; after: string }>;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Reads the hint of a message like: Field "A" was not found ... Did you mean: "B", "C"? */
const hintOf = (message: string) => {
    const wanted = /(?:([A-Za-z]+) )?["']([^"'\n]+)["'] (was not found|is not an option of)/.exec(message);
    const suggestion = wanted && /Did you mean: (?:"([^"\n]+)"|'([^'\n]+)')/.exec(message.slice(wanted.index));

    return wanted && suggestion ? { kind: (wanted[1] ?? "").toLowerCase(), wanted: wanted[2], suggestion: suggestion[1] ?? suggestion[2], isName: wanted[3] === "was not found" } : undefined;
};

/** What a sentence can name besides fields. The same word can be the name of a tab and of a field. */
const KINDS: Record<string, Array<string>> = { tab: ["tab"], section: ["section"], subgrid: ["subgrid"], button: ["button"], table: ["entity", "related"], view: ["view"], app: ["app"] };

const FIELDS = ["field", "column", "columns", "target"];

/** Changes a name in a line, but only where the line names something. The same word can be a part of the sentence or of a value. */
const rename = (line: string, { kind, wanted, suggestion, isName }: { kind: string; wanted: string; suggestion: string; isName: boolean }, registry: StepRegistry): string => {
    const isWanted = (text: string) => foldText(text.trim().replace(/^["“«](.*)["”»]$/, "$1")) === foldText(wanted);
    const own = KINDS[kind];
    const isKind = (name: string) => (own ?? FIELDS).includes(name);
    // Lists have several names, each of which is taken as a whole
    const change = (text: string) => text.replace(/"[^"]*"|“[^”]*”|«[^»]*»|[^,"“”«»]+/g, part => isWanted(part) ? part.replace(new RegExp(escapeRegex(wanted), "iu"), () => suggestion) : part);
    const item = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*?)\s*$/.exec(line);

    if (/^\s*\|/.test(line)) {
        return own ? line : line.split("|").map((cell, i) => isWanted(cell) && (i === 1) === isName ? change(cell) : cell).join("|");
    }

    if (!item) {
        return line;
    }

    const pair = /^([^:]+)(:\s*)(.*)$/.exec(item[2]);
    const start = line.indexOf(item[2]);

    // A field and its value below a step
    if (item[1] && pair && !own && isWanted(isName ? pair[1] : pair[3])) {
        return line.slice(0, start) + (isName ? change(pair[1]) + pair[2] + pair[3] : pair[1] + pair[2] + change(pair[3])) + line.slice(start + item[2].length);
    }

    let text = item[2];
    let from = 0;

    for (const [name, arg] of Object.entries(registry.match(text)?.args ?? {}).sort(([, a], [, b]) => text.indexOf(a.source) - text.indexOf(b.source))) {
        const at = text.indexOf(arg.source, from);

        // Values are what a test expects, so a name which is also one stays there
        if (at < 0 || (isName && (name === "value" || !isKind(name))) || ![arg.text, ...arg.items].some(isWanted)) {
            continue;
        }

        const write = (written: string) => text.slice(0, at) + written + text.slice(at + arg.source.length);
        const plain = change(arg.source);
        // Some names are only understood in quotes
        const isUnderstood = arg.quoted || arg.items.length > 1 || foldText(registry.match(write(plain))?.args[name]?.text ?? "") === foldText(suggestion);
        const written = isUnderstood ? plain : `"${suggestion}"`;

        text = write(written);
        from = at + written.length;
    }

    return line.slice(0, start) + text + line.slice(start + item[2].length);
};

/**
 * Proposes corrections for scenarios which failed as a field, an option, a button, ... was renamed. Nothing is changed, somebody has to look at them:
 * a missing field can just as well be the bug which the scenario is there to find.
 */
export const proposeFixes = async (results: Array<FeatureResult>, registry: StepRegistry = defaultRegistry): Promise<Array<FixProposal>> => {
    const proposals: Array<FixProposal> = [];

    for (const { file, scenarios } of results) {
        for (const { failedStep } of scenarios) {
            const hint = hintOf(failedStep?.error?.message ?? "");

            if (!file || !failedStep?.line || !hint || proposals.some(p => p.file === file && p.wanted === hint.wanted)) {
                continue;
            }

            const lines = (await readFile(file, "utf8")).split("\n");
            let heading = "";
            const changed = lines.map((before, i) => {
                heading = /^#+\s+(.*?)[\s#:.]*$/.exec(before)?.[1] ?? heading;

                // Examples are values, whatever their columns are called
                const isExample = EXAMPLES_TITLES.has(foldText(heading)) && before.trim().startsWith("|") && hint.isName;

                return { line: i + 1, before, after: isExample ? before : rename(before, hint, registry) };
            })
                // Headings and notes may keep the old name. Options are only replaced where they failed, as the same word can be a value of another field.
                .filter(l => l.before !== l.after && l.line >= (hint.isName ? 1 : failedStep.line!));

            if (changed.length) {
                proposals.push({ file, wanted: hint.wanted, suggestion: hint.suggestion, lines: hint.isName ? changed : changed.slice(0, 1) });
            }
        }
    }

    return proposals;
};

/**
 * The proposals as a patch, for "git apply --unidiff-zero"
 */
export const formatFixes = (proposals: Array<FixProposal>): string => {
    // Several names can have changed in the same line
    const files = new Map<string, Map<number, { before: string; after: string }>>();

    for (const { file, wanted, suggestion, lines } of proposals) {
        const known = files.get(file) ?? new Map<number, { before: string; after: string }>();

        for (const { line, before, after } of lines) {
            const earlier = known.get(line);

            known.set(line, { before, after: earlier ? earlier.after.replace(new RegExp(escapeRegex(wanted), "giu"), () => suggestion) : after });
        }

        files.set(file, known);
    }

    return [...files].map(([file, lines]) => {
        const name = path.relative(process.cwd(), path.resolve(file)).replace(/\\/g, "/");

        return [`--- a/${name}`, `+++ b/${name}`, ...[...lines].sort(([a], [b]) => a - b).flatMap(([line, { before, after }]) => [`@@ -${line} +${line} @@`, `-${before}`, `+${after}`])].join("\n");
    }).join("\n") + (files.size ? "\n" : "");
};
