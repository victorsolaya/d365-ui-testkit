import type { StepPattern } from "./types";

// Builders for families of sentences, shared by all languages

export const withConstants = (constants: Record<string, string>, ...patterns: Array<string>): Array<StepPattern> => patterns.map(pattern => ({ pattern, with: constants }));

export interface WebWords {
    /** "on the website" and "on the custom page" */
    on: Record<"website" | "custom", string>;
    /** Everything in front of the name */
    click: string;
    /** Sentences with {field} and {value} */
    set: Array<string>;
    shown: string;
    notShown: string;
    is: string;
}

/** Sentences about websites and custom pages always say where they act, so they can't be mistaken for those about forms */
export const webSentences = ({ on, click, set, shown, notShown, is }: WebWords) => {
    const each = (...sentences: Array<string>) => (["website", "custom"] as const).flatMap(target => withConstants({ target }, ...sentences.map(s => `${on[target]}[,] ${s}`)));

    return {
        click: each(`${click}{name*}`),
        set: each(...set),
        shows: (["website", "custom"] as const).flatMap(target => [
            ...withConstants({ target, negate: "true" }, `${on[target]}[,] {text+} ${notShown}`, `${on[target]}[,] ${notShown} {text*}`),
            ...withConstants({ target, negate: "" }, `${on[target]}[,] {text+} ${shown}`, `${on[target]}[,] ${shown} {text*}`)
        ]),
        hasValue: each(`{field+} ${is} {value*}`)
    };
};

/** The condition takes as much of the sentence as it can, so longer words in front of the time have to be tried first */
export const waitPatterns = (start: string, limits: Array<string>, minutes: string, seconds: string): Array<StepPattern> => [
    ...limits.flatMap(limit => [[minutes, "min"], [seconds, "s"]].map(([words, unit]) => ({ pattern: `${start} [\\(]${limit} {amount#} ${words}[\\)]`, with: { unit } }))),
    { pattern: start, with: { unit: "" } }
];

/** "Filter the list by <column> <operator> <values>". Operators which are part of another one, like "is" of "is not", have to come after it. */
export const filterSentences = (start: string, operators: Array<[operator: string, words: string]>): Array<StepPattern> => operators.flatMap(([operator, words]) => withConstants({ operator }, `${start} ${words}`));

export interface StateWords {
    positive: string;
    negative: string;
    /** Words for the positive and for the negative state. Without the latter it can only be written with "is not". */
    words: [string, string?];
}

/**
 * Builds all sentences for "<subject> is <state>", "<subject> is not <state>" and so on
 */
export const stateSentences = ({ be, notBe }: { be: string; notBe: string }, subject: string, states: Array<StateWords>): Array<StepPattern> => states.flatMap(state => {
    const [positive, negative] = state.words;

    return [
        ...withConstants({ state: state.negative }, `${subject} ${notBe} ${positive}`),
        ...withConstants({ state: state.positive }, `${subject} ${be} ${positive}`),
        ...(negative ? [
            ...withConstants({ state: state.positive }, `${subject} ${notBe} ${negative}`),
            ...withConstants({ state: state.negative }, `${subject} ${be} ${negative}`)
        ] : [])
    ];
});

export interface CountWords {
    min: string;
    max: string;
    more: string;
    less: string;
    /** Optional word in front of the number, e.g. "[exactly ]" */
    exact: string;
    /** For example "has no records" */
    none: string;
    empty: string;
}

/**
 * Builds all sentences for "<subject> has [at least|at most|...] <n> records"
 */
export const countSentences = (words: CountWords & { be: string; have: string; records: string }, subject: string, emptySubject: string): Array<StepPattern> => [
    ...withConstants({ mode: "exact", count: "0" }, `${subject} ${words.none}`, `${emptySubject} ${words.be} ${words.empty}`),
    ...withConstants({ mode: "min" }, `${subject} ${words.have} ${words.min} {count#} ${words.records}`),
    ...withConstants({ mode: "max" }, `${subject} ${words.have} ${words.max} {count#} ${words.records}`),
    ...withConstants({ mode: "more" }, `${subject} ${words.have} ${words.more} {count#} ${words.records}`),
    ...withConstants({ mode: "less" }, `${subject} ${words.have} ${words.less} {count#} ${words.records}`),
    ...withConstants({ mode: "exact" }, `${subject} ${words.have} ${words.exact}{count#} ${words.records}`)
];
