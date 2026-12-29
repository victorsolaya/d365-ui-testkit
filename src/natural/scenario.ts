import { readdirSync, readFileSync, statSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import * as path from "node:path";
import { foldText } from "../utils/Text";
import type { StepRegistry } from "./registry";
import { isStepLanguage, STEP_LANGUAGES, StepTable } from "./types";
import { BUILT_IN_VARIABLES, VARIABLE } from "./values";

export interface ParsedStep {
    text: string;
    /** Line in the file, starting at 1 */
    line: number;
    table?: StepTable;
}

export interface Scenario {
    name: string;
    /** Name in the file, if there is one scenario for each row of its examples */
    outline?: string;
    tags: Array<string>;
    line: number;
    steps: Array<ParsedStep>;
    /** Steps which always run after the scenario, even if it failed */
    cleanup: Array<ParsedStep>;
    /** For scenario outlines: the row of the examples this scenario was made from, by column. Empty if there are no examples. */
    example?: Record<string, string>;
    /** Block quotes below its heading, e.g. what the AI could not express */
    notes?: Array<string>;
}

export interface Feature {
    name: string;
    file?: string;
    description: string;
    /** Settings from the front matter, e.g. app */
    meta: Record<string, string>;
    tags: Array<string>;
    /** Steps which run before each scenario */
    background: Array<ParsedStep>;
    /** Steps which run after each scenario, even if it failed */
    cleanup: Array<ParsedStep>;
    scenarios: Array<Scenario>;
}

export interface ScenarioProblem {
    file?: string;
    line: number;
    scenario?: string;
    step: string;
    message: string;
    suggestions: Array<string>;
}

/** File extension of scenario files */
export const SCENARIO_EXTENSION = ".d365.md";

const BACKGROUND_TITLES = new Set(["background", "antecedentes", "contexto", "preparacion", "setup", "set up", "before each", "before each scenario", "antes de cada escenario", "precondiciones", "preconditions", "grundlage", "hintergrund", "voraussetzungen", "vor jedem szenario", "contexte", "prerequis", "avant chaque scenario", "pre-condicoes", "antes de cada cenario"]);
const CLEANUP_TITLES = new Set(["cleanup", "clean up", "limpieza", "teardown", "tear down", "after each", "after each scenario", "despues de cada escenario", "aufraumen", "nach jedem szenario", "nettoyage", "apres chaque scenario", "limpeza", "depois de cada cenario"]);
export const EXAMPLES_TITLES = new Set(["examples", "example", "ejemplos", "ejemplo", "beispiele", "beispiel", "exemples", "exemple", "exemplos", "exemplo"]);
const OUTLINE_PREFIX = /^(?:scenario outline|scenario template|esquema del escenario|esquema de escenario|szenariogrundriss|plan du scénario|plan de scénario|esquema do cenário|esquema de cenário)\s*[:\-–—]/i;
const PLACEHOLDER = /<([\p{L}\p{N}_][\p{L}\p{N}_ .-]*)>/gu;
const SCENARIO_PREFIX = /^(?:scenario outline|scenario template|esquema del escenario|esquema de escenario|szenariogrundriss|plan du scénario|plan de scénario|esquema do cenário|esquema de cenário|scenario|escenario|szenario|scénario|cenário|test case|testfall|cas de test|caso de teste|test|caso de prueba|caso|prueba|example|ejemplo|beispiel|exemple|exemplo)\s*[:\-–—]\s*/i;
const GHERKIN_LINE = /^\s*(?:given|when|then|and|but|dado|dada|cuando|entonces|y|pero|angenommen|wenn|dann|und|aber|étant donné|quand|lorsque|alors|et|mais|quando|então|e|mas)\s+\S/i;
const LIST_ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/;
const TAG = /(^|\s)(@[\p{L}\p{N}_-]+)/gu;
const KEY_VALUE = /^("[^"]*"|“[^”]*”|[^:=|]+?)\s*[:=]\s*(.*)$/;

/** Names and values may be quoted as in sentences, the quotes are no part of them */
const unquote = (cell: string) => /^(?:"([^"]*)"|“([^”]*)”|«([^»]*)»)$/.exec(cell)?.slice(1).find(text => text !== undefined) ?? cell;

const splitTableRow = (line: string): Array<string> => {
    const cells = line.trim().replace(/^\|/, "").replace(/\|\s*$/, "").split(/(?<!\\)\|/);

    return cells.map(cell => cell.replace(/\\\|/g, "|").trim());
};

