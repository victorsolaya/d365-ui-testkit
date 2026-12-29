import type { FormAttributeInfo } from "../xrm/Form";
import { foldText, isGuid, normalizeGuid, suggest } from "../utils/Text";
import type { StepArg } from "./types";

const pad = (value: number) => `${value}`.padStart(2, "0");
const toIsoDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const EMPTY_WORDS = new Set(["vacio", "vacia", "nada", "nulo", "null", "empty", "blank", "nothing", "none", "sin valor", "no value", "leer", "nichts", "kein wert", "vide", "rien", "aucune valeur", "vazio", "vazia", "sem valor"]);
const TRUE_WORDS = new Set(["si", "yes", "true", "verdadero", "cierto", "1", "on", "activado", "activo", "marcado", "checked", "enabled", "y", "ja", "wahr", "aktiviert", "oui", "vrai", "active", "sim", "verdadeiro", "ativado"]);
const FALSE_WORDS = new Set(["no", "false", "falso", "0", "off", "desactivado", "inactivo", "desmarcado", "unchecked", "disabled", "n", "nein", "falsch", "deaktiviert", "non", "faux", "desactive", "nao", "desativado"]);

/**
 * Values which are available in every scenario without having been remembered before
 */
export const builtInVariable = (name: string): unknown => {
    const key = foldText(name);
    const today = new Date();

    switch (key) {
        case "hoy": case "today": return toIsoDate(today);
        case "manana": case "tomorrow": return toIsoDate(addDays(today, 1));
        case "ayer": case "yesterday": return toIsoDate(addDays(today, -1));
        case "ahora": case "now": return today.toISOString();
        case "aleatorio": case "random": return Math.random().toString(36).slice(2, 8).toUpperCase();
        case "timestamp": return `${Date.now()}`;
        case "guid": case "uuid": return crypto.randomUUID();
    }

    if (key.startsWith("env.")) {
        // They would end up in reports and records. Signing in reads them by itself.
        const variable = name.trim().slice(4);

        if (/^(d365_ui_test_.*(password|secret)|anthropic_|azure_devops_)/i.test(variable)) {
            throw new Error(`{{env.${variable}}} can't be used in a step, as it is a secret of the testkit. Signing in uses it by itself`);
        }

        return process.env[variable];
    }

    return undefined;
};

