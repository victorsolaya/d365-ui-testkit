import type * as playwright from "playwright";
import type { XrmUiTest } from "../xrm/XrmUITest";

/** Languages with sentences of their own. English and Spanish can be mixed freely, a file in another language should name it in its front matter: "language: de" */
export const STEP_LANGUAGES = ["en", "es", "de", "fr", "pt"] as const;

export type StepLanguage = typeof STEP_LANGUAGES[number];

export const isStepLanguage = (value: unknown): value is StepLanguage => (STEP_LANGUAGES as ReadonlyArray<unknown>).includes(value);

/**
 * A value which was extracted from a step, e.g. the field name or the value to set
 */
export interface StepArg {
    /** The text of the value, with quotes removed and variables replaced */
    text: string;
    /** Whether the value was written in quotes. Quoted values are always taken literally. */
    quoted: boolean;
    /** If the value consisted of several quoted parts, e.g. "A", "B", these are the parts */
    items: Array<string>;
    /** How a list was written, as only fields for choices know several values */
    source?: string;
    /** If the value is nothing but a variable, e.g. {{account}}, this is what the variable holds */
    variable?: unknown;
}

/**
 * Table which was attached to a step
 */
export interface StepTable {
    /** First row, if it was followed by a markdown separator row */
    header?: Array<string>;
    rows: Array<Array<string>>;
}

/** A record which a scenario created */
export interface SavedRecord {
    id: string;
    entityType: string;
    name?: string;
}

/** The Power Pages site which belongs to the environment */
export interface PortalOptions {
    /** Address of the site, for opening its pages by their path */
    url?: string;
    /** Gets the sign in data of a user by a name like "Customer", or of the default user */
    credentials?: (user?: string) => { userName: string; password: string } | undefined;
}

export interface StepContext {
    /** The D365 session to act on */
    xrm: XrmUiTest;
    /** Values which steps remembered, shared between the steps of a scenario */
    variables: Map<string, unknown>;
    /** Table of the current step, if any */
    table?: StepTable;
    /** How long assertions wait for the expected state before failing, in ms */
    assertTimeout: number;
    /** Folder for screenshots and other files which steps produce */
    artifactsDir?: string;
    /** Folder of the pictures which "looks like" compares with */
    baselineDir: string;
    /** Take these pictures again instead of comparing */
    updateBaselines?: boolean;
    /** Records which the scenario created through the Web API, for removing them */
    created: Array<SavedRecord>;
    /** New records which the scenario saved in a form. If it ends before it could remember them, its cleanup does not know them. */
    saved: Array<SavedRecord>;
    /**
     * The quick create form which was saved last: the id of the record behind it ("" if there was none), and its own record unless D365 did not tell it.
     * Empty as soon as another page is opened.
     */
    quickCreate: { behind?: string; record?: SavedRecord };
    /** The website (Power Pages) which the scenario has open next to D365 */
    website: {
        page?: playwright.Page;
        portal?: PortalOptions;
        /** Opens a url, or a path of the portal */
        open: (url: string) => Promise<void>;
    };
    log: (message: string) => void;
    /** Runs a check once, without waiting for it to hold */
    runCheck: (text: string) => Promise<void>;
    /** Continues as another test user. Not set if the runner knows no other users. */
    switchUser?: (name: string) => Promise<void>;
}

export type StepCategory = "navigation" | "fields" | "record" | "buttons" | "subgrids" | "checks" | "data" | "website" | "other";

/**
 * A pattern is a sentence template. It is matched ignoring case and accents.
 *
 * - `{name}` takes one word or a quoted text, `{name+}` takes as few words as possible, `{name*}` takes the rest of the sentence,
 *   `{name!}` only takes quoted text and `{name#}` takes a number
 * - `(a|b)` are alternatives, `[optional ]` is optional, a backslash takes the next character literally, `~` allows an optional article of the language (the, a, el, la, un, una, ...)
 *
 * @example "(open|go to) ~tab {tab+}"
 */
export type StepPattern = string | { pattern: string; with: Record<string, string> };

export interface StepDefinition {
    /** Unique id, e.g. "fields.set" */
    id: string;
    category: StepCategory;
    /** What the step does, in one sentence */
    description: { en: string } & Partial<Record<StepLanguage, string>>;
    /** Sentence templates per language. All languages can always be used, the one of the scenario file is tried first. */
    patterns: Partial<Record<StepLanguage, Array<StepPattern>>>;
    /** Example sentences for the documentation and for "did you mean" hints */
    examples: Partial<Record<StepLanguage, Array<string>>>;
    /** Whether the step needs a table below it */
    needsTable?: boolean;
    /** Slots which hold a name instead of a value, e.g. the name of a variable to remember. Variables are not replaced in them. */
    rawArgs?: Array<string>;
    /** Slot which holds another sentence, a check. It is passed on as it was written, for context.runCheck. */
    conditionArg?: string;
    run: (context: StepContext, args: Record<string, StepArg>) => Promise<void>;
}

/**
 * Thrown if a sentence does not match any step
 */
export class UnknownStepError extends Error {
    constructor(public readonly step: string, public readonly suggestions: Array<string>) {
        super(`I don't understand the step "${step}".${suggestions.length ? ` Did you mean:\n${suggestions.map(s => `  - ${s}`).join("\n")}` : ""}\nRun "npx d365-test steps" for all supported sentences.`);
        this.name = "UnknownStepError";
    }
}

/**
 * Thrown if a check of a scenario does not hold
 */
export class StepAssertionError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "StepAssertionError";
    }
}