const isSeparatorRow = (cells: Array<string>) => cells.length > 0 && cells.every(cell => /^:?-+:?$/.test(cell));

const addTableRow = (step: ParsedStep, cells: Array<string>) => {
    step.table ??= { rows: [] };

    if (isSeparatorRow(cells)) {
        // Markdown tables start with a header row followed by a separator
        if (step.table.rows.length === 1 && !step.table.header) {
            step.table.header = step.table.rows.pop();
        }

        return;
    }

    // The values of steps keep their quotes, as "123" is a text and 123 a number. Whoever uses them removes the quotes.
    step.table.rows.push(cells.map((cell, i) => i && !EXAMPLES_TITLES.has(foldText(step.text).replace(/[:.]$/, "")) ? cell : unquote(cell)));
};

const extractTags = (title: string): { title: string; tags: Array<string> } => {
    const tags = Array.from(title.matchAll(TAG), match => match[2].toLowerCase());

    return { title: title.replace(TAG, "").replace(/\s+/g, " ").trim(), tags };
};

/** Puts a text in quotes which it does not contain itself */
export const quoteText = (text: string): string => {
    const [open, close] = ["\"\"", "“”", "«»"].find(([a, b]) => !text.includes(a) && !text.includes(b)) ?? "“”";

    return `${open}${text}${close}`;
};

const indentOf = (whitespace: string) => whitespace.replace(/\t/g, "    ").length;

/** Turns a scenario outline into one scenario per row of its examples */
const expandOutline = (outline: Scenario, examples: Array<ParsedStep>): Array<Scenario> => {
    const rows = examples.flatMap(({ table }) => {
        const [header, ...body] = table?.header ? [table.header, ...table.rows] : table?.rows ?? [];

        return body.map(row => Object.fromEntries((header ?? []).map((column, i) => [column, row[i] ?? ""])));
    });

    // Stays in the file as it is, so that validateFeature can tell what is missing
    if (!rows.length) {
        return [{ ...outline, example: {} }];
    }

    const names = new Set<string>();

    return rows.map(example => {
        const values = new Map(Object.entries(example).map(([column, value]) => [foldText(column), value]));
        const fill = (text: string) => text.replace(PLACEHOLDER, (placeholder, column: string) => values.get(foldText(column)) ?? placeholder);
        // Quotes in a value must not end the quotes around it
        const fillSentence = (text: string) => fill(text.replace(/"([^"]*)"/g, (quoted, inner: string) => inner.includes("<") && fill(inner).includes("\"") ? quoteText(fill(inner)) : quoted));
        // A value which has quotes of its own around it needs others outside, as the ones of a cell are no part of it
        const fillCell = (cell: string) => {
            const filled = fillSentence(cell);

            return filled !== cell && !/^["“«]/.test(cell) && unquote(filled) !== filled ? quoteText(filled) : filled;
        };
        const fillSteps = (steps: Array<ParsedStep>) => steps.map(step => ({
            ...step,
            text: fillSentence(step.text),
            ...(step.table ? { table: { ...step.table, rows: step.table.rows.map(row => row.map(fillCell)) } } : {})
        }));

        const filled = fill(outline.name);
        const base = filled === outline.name ? `${filled} (${Object.values(example).join(", ")})` : filled;
        let name = base;

        // Playwright Test and JUnit need unique names
        for (let i = 2; names.has(name); i++) {
            name = `${base} #${i}`;
        }

        names.add(name);

        return { ...outline, name, outline: outline.name, example, steps: fillSteps(outline.steps), cleanup: fillSteps(outline.cleanup) };
    });
};

/**
 * Parses plain text into steps: one step per line. Lines starting with | are the table of the step above them,
 * indented "name: value" lines below a step ending with a colon as well.
 */
export const parseSteps = (text: string | Array<string>, isTableStep?: (step: string) => boolean): Array<ParsedStep> => {
    const lines = Array.isArray(text) ? text.flatMap(t => t.split(/\r?\n/)) : text.split(/\r?\n/);
    const steps: Array<ParsedStep> = [];
    let current: (ParsedStep & { indent: number }) | undefined;

    lines.forEach((raw, index) => {
        const trimmed = raw.trim();

        if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) {
            return;
        }

        if (trimmed.startsWith("|")) {
            if (current) {
                addTableRow(current, splitTableRow(trimmed));
            }

            return;
        }

        const item = LIST_ITEM.exec(raw);
        const indent = indentOf(item ? item[1] : /^\s*/.exec(raw)![0]);
        const content = item ? item[2].trim() : trimmed;
        const pair = KEY_VALUE.exec(content);

        if (current && pair && indent > current.indent && (current.text.endsWith(":") || !!current.table || !!isTableStep?.(current.text))) {
            addTableRow(current, [pair[1].trim(), pair[2].trim()]);
            return;
        }

        current = { text: content, line: index + 1, indent };
        steps.push(current);
    });

    return steps.map(({ text, line, table }) => ({ text, line, ...(table ? { table } : {}) }));
};