/** A backslash in front of {{ makes it a normal text, whatever follows: \{{name}} */
export const VARIABLE = /\\\{\{|\{\{\s*([\p{L}\p{N}_.]+)\s*\}\}/gu;

export const variableName = (text: string): string | undefined => {
    const match = /^\{\{\s*([\p{L}\p{N}_.]+)\s*\}\}$/u.exec((text ?? "").trim());

    return match ? match[1] : undefined;
};

/** Built in variables which keep their value for the whole scenario, so that {{random}} can be used for setting and for checking */
const STICKY = new Set(["aleatorio", "random", "timestamp", "guid", "uuid"]);

export const BUILT_IN_VARIABLES = ["today", "tomorrow", "yesterday", "now", "random", "timestamp", "guid", "env.NAME", "hoy", "mañana", "ayer", "ahora", "aleatorio"];

/** A step uses a variable which nothing was remembered as */
export class MissingVariableError extends Error { }

export const lookupVariable = (name: string, variables: Map<string, unknown>): unknown => {
    // Both names stand for the same value, as steps use it as well
    if (!variables.has(name) && foldText(name) === "aleatorio") {
        name = "random";
    }

    if (variables.has(name)) {
        return variables.get(name);
    }

    const builtIn = builtInVariable(name);

    if (builtIn !== undefined) {
        if (STICKY.has(foldText(name))) {
            variables.set(name, builtIn);
        }

        return builtIn;
    }

    // Properties of remembered records: {{account.id}}, {{account.name}}
    const separator = name.lastIndexOf(".");

    if (separator > 0 && variables.has(name.slice(0, separator))) {
        const owner = variables.get(name.slice(0, separator));
        const record = (Array.isArray(owner) ? owner[0] : owner) as Record<string, unknown> | null | undefined;
        const property = name.slice(separator + 1);

        if (record && typeof record === "object" && property in record) {
            return record[property];
        }

        throw new Error(`The variable {{${name.slice(0, separator)}}} has no property '${property}'`);
    }

    const known = [...variables.keys()];

    throw new MissingVariableError(`The variable {{${name}}} has no value. ${known.length ? `Known variables: ${known.map(k => `{{${k}}}`).join(", ")}.` : "No variable was remembered yet."} Built in: ${BUILT_IN_VARIABLES.slice(0, 8).map(v => `{{${v}}}`).join(", ")}`);
};

export const variableToText = (value: unknown): string => {
    if (value === null || value === undefined) {
        return "";
    }

    if (value instanceof Date) {
        return value.toISOString();
    }

    if (typeof value === "object") {
        const reference = (Array.isArray(value) ? value[0] : value) as { name?: string; id?: string } | undefined;

        return `${reference?.name ?? reference?.id ?? JSON.stringify(value)}`;
    }

    return `${value as string | number | boolean}`;
};

/**
 * Replaces all {{variables}} inside a text
 */
export const interpolate = (text: string, variables: Map<string, unknown>): string => {
    return (text ?? "").replace(VARIABLE, (_, name?: string) => name === undefined ? "{{" : variableToText(lookupVariable(name, variables)));
};

/**
 * Turns a text which was not part of a sentence, e.g. the cell of a table, into a step value
 */
export const argFromText = (raw: string, variables: Map<string, unknown>): StepArg => {
    const trimmed = (raw ?? "").trim();
    const name = variableName(/^(?:"([^"]*)"|“([^”]*)”|«([^»]*)»)$/.exec(trimmed)?.slice(1).find(text => text !== undefined) ?? trimmed);

    if (name) {
        const value = lookupVariable(name, variables);
        const text = variableToText(value);

        return { text, quoted: true, items: [text], variable: value };
    }

    const quoted = /^"([^"]*)"$/.exec(trimmed) ?? /^“([^”]*)”$/.exec(trimmed) ?? /^«([^»]*)»$/.exec(trimmed);

    if (quoted) {
        const text = interpolate(quoted[1], variables);

        return { text, quoted: true, items: [text] };
    }

    const tokens = /"([^"]*)"|“([^”]*)”|«([^»]*)»/g;
    // Quotes can also be a part of the text, as in: Pipe 5" x 3"
    const isList = /^(?:and|or|y|e|o|und|oder|et|ou|[\s,;])*$/i.test(trimmed.replace(tokens, " "));
    const items = isList ? Array.from(trimmed.matchAll(tokens), m => interpolate(m[1] ?? m[2] ?? m[3], variables)) : [];
    // Only the ones around it are no part of it, as in: "Pipe 5" x 3""
    const inner = /^"(.*)"$/s.exec(trimmed) ?? /^“(.*)”$/s.exec(trimmed) ?? /^«(.*)»$/s.exec(trimmed);
    const text = interpolate(items.length > 1 ? trimmed : inner?.[1] ?? trimmed, variables);

    return items.length > 1 ? { text: items.join(", "), quoted: false, items, source: text } : { text, quoted: !!inner, items: [text] };
};

const cleanNumber = (text: string) => text.replace(/[\s€$£%]/g, "").replace(/^\+/, "");

/** Whether nobody can tell if the separator is one for thousands or for decimals, as in 1.500 */
const isAmbiguous = (text: string) => /^-?[1-9]\d{0,2}[.,]\d{3}$/.test(cleanNumber(text));

/** Says why a text is no number */
export const explainNumber = (text: string): string | undefined => {
    const [whole, decimals] = cleanNumber(text).split(/[.,]/);

    return isAmbiguous(text) ? `"${text}" can be read in two ways. Write ${whole}${decimals} or ${whole}.${decimals}0, depending on which one you mean` : undefined;
};

export const parseNumber = (text: string): number | undefined => {
    const clean = cleanNumber(text);

    if (isAmbiguous(text)) {
        return undefined;
    }

    // Several separators of the same kind are for thousands
    if (/^-?\d{1,3}(?:(?:\.\d{3}){2,}|(?:,\d{3}){2,})$/.test(clean)) {
        return Number(clean.replace(/[.,]/g, ""));
    }

    if (/^-?\d+(\.\d+)?$/.test(clean)) {
        return Number(clean);
    }

    // Decimal comma
    if (/^-?\d+,\d+$/.test(clean)) {
        return Number(clean.replace(",", "."));
    }

    if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(clean)) {
        return Number(clean.replace(/\./g, "").replace(",", "."));
    }

    if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(clean)) {
        return Number(clean.replace(/,/g, ""));
    }

    return undefined;
};

