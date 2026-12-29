import { foldKeepLength } from "../utils/Text";
import type { StepLanguage } from "./types";

const OPEN = "⟦";
const CLOSE = "⟧";
const TOKEN = `${OPEN}\\d+${CLOSE}`;

/** Several quoted values in a row: "A", "B" and "C" */
const TOKEN_LIST = `${TOKEN}(?:(?:\\s*[,;]\\s*(?:(?:and|or|y|e|o|und|oder|et|ou)\\s+)?|\\s+(?:and|or|y|e|o|und|oder|et|ou)\\s+)${TOKEN})*`;

/** Optional article in front of a word */
const BASE_ARTICLE = "(?:(?:the|an|a|this|that|my|el|la|los|las|un|una|este|esta|ese|esa|mi|dicho|dicha)\\s+)?";
const ARTICLES: Record<StepLanguage, string> = {
    en: BASE_ARTICLE,
    es: BASE_ARTICLE,
    de: "(?:(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|dieser|diese|dieses|diesen|diesem|mein|meine|meinen|meiner)\\s+)?",
    fr: "(?:(?:le|la|les|un|une|des|du|ce|cet|cette|mon|ma|mes)\\s+|l'\\s*)?",
    pt: "(?:(?:o|a|os|as|um|uma|este|esta|esse|essa|meu|minha)\\s+)?"
};

/** Words in front of a step which carry no meaning, as known from Gherkin */
const LEADING_KEYWORDS = /^(?:given that|given|when|then|and then|and|but|also|finally|after that|afterwards|next|now|dado que|dada|dado|cuando|entonces|y luego|luego|despues|a continuacion|ahora|y|pero|ademas|finalmente|por ultimo|angenommen|gegeben sei|gegeben|wenn|dann|und|aber|ausserdem|danach|anschliessend|jetzt|nun|schliesslich|zuletzt|etant donne que|etant donne|soit|quand|lorsque|alors|et|mais|puis|ensuite|enfin|maintenant|quando|entao|e|mas|depois|em seguida|agora|tambem|por fim)[\s,]+/;

/** Who acts does not matter either: "I open ...", "the user opens ...", "el usuario abre ..." */
const LEADING_SUBJECT = /^(?:i|we|the user|the tester|user|yo|el usuario|la usuaria|el tester|usuario|ich|wir|der benutzer|die benutzerin|benutzer|je|nous|l'utilisateur|l'utilisatrice|eu|nos|o usuario|a usuaria|o utilizador|a utilizadora)\b\s+|^j'/;

export interface SentenceValue {
    text: string;
    /** As it was written, including quotes */
    source: string;
    isVariable: boolean;
}

export interface Sentence {
    /** Sentence with quoted values replaced by tokens */
    tokenized: string;
    /** Same as tokenized, but lower case and without accents. Has exactly the same length. */
    folded: string;
    values: Array<SentenceValue>;
}

const QUOTED = new RegExp([
    "\"([^\"]*)\"",
    "“([^”]*)”",
    "«([^»]*)»",
    "`([^`]*)`",
    // Single quotes only count as quotes when they enclose a whole word group, so apostrophes stay intact
    "(?<=^|[\\s(=])'([^']*)'(?=$|[\\s.,;:)])",
    "(\\{\\{\\s*[\\p{L}\\p{N}_.]+\\s*\\}\\})"
].join("|"), "gu");

/**
 * Prepares a sentence for matching: quoted values and variables are replaced by tokens, everything else is normalized
 */