/**
 * Parses a scenario file. See the tutorial "Natural language scenarios" for the format.
 *
 * @param markdown Content of the file
 * @param file Path of the file, for messages
 * @param isTableStep Tells whether a step expects a table, so nested lists below it are read as its rows
 */
export const parseFeature = (markdown: string, file?: string, isTableStep?: (step: string, language?: string) => boolean): Feature => {
    const lines = markdown.replace(/^\uFEFF/, "").split(/\r?\n/);

    const feature: Feature = {
        name: file ? path.basename(file).replace(/\.d365\.md$|\.md$/i, "") : "Scenarios",
        file,
        description: "",
        meta: {},
        tags: [],
        background: [],
        cleanup: [],
        scenarios: []
    };

    let index = 0;

    // Front matter, blank lines above it do no harm
    const start = lines.findIndex(line => line.trim());

    if (lines[start]?.trim() === "---") {
        const end = lines.findIndex((line, i) => i > start && line.trim() === "---");

        if (end > 0) {
            for (const line of lines.slice(start + 1, end)) {
                const pair = /^\s*([\p{L}\p{N}_.-]+)\s*:\s*(.*)$/u.exec(line);

                if (pair) {
                    feature.meta[pair[1].toLowerCase()] = pair[2].trim().replace(/^["'](.*)["']$/, "$1");
                }
            }

            index = end + 1;
        }
    }

    const language = feature.meta.language ?? feature.meta.idioma ?? feature.meta.sprache ?? feature.meta.langue;

    if (language) {
        feature.meta.language = language.toLowerCase().slice(0, 2);
    }

    if (feature.meta.tags) {
        feature.tags = feature.meta.tags.split(/[\s,]+/).filter(Boolean).map(tag => (tag.startsWith("@") ? tag : `@${tag}`).toLowerCase());
    }

    let target: Array<ParsedStep> | undefined;
    let scenario: Scenario | undefined;
    // Tables of examples by scenario
    const outlines = new Map<Scenario, Array<ParsedStep>>();
    let current: (ParsedStep & { indent: number }) | undefined;
    let fence: string | undefined;
    let inComment = false;
    let hasTitle = false;
    const description: Array<string> = [];
    const notes: Array<string> = [];

    for (; index < lines.length; index++) {
        const raw = lines[index];
        const trimmed = raw.trim();
        const lineNumber = index + 1;

        if (fence) {
            fence = trimmed.startsWith(fence) ? undefined : fence;
            continue;
        }

        if (inComment) {
            inComment = !trimmed.includes("-->");
            continue;
        }

        if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
            fence = trimmed.slice(0, 3);
            continue;
        }

        if (trimmed.startsWith("<!--")) {
            inComment = !trimmed.includes("-->");
            continue;
        }

        if (!trimmed || trimmed.startsWith(">")) {
            if (trimmed) {
                (scenario ? scenario.notes ??= [] : notes).push(trimmed.replace(/^>\s*/, ""));
            }

            continue;
        }

        const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(trimmed);

        if (heading) {
            const level = heading[1].length;
            const { title, tags } = extractTags(heading[2]);
            const key = foldText(title).replace(/[:.]+$/, "");

            current = undefined;

            if (level === 1) {
                if (!hasTitle) {
                    feature.name = title.replace(/^(?:feature|funcionalidad|caracteristica|característica|funktionalität|funktion|fonctionnalité|funcionalidade)\s*[:\-–—]\s*/i, "") || feature.name;
                    feature.tags.push(...tags);
                    hasTitle = true;
                }

                target = undefined;
                scenario = undefined;
            }
            else if (level === 2) {
                if (BACKGROUND_TITLES.has(key)) {
                    scenario = undefined;
                    target = feature.background;
                }
                else if (CLEANUP_TITLES.has(key)) {
                    scenario = undefined;
                    target = feature.cleanup;
                }
                else {
                    scenario = { name: title.replace(SCENARIO_PREFIX, "") || `Scenario ${feature.scenarios.length + 1}`, tags, line: lineNumber, steps: [], cleanup: [] };
                    feature.scenarios.push(scenario);
                    target = scenario.steps;

                    if (OUTLINE_PREFIX.test(title)) {
                        outlines.set(scenario, []);
                    }
                }
            }
            else if (scenario) {
                // Sub headings only group steps, except for the cleanup of a scenario
                target = CLEANUP_TITLES.has(key) ? scenario.cleanup : scenario.steps;

                if (EXAMPLES_TITLES.has(key)) {
                    current = { text: title, line: lineNumber, indent: 0 };
                    // Only the table counts, lists below the heading are read as notes
                    target = [];
                    outlines.set(scenario, [...outlines.get(scenario) ?? [], current]);
                }
            }

            continue;
        }

        if (!target) {
            if (!scenario && !LIST_ITEM.test(raw)) {
                description.push(trimmed);
            }

            continue;
        }

        if (trimmed.startsWith("|")) {
            if (current) {
                addTableRow(current, splitTableRow(trimmed));
            }

            continue;
        }

        const item = LIST_ITEM.exec(raw);

        if (item) {
            const indent = indentOf(item[1]);
            const content = item[2].trim();
            const pair = KEY_VALUE.exec(content);

            if (current && pair && indent > current.indent && (current.text.endsWith(":") || !!current.table || !!isTableStep?.(current.text, feature.meta.language))) {
                addTableRow(current, [pair[1].trim(), pair[2].trim()]);
                continue;
            }

            if (content) {
                current = { text: content, line: lineNumber, indent };
                target.push(current);
            }

            continue;
        }

        // Plain lines are notes, unless they are written like Gherkin
        if (GHERKIN_LINE.test(raw)) {
            current = { text: trimmed, line: lineNumber, indent: indentOf(/^\s*/.exec(raw)![0]) };
            target.push(current);
        }
    }

    feature.description = description.join("\n");

    const clean = (steps: Array<ParsedStep>) => steps.forEach(step => delete (step as { indent?: number }).indent);

    // What is written above the first scenario is about all of them
    if (notes.length) {
        feature.scenarios.forEach(s => { s.notes = [...notes, ...s.notes ?? []]; });
    }

    clean(feature.background);
    clean(feature.cleanup);
    feature.scenarios.forEach(s => { clean(s.steps); clean(s.cleanup); });
    feature.scenarios = feature.scenarios.flatMap(s => outlines.has(s) ? expandOutline(s, outlines.get(s)!) : [s]);

    return feature;
};

const builtIn = new Set(BUILT_IN_VARIABLES.map(v => foldText(v)));

/**
 * Checks a scenario file without running it: are all steps understood, do steps have their tables, are variables defined before they are used?
 */
export const validateFeature = (feature: Feature, registry: StepRegistry, knownVariables: Array<string> = []): Array<ScenarioProblem> => {
    const problems: Array<ScenarioProblem> = [];

    if (feature.meta.language && !isStepLanguage(feature.meta.language)) {
        problems.push({ file: feature.file, line: 1, step: "", message: `The language "${feature.meta.language}" of the front matter is not supported. Languages: ${STEP_LANGUAGES.join(", ")}`, suggestions: [] });
    }

    if (!feature.scenarios.length) {
        problems.push({ file: feature.file, line: 1, step: "", message: "The file contains no scenario. Scenarios start with a second level heading, e.g. \"## Create an account\"", suggestions: [] });
    }

    for (const scenario of feature.scenarios) {
        const defined = new Set(knownVariables);
        const steps = [...feature.background, ...scenario.steps, ...scenario.cleanup, ...feature.cleanup];

        if (!scenario.steps.length) {
            problems.push({ file: feature.file, line: scenario.line, scenario: scenario.name, step: "", message: `Scenario "${scenario.name}" has no steps. Steps are list items, e.g. "- Save"`, suggestions: [] });
        }

        if (scenario.example && !Object.keys(scenario.example).length) {
            problems.push({ file: feature.file, line: scenario.line, scenario: scenario.name, step: "", message: `Scenario outline "${scenario.name}" has no examples. Add a heading "### Examples" with a table below it: the first row names the columns, each further row is one run`, suggestions: [] });
        }

        for (const step of steps) {
            const problem = (message: string, suggestions: Array<string> = []) => problems.push({ file: feature.file, line: step.line, scenario: scenario.name, step: step.text, message, suggestions });
            const match = registry.match(step.text, feature.meta.language);

            if (!match) {
                problem("Step is not understood", registry.suggest(step.text, feature.meta.language));
                continue;
            }

            if (scenario.example) {
                for (const [placeholder] of [step.text, ...(step.table?.rows.flat() ?? [])].join("\n").matchAll(PLACEHOLDER)) {
                    problem(`${placeholder} is not a column of the examples`, Object.keys(scenario.example).map(column => `<${column}>`));
                }
            }

            if (match.step.conditionArg) {
                const condition = match.args[match.step.conditionArg].source;

                if (!registry.matchCondition(condition, feature.meta.language)) {
                    problem(`"${condition}" is not a check which can be waited for`, registry.suggest(condition, feature.meta.language));
                }
            }

            if (match.step.needsTable && !step.table?.rows.length) {
                problem("Step needs a table below it: | Field | Value |");
            }

            const rawArgs = new Set(match.step.rawArgs ?? []);
            const texts = [
                ...Object.entries(match.args).filter(([name]) => !rawArgs.has(name)).map(([, arg]) => arg.text),
                ...(step.table?.rows.flat() ?? [])
            ];

            for (const text of texts) {
                for (const [, name] of text.matchAll(VARIABLE)) {
                    // A normal text
                    if (!name) {
                        continue;
                    }

                    const root = name.split(".")[0];

                    if (!defined.has(name) && !defined.has(root) && !builtIn.has(foldText(name)) && root !== "env") {
                        problem(`Variable {{${name}}} is used before it is defined`, [...defined].map(d => `{{${d}}}`));
                    }
                }
            }

            for (const name of rawArgs) {
                const arg = match.args[name];

                if (arg) {
                    defined.add(arg.text.replace(/^\{\{\s*|\s*\}\}$/g, ""));
                }
            }
        }
    }

    // The same problem of a background step would be reported once per scenario otherwise
    const seen = new Set<string>();

    return problems.filter(p => {
        const key = `${p.line}|${p.message}`;

        return seen.has(key) ? false : !!seen.add(key);
    });
};

/**
 * Reads and parses a scenario file
 */
export const loadFeature = async (file: string, isTableStep?: (step: string, language?: string) => boolean): Promise<Feature> => {
    return parseFeature(await readFile(file, "utf8"), file, isTableStep);
};

/**
 * Finds scenario files
 *
 * @param paths Files or folders. Folders are searched recursively for *.d365.md files.
 */
export const findScenarioFiles = async (paths: Array<string>): Promise<Array<string>> => {
    const files: Array<string> = [];

    const walk = async (directory: string) => {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
            const full = path.join(directory, entry.name);

            if (entry.isDirectory()) {
                if (entry.name !== "node_modules" && !entry.name.startsWith(".")) {
                    await walk(full);
                }
            }
            else if (entry.name.toLowerCase().endsWith(SCENARIO_EXTENSION)) {
                files.push(full);
            }
        }
    };

    for (const entry of paths) {
        const info = await stat(entry).catch(() => undefined);

        if (!info) {
            throw new Error(`'${entry}' does not exist`);
        }

        if (info.isDirectory()) {
            await walk(entry);
        }
        else {
            files.push(entry);
        }
    }

    return [...new Set(files)].sort();
};

/**
 * Like findScenarioFiles, but synchronous. Test runners like Playwright Test collect their tests synchronously.
 */
export const findScenarioFilesSync = (paths: Array<string>): Array<string> => {
    const files: Array<string> = [];

    const walk = (directory: string) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const full = path.join(directory, entry.name);

            if (entry.isDirectory()) {
                if (entry.name !== "node_modules" && !entry.name.startsWith(".")) {
                    walk(full);
                }
            }
            else if (entry.name.toLowerCase().endsWith(SCENARIO_EXTENSION)) {
                files.push(full);
            }
        }
    };

    for (const entry of paths) {
        const info = statSync(entry, { throwIfNoEntry: false });

        if (!info) {
            throw new Error(`'${entry}' does not exist`);
        }

        if (info.isDirectory()) {
            walk(entry);
        }
        else {
            files.push(entry);
        }
    }

    return [...new Set(files)].sort();
};

/**
 * Like loadFeature, but synchronous
 */
export const loadFeatureSync = (file: string, isTableStep?: (step: string, language?: string) => boolean): Feature => {
    return parseFeature(readFileSync(file, "utf8"), file, isTableStep);
};