export const parseBoolean = (text: string): boolean | undefined => {
    const key = foldText(text);

    return TRUE_WORDS.has(key) ? true : FALSE_WORDS.has(key) ? false : undefined;
};

/** Nothing for dates which do not exist, as 30/02 would silently become a day in March */
const dateOf = (year: string, month: string, day: string, hours = "0", minutes = "0"): Date | undefined => {
    const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes));

    return date.getMonth() === Number(month) - 1 && date.getDate() === Number(day) && Number(hours) < 24 && Number(minutes) < 60 ? date : undefined;
};

export interface ParsedDate {
    date: Date;
    /** Whether a time of day was specified. If not, only the day is compared in checks. */
    hasTime: boolean;
}

export const parseDate = (text: string): ParsedDate | undefined => {
    const key = foldText(text);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const relative = /^(hoy|today|manana|tomorrow|ayer|yesterday|heute|morgen|gestern|aujourd'hui|demain|hier|hoje|amanha|ontem)(?:\s*([+-])\s*(\d+)\s*(?:d|dia|dias|day|days|tag|tage|tagen|jour|jours)?)?$/.exec(key);

    if (relative) {
        const base = ["manana", "tomorrow", "morgen", "demain", "amanha"].includes(relative[1]) ? 1 : ["ayer", "yesterday", "gestern", "hier", "ontem"].includes(relative[1]) ? -1 : 0;
        const offset = relative[3] ? Number(relative[3]) * (relative[2] === "-" ? -1 : 1) : 0;

        return { date: addDays(today, base + offset), hasTime: false };
    }

    if (["ahora", "now", "jetzt", "maintenant", "agora"].includes(key)) {
        return { date: now, hasTime: true };
    }

    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(key);

    if (iso) {
        const date = dateOf(iso[1], iso[2], iso[3]);

        return date && { date, hasTime: false };
    }

    // Day first, as common in Europe: 31/12/2026, 31.12.2026 or 31-12-2026, optionally followed by a time
    const dayFirst = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[\st]+(\d{1,2}):(\d{2}))?$/.exec(key);

    if (dayFirst) {
        const date = dateOf(dayFirst[3], dayFirst[2], dayFirst[1], dayFirst[4], dayFirst[5]);

        return date && { date, hasTime: dayFirst[4] !== undefined };
    }

    const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})[t\s]\d{2}:\d{2}/.exec(key) ?? [];

    if (year) {
        const date = new Date(text.trim().replace(" ", "T"));

        return Number.isNaN(date.getTime()) || !dateOf(year, month, day) ? undefined : { date, hasTime: true };
    }

    return undefined;
};

const describeOptions = (attribute: FormAttributeInfo) => (attribute.options ?? []).map(o => `"${o.text}"`).join(", ");

const resolveOption = (text: string, attribute: FormAttributeInfo): number | boolean => {
    const options = attribute.options ?? [];
    const wanted = foldText(text);
    let byText = options.filter(o => foldText(o.text) === wanted);

    if (!byText.length) {
        byText = options.filter(o => o.translations?.some(t => foldText(t) === wanted));
    }

    if (byText.length === 1) {
        return byText[0].value;
    }

    if (byText.length > 1) {
        throw new Error(`"${text}" matches ${byText.length} options of '${attribute.name}'. Use the numeric value instead: ${byText.map(o => o.value).join(", ")}`);
    }

    const numeric = parseNumber(text);
    const byValue = numeric === undefined ? undefined : options.find(o => o.value === numeric);

    if (byValue) {
        return byValue.value;
    }

    const hints = suggest(text, options.map(o => o.text));

    throw new Error(`"${text}" is not an option of '${attribute.name}'.${hints.length ? ` Did you mean: ${hints.map(h => `"${h}"`).join(", ")}?` : ""} Available options: ${describeOptions(attribute) || "none"}`);
};

