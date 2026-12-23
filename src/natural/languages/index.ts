import type { StepDefinition, StepLanguage, StepPattern } from "../types";
import { de } from "./de";
import { fr } from "./fr";
import { pt } from "./pt";

/** The sentences of a language by the id of the step. English and Spanish are part of the steps themselves. */
export type LanguagePack = Record<string, { description: string; patterns: Array<StepPattern>; examples: Array<string> }>;

const PACKS: Partial<Record<StepLanguage, LanguagePack>> = { de, fr, pt };

/** Adds the sentences of the language packs to the steps */
export const translateSteps = (steps: Array<StepDefinition>): Array<StepDefinition> => steps.map(step => {
    const packs = Object.entries(PACKS).filter(([, pack]) => pack[step.id]);
    const pick = <T>(key: "description" | "patterns" | "examples") => Object.fromEntries(packs.map(([language, pack]) => [language, pack[step.id][key]])) as Record<string, T>;

    return {
        ...step,
        description: { ...step.description, ...pick<string>("description") },
        patterns: { ...step.patterns, ...pick<Array<StepPattern>>("patterns") },
        examples: { ...step.examples, ...pick<Array<string>>("examples") }
    };
});
