import { foldText, similarity } from "../utils/Text";
import { compilePattern, matchSentence, parseSentence, RawArg } from "./sentence";
import type { StepCategory, StepDefinition, StepLanguage, StepPattern } from "./types";

interface CompiledPattern {
    regex: RegExp;
    constants: Record<string, string>;
}

export interface StepMatch {
    step: StepDefinition;
    args: Record<string, RawArg>;
}

export interface StepCatalogEntry {
    id: string;
    category: StepCategory;
    description: string;
    examples: Array<string>;
    patterns: Array<string>;
    needsTable: boolean;
}

const LANGUAGES: Array<StepLanguage> = ["en", "es"];

const patternText = (pattern: StepPattern) => typeof pattern === "string" ? pattern : pattern.pattern;

/**
 * Holds all known steps and finds the one which matches a sentence.
 *
 * Steps are tried in the order in which they were registered, so more specific steps have to be registered first.
 */
export class StepRegistry {
    private readonly _steps: Array<StepDefinition> = [];
    private readonly _compiled = new Map<string, Array<CompiledPattern>>();

    constructor(steps: Array<StepDefinition> = []) {
        steps.forEach(step => this.register(step));
    }

    get steps(): ReadonlyArray<StepDefinition> {
        return this._steps;
    }

    /**
     * Adds a step
     *
     * @param step The step to add
     * @param position Custom steps are tried before the built in ones by default, so they can override them
     */
    register(step: StepDefinition, position: "first" | "last" = "last"): this {
        if (this._compiled.has(step.id)) {
            throw new Error(`A step with id '${step.id}' is already registered`);
        }

        const compiled = LANGUAGES.flatMap(language => (step.patterns[language] ?? []).map(pattern => {
            try {
                return {
                    regex: compilePattern(patternText(pattern)),
                    constants: typeof pattern === "string" ? {} : pattern.with
                };
            }
            catch (e) {
                throw new Error(`Pattern "${patternText(pattern)}" of step '${step.id}' is invalid: ${(e as Error).message}`, { cause: e });
            }
        }));

        this._compiled.set(step.id, compiled);

        if (position === "first") {
            this._steps.unshift(step);
        }
        else {
            this._steps.push(step);
        }

        return this;
    }

    /**
     * Finds the step which understands the sentence
     */
    match(text: string): StepMatch | undefined {
        const sentence = parseSentence(text);

        for (const step of this._steps) {
            for (const pattern of this._compiled.get(step.id)!) {
                const args = matchSentence(sentence, pattern.regex);

                if (args) {
                    for (const [name, value] of Object.entries(pattern.constants)) {
                        args[name] = { text: value, source: value, quoted: true, items: [value], isVariable: false };
                    }

                    return { step, args };
                }
            }
        }

        return undefined;
    }

    /**
     * Finds the check which understands the sentence, for waiting until it holds. Checks which act on the form can't be repeated, so they don't count.
     */
    matchCondition(text: string): StepMatch | undefined {
        const match = this.match(text);

        return match?.step.category === "checks" && match.step.id !== "record.saveFails" ? match : undefined;
    }

    /**
     * Finds the examples which are most similar to a sentence that was not understood
     */
    suggest(text: string, limit = 3): Array<string> {
        const wanted = foldText(text.replace(/"[^"]*"|\{\{[^}]*\}\}/g, "\"\""));

        return this._steps
            .flatMap(step => LANGUAGES.flatMap(language => step.examples[language] ?? []))
            .map(example => ({ example, score: similarity(wanted, foldText(example.replace(/"[^"]*"|\{\{[^}]*\}\}/g, "\"\""))) }))
            .filter(e => e.score >= 0.4)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit)
            .map(e => e.example);
    }

    /**
     * All steps with descriptions and examples in one language, for documentation and for AI agents
     */
    catalog(language: StepLanguage = "en"): Array<StepCatalogEntry> {
        return this._steps.map(step => ({
            id: step.id,
            category: step.category,
            description: step.description[language],
            examples: step.examples[language] ?? [],
            patterns: (step.patterns[language] ?? []).map(patternText),
            needsTable: !!step.needsTable
        }));
    }
}
