import { describe, expect, test } from "vitest";
import { builtInSteps, defaultRegistry, parseFeature, validateFeature } from "../../src/natural";
import { de } from "../../src/natural/languages/de";
import { fr } from "../../src/natural/languages/fr";
import { pt } from "../../src/natural/languages/pt";

/** Slots which patterns fill with fixed values. They have to be the same in all languages, all others hold what was written. */
const CONSTANTS = ["state", "mode", "operator", "negate", "unit", "action", "type", "direction", "all", "level", "scope", "target"];

describe.each([["de", de], ["fr", fr], ["pt", pt]] as const)("Language %s", (language, pack) => {
    test("has all steps and no unknown ones", () => {
        expect(Object.keys(pack).sort()).toEqual(builtInSteps.map(s => s.id).sort());
    });

    test("every example is understood like the English one", () => {
        const wrong: Array<string> = [];

        for (const step of builtInSteps.filter(s => pack[s.id])) {
            const { examples, description } = pack[step.id];

            expect(description, step.id).toBeTruthy();
            expect(examples.length, `${step.id} needs one example for each English one`).toBe(step.examples.en!.length);

            examples.forEach((example, i) => {
                const found = defaultRegistry.match(example, language);
                const english = defaultRegistry.match(step.examples.en![i])!;
                const shape = (args: typeof english.args) => JSON.stringify(Object.keys(args).sort().map(k => CONSTANTS.includes(k) ? `${k}=${args[k].text}` : k));

                if (found?.step.id !== step.id) {
                    wrong.push(`"${example}" → ${found?.step.id ?? "not understood"} (expected ${step.id})`);
                }
                else if (shape(found.args) !== shape(english.args)) {
                    wrong.push(`"${example}" → ${shape(found.args)}, but "${step.examples.en![i]}" → ${shape(english.args)}`);
                }
            });
        }

        expect(wrong).toEqual([]);
    });
});

test("the language of the file wins, unknown ones are reported", () => {
    const problems = (language: string) => validateFeature(parseFeature(`---\nlanguage: ${language}\n---\n# A\n\n## B\n- Save\n`), defaultRegistry).map(p => p.message);

    expect(problems("de")).toEqual([]);
    expect(problems("xx")[0]).toContain("not supported");
});