const splitList = (arg: StepArg): Array<string> => {
    const items = arg.items.length > 1 ? arg.items : arg.text.split(/[,;]|\s+(?:y|e|and)\s+/);

    return items.map(i => i.trim()).filter(Boolean);
};

const resolveOptions = (arg: StepArg, attribute: FormAttributeInfo): Array<number | boolean> => {
    // A single quoted text can be the label of one option, even if it contains commas
    if (arg.items.length <= 1) {
        const wanted = foldText(arg.text);

        if ((attribute.options ?? []).some(o => [o.text, ...o.translations ?? []].some(t => foldText(t) === wanted))) {
            return [resolveOption(arg.text, attribute)];
        }
    }

    return splitList(arg).map(item => resolveOption(item, attribute));
};

export type CoercedValue = { kind: "value"; value: unknown } | { kind: "lookupByName"; name: string };

const isReference = (value: unknown): value is { id: string; entityType: string; name?: string } => {
    return !!value && typeof value === "object" && "id" in value && "entityType" in value;
};

/** A text field has one value, so quotes between several words are a part of it */
const asOneText = (arg: StepArg): string => arg.items.length > 1 ? arg.source ?? arg.text : arg.text;

/**
 * Converts what was written in a step into the value which the attribute expects, depending on the type of the attribute
 */
export const coerceValue = (arg: StepArg, attribute: FormAttributeInfo): CoercedValue => {
    const text = arg.text.trim();
    const value = (v: unknown): CoercedValue => ({ kind: "value", value: v });

    if (!arg.quoted && EMPTY_WORDS.has(foldText(text))) {
        return value(null);
    }

    if (text === "" && attribute.type !== "string" && attribute.type !== "memo") {
        return value(null);
    }

    switch (attribute.type) {
        case "integer":
        case "bigint":
        case "decimal":
        case "double":
        case "money": {
            const number = typeof arg.variable === "number" ? arg.variable : parseNumber(text);

            if (number === undefined) {
                throw new Error(explainNumber(text) ?? `"${text}" is not a number, but '${attribute.name}' is a ${attribute.type} field. Write numbers like 1500 or 1500.75`);
            }

            if (attribute.type === "integer" && !Number.isInteger(number)) {
                throw new Error(`'${attribute.name}' is a whole number field, but the value is ${number}`);
            }

            return value(number);
        }
        case "boolean": {
            const boolean = parseBoolean(text);

            return value(boolean !== undefined ? boolean : resolveOption(text, attribute));
        }
        case "optionset":
            return value(resolveOption(text, attribute));
        case "multiselectoptionset":
            return value(resolveOptions(arg, attribute));
        case "datetime": {
            const parsed = parseDate(text);

            if (!parsed) {
                throw new Error(`"${text}" is not a date I understand. Use for example 2026-12-31, 31/12/2026, 31/12/2026 14:30, today, tomorrow or today + 7 days`);
            }

            return value(parsed.date);
        }
        case "lookup": {
            if (arg.variable !== undefined) {
                const references = (Array.isArray(arg.variable) ? arg.variable : [arg.variable]).filter(isReference);

                if (references.length) {
                    return value(references.map(r => ({ id: r.id, entityType: r.entityType, name: r.name })));
                }
            }

            if (isGuid(text) && attribute.lookupTypes?.length === 1) {
                return value([{ id: normalizeGuid(text), entityType: attribute.lookupTypes[0] }]);
            }

            return { kind: "lookupByName", name: text };
        }
        default:
            return value(asOneText(arg).trim());
    }
};

export const isEmptyValue = (value: unknown): boolean => {
    return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
};

/**
 * Shows a value the way it is written in steps, for messages
 */