export const parseSentence = (raw: string): Sentence => {
    const values: Array<SentenceValue> = [];

    let text = (raw ?? "")
        // Typographic apostrophes, as in isn’t
        .replace(/[‘’]/g, "'")
        // List markers, numbering and check boxes
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
        .replace(/^\s*\[[ xX]\]\s+/, "")
        .replace(QUOTED, (...match: Array<string | undefined>) => {
            const variable = match[6];
            const quoted = match.slice(1, 6).find(m => m !== undefined);

            values.push(variable !== undefined ? { text: variable.replace(/\s+/g, ""), source: variable, isVariable: true } : { text: quoted ?? "", source: match[0]!, isVariable: false });

            return `${OPEN}${values.length - 1}${CLOSE}`;
        })
        .replace(/\s+/g, " ")
        .trim()
        // Punctuation at the end of the sentence
        .replace(/[\s.;:!]+$/, "");

    let folded = foldKeepLength(text);

    // "And" is only a filler if something follows it
    for (const filler of [LEADING_KEYWORDS, LEADING_KEYWORDS, LEADING_SUBJECT]) {
        const match = filler.exec(folded);

        if (match && match[0].length < folded.length) {
            text = text.slice(match[0].length);
            folded = folded.slice(match[0].length);
        }
    }

    return { tokenized: text, folded, values };
};

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * Compiles a sentence template into a regular expression, see StepPattern for the syntax
 */
export const compilePattern = (template: string, language: StepLanguage = "en"): RegExp => {
    let source = "";

    for (let i = 0; i < template.length; i++) {
        const char = template[i];

        if (char === "{") {
            const end = template.indexOf("}", i);
            const slot = template.slice(i + 1, end);
            const modifier = /[+*!#]$/.test(slot) ? slot.slice(-1) : "";
            const name = modifier ? slot.slice(0, -1) : slot;

            switch (modifier) {
                case "+": source += `(?<${name}>${TOKEN_LIST}|[^${OPEN}${CLOSE}]+?)`; break;
                case "*": source += `(?<${name}>.+)`; break;
                case "!": source += `(?<${name}>${TOKEN})`; break;
                case "#": source += `(?<${name}>${TOKEN}|[\\p{L}\\p{N}.,-]+)`; break;
                default: source += `(?<${name}>${TOKEN}|[^\\s${OPEN}${CLOSE}]+)`;
            }

            i = end;
        }
        else if (char === "\\") { source += escapeRegex(template[++i]); }
        else if (char === "[") { source += "(?:"; }
        else if (char === "]") { source += ")?"; }
        else if (char === "(") { source += "(?:"; }
        else if (char === ")") { source += ")"; }
        else if (char === "|") { source += "|"; }
        else if (char === "~") { source += ARTICLES[language]; }
        else if (char === " ") { source += "\\s+"; }
        // Sentences are matched without accents and in lower case, so templates may be written naturally
        else { source += escapeRegex(foldKeepLength(char)); }
    }

    return new RegExp(`^${source}$`, "du");
};

export interface RawArg {
    text: string;
    /** The text as it was written, including quotes */
    source: string;
    quoted: boolean;
    items: Array<string>;
    isVariable: boolean;
}

/**
 * Matches a sentence against a compiled pattern and returns the values of its slots
 */
export const matchSentence = (sentence: Sentence, pattern: RegExp): Record<string, RawArg> | undefined => {
    const match = pattern.exec(sentence.folded);

    if (!match) {
        return undefined;
    }

    const args: Record<string, RawArg> = {};
    const singleToken = new RegExp(`^${OPEN}(\\d+)${CLOSE}$`);
    const list = new RegExp(`^${TOKEN_LIST}$`, "i");
    const anyToken = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g");

    for (const [name, range] of Object.entries(match.indices?.groups ?? {})) {
        if (!range) {
            continue;
        }

        // Positions in the folded text are the same in the original text
        const slice = sentence.tokenized.slice(range[0], range[1]).trim();
        const single = singleToken.exec(slice);

        const source = slice.replace(anyToken, (_, index: string) => sentence.values[Number(index)].source);

        if (single) {
            const value = sentence.values[Number(single[1])];

            args[name] = { text: value.text, source, quoted: !value.isVariable, items: [value.text], isVariable: value.isVariable };
        }
        else {
            const isList = list.test(slice);
            // Quotes inside of a text are a part of it, only the ones around it are not: "Pipe "XL" red"
            const text = isList ? slice.replace(anyToken, (_, index: string) => sentence.values[Number(index)].text) : /^"(.*)"$/.exec(source)?.[1] ?? source;

            args[name] = {
                text,
                source,
                quoted: false,
                items: isList ? Array.from(slice.matchAll(anyToken), m => sentence.values[Number(m[1])].text) : [],
                isVariable: false
            };
        }
    }

    return args;
};
