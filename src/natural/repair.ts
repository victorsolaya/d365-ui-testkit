import { readFile } from "node:fs/promises";
import * as path from "node:path";
import type { FeatureResult } from "./runner";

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
    const wanted = /["']([^"'\n]+)["'] (was not found|is not an option of)/.exec(message);
    const suggestion = wanted && /Did you mean: (?:"([^"\n]+)"|'([^'\n]+)')/.exec(message.slice(wanted.index));

    return wanted && suggestion ? { wanted: wanted[1], suggestion: suggestion[1] ?? suggestion[2], isName: wanted[2] === "was not found" } : undefined;
};

/**
 * Proposes corrections for scenarios which failed as a field, an option, a button, ... was renamed. Nothing is changed, somebody has to look at them:
 * a missing field can just as well be the bug which the scenario is there to find.
 */
export const proposeFixes = async (results: Array<FeatureResult>): Promise<Array<FixProposal>> => {
    const proposals: Array<FixProposal> = [];

    for (const { file, scenarios } of results) {
        for (const { failedStep } of scenarios) {
            const hint = hintOf(failedStep?.error?.message ?? "");

            if (!file || !failedStep?.line || !hint || proposals.some(p => p.file === file && p.wanted === hint.wanted)) {
                continue;
            }

            const name = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(hint.wanted)}(?![\\p{L}\\p{N}_])`, "giu");
            const lines = (await readFile(file, "utf8")).split("\n");
            const changed = lines.map((before, i) => ({ line: i + 1, before, after: before.replace(name, () => hint.suggestion) }))
                // Headings and notes may keep the old name. Options are only replaced where they failed, as the same word can be a value of another field.
                .filter(l => l.before !== l.after && /^\s*(?:[-*+|]|\d+[.)])/.test(l.before) && l.line >= (hint.isName ? 1 : failedStep.line!));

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