export const displayValue = (value: unknown, attribute: FormAttributeInfo): string => {
    if (isEmptyValue(value)) {
        return "empty";
    }

    const optionText = (v: unknown) => {
        const option = (attribute.options ?? []).find(o => o.value === v);

        return option ? `"${option.text}"` : `${v as string}`;
    };

    switch (attribute.type) {
        case "optionset":
        case "boolean":
            return optionText(value);
        case "multiselectoptionset":
            return (value as Array<unknown>).map(optionText).join(", ");
        case "lookup":
            return (value as Array<{ name?: string; id: string }>).map(v => `"${v.name ?? v.id}"`).join(", ");
        case "datetime": {
            const date = new Date(value as string);

            return Number.isNaN(date.getTime()) ? `${value as string}` : `${toIsoDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
        }
        case "string":
        case "memo":
            return `"${value as string}"`;
        default:
            return `${value as number}`;
    }
};

/**
 * Compares the value of an attribute with what a step expects
 */
/** Nothing was written, or a word like "empty" without quotes */
export const expectsEmpty = ({ text, quoted }: StepArg): boolean => text.trim() === "" || !quoted && EMPTY_WORDS.has(foldText(text));

/**
 * Compares a column of the Web API with what was written, where the type of the column is not known
 *
 * @param formatted The value as D365 shows it, e.g. the label of a choice
 */
export const apiValueMatches = (actual: unknown, formatted: string | undefined, expected: StepArg): boolean => {
    const text = expected.text.trim();

    if (isReference(expected.variable)) {
        return typeof actual === "string" && normalizeGuid(actual) === normalizeGuid(expected.variable.id);
    }

    if (expectsEmpty(expected)) {
        return isEmptyValue(actual);
    }

    if (isEmptyValue(actual)) {
        return false;
    }

    if (`${actual as string}`.trim() === text || formatted?.trim() === text) {
        return true;
    }

    if (typeof actual === "number") {
        return /^-?\d+(\.\d+)?$/.test(text) && Math.abs(actual - Number(text)) < 1e-9;
    }

    if (typeof actual !== "string") {
        return false;
    }

    if (isGuid(actual) && isGuid(text)) {
        return normalizeGuid(actual) === normalizeGuid(text);
    }

    const parsed = /^\d{4}-\d{2}-\d{2}(T|$)/.test(actual) ? parseDate(text) : undefined;

    if (!parsed) {
        return false;
    }

    // A day without a time belongs to no time zone
    if (!actual.includes("T")) {
        return actual === toIsoDate(parsed.date);
    }

    const date = new Date(actual);

    return parsed.hasTime ? Math.abs(date.getTime() - parsed.date.getTime()) < 60_000 : toIsoDate(date) === toIsoDate(parsed.date);
};

export const valueMatches = (actual: unknown, expected: StepArg, attribute: FormAttributeInfo): boolean => {
    if (!expected.quoted && EMPTY_WORDS.has(foldText(expected.text))) {
        return isEmptyValue(actual);
    }

    if (attribute.type === "lookup") {
        const references = (actual as Array<{ id: string; name?: string }> | null) ?? [];
        const text = expected.text.trim();

        if (isReference(expected.variable) || (Array.isArray(expected.variable) && expected.variable.some(isReference))) {
            const wanted = (Array.isArray(expected.variable) ? expected.variable : [expected.variable]).filter(isReference).map(r => normalizeGuid(r.id));

            return references.length === wanted.length && references.every(r => wanted.includes(normalizeGuid(r.id)));
        }

        return references.length === 1 && (isGuid(text) ? normalizeGuid(references[0].id) === normalizeGuid(text) : (references[0].name ?? "").trim() === text);
    }

    if (isEmptyValue(actual)) {
        return expected.text.trim() === "" && (attribute.type === "string" || attribute.type === "memo");
    }

    const coerced = coerceValue(expected, attribute);
    const wanted = coerced.kind === "value" ? coerced.value : undefined;

    switch (attribute.type) {
        case "integer":
        case "bigint":
        case "decimal":
        case "double":
        case "money":
            return typeof wanted === "number" && Math.abs((actual as number) - wanted) < 1e-9;
        case "multiselectoptionset": {
            const actualValues = [...(actual as Array<number>)].sort();
            const wantedValues = [...(wanted as Array<number>)].sort();

            return actualValues.length === wantedValues.length && actualValues.every((v, i) => v === wantedValues[i]);
        }
        case "datetime": {
            const actualDate = new Date(actual as string);
            const parsed = parseDate(expected.text.trim())!;

            return parsed.hasTime
                ? Math.abs(actualDate.getTime() - parsed.date.getTime()) < 60_000
                : toIsoDate(actualDate) === toIsoDate(parsed.date);
        }
        case "string":
        case "memo":
            return `${actual as string}` === asOneText(expected) || `${actual as string}`.trim() === asOneText(expected).trim();
        default:
            return actual === wanted;
    }
};
