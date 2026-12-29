import { mkdir } from "node:fs/promises";
import * as path from "node:path";
import { D365Selectors } from "../domain/D365Selectors";
import { sleep } from "../domain/SharedLogic";
import { foldLabel, foldText, isGuid, normalizeGuid, suggest } from "../utils/Text";
import type { EntityInfo } from "../xrm/Metadata";
import type { FormAttributeInfo, FormDescription } from "../xrm/Form";
import type { TimelineEntryType } from "../xrm/Timeline";
import { controlLocator, customControlOf } from "./controls";
import { compareWithBaseline, findAccessibilityViolations } from "./quality";
import { translateSteps } from "./languages";
import { CountWords, countSentences, filterSentences, stateSentences, StateWords, waitPatterns, webSentences, withConstants } from "./patterns";
import { FieldReference, parseCount, resolveField, resolveSection, resolveSubgrid, resolveTab } from "./resolver";
import { findParentLookup, parseRelated } from "./testData";
import { StepArg, StepAssertionError, StepContext, StepDefinition } from "./types";
import { clickOnPage, expectText, expectValue, openWebsite, setOnPage, signInToWebsite, uploadOnPage, waitForCustomPage, WebTarget } from "./webPages";
import { apiValueMatches, argFromText, coerceValue, displayValue, expectsEmpty, explainNumber, isEmptyValue, lookupVariable, parseDate, parseNumber, valueMatches, variableToText } from "./values";

// ---------------------------------------------------------------------------------------------------------------------
// Vocabulary. Longer alternatives have to come first where a shorter one is their prefix, e.g. "fill in" before "fill".
// ---------------------------------------------------------------------------------------------------------------------

const EN = {
    open: "(open|opens|go to|goes to|navigate to|navigates to)",
    check: "[(check|checks|verify|verifies|assert|asserts|ensure|ensures|expect|expects|validate|validates|confirm|confirms|make sure|see|sees)[ that] ]",
    be: "(is|are|should be|must be|has to be|will be|to be|becomes|should become)",
    notBe: "(is not|isn't|are not|aren't|should not be|shouldn't be|must not be|mustn't be|will not be|not to be|is no longer|should no longer be)",
    field: "~[field |column |attribute ]",
    valueOf: "[~value of ]",
    subgrid: "~[subgrid |sub-grid |grid ]",
    subgridWord: "~(subgrid|sub-grid|grid)",
    list: "~(list|grid|view)",
    dialog: "~(confirmation dialog|dialog|dialogue|popup|pop-up|pop up|message|alert|confirmation)",
    api: "(via|through|using|with|by) ~(web api|webapi|api)",
    records: "(record|records|row|rows|item|items)",
    have: "(has|have|contains|contain|shows|show|lists|should have|should contain|should show|must have|must contain|must show)",
    refresh: "(refresh|refreshes|reload|reloads)",
    notification: "(error notification|warning notification|notification|error message|error|warning|toast)"
};

const ES_BE = "(es|está|son|están|sea|esté|debe ser|debe estar|debería ser|debería estar|tiene que ser|tiene que estar|queda|quede|debe quedar|pasa a ser|pasa a estar)";

const ES = {
    open: "(abrir|abre|abro|abra|ir al|ir a|ve al|ve a|voy al|voy a|vaya al|vaya a|navegar al|navegar a|navega al|navega a|navego al|navego a)",
    check: "[(comprobar|comprueba|compruebo|verificar|verifica|verifico|validar|valida|valido|asegurarse de|asegurar|asegura|aseguro|confirmar|confirma|confirmo|revisar|revisa|reviso|ver|veo)[ que] ]",
    be: ES_BE,
    notBe: `(no|ya no) ${ES_BE}`,
    field: "~[campo |columna |atributo ]",
    valueOf: "[~valor (del|de) ]",
    subgrid: "~[subcuadrícula |sub-cuadrícula |subgrid |cuadrícula ]",
    subgridWord: "~(subcuadrícula|sub-cuadrícula|subgrid|cuadrícula)",
    list: "~(lista|listado|cuadrícula|vista)",
    dialog: "~(cuadro de diálogo|diálogo|mensaje|aviso|alerta|confirmación|ventana emergente|popup)",
    api: "(por|vía|mediante|usando|con) ~(web api|webapi|api)",
    records: "(registro|registros|fila|filas|elemento|elementos)",
    have: "(tiene|tienen|contiene|contienen|muestra|muestran|lista|debe tener|debe contener|debe mostrar|debería tener|debería contener|debería mostrar|tenga|contenga|muestre)",
    refresh: "(actualizar|actualiza|actualizo|refrescar|refresca|refresco|recargar|recarga|recargo)",
    notification: "(notificación de error|notificación|mensaje de error|error|advertencia)"
};

// ---------------------------------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------------------------------

type RecordReference = { id: string; entityType: string; name?: string };

const asReference = (value: unknown): RecordReference | undefined => {
    const candidate: unknown = Array.isArray(value) ? value[0] : value;

    return candidate && typeof candidate === "object" && "id" in candidate && "entityType" in candidate ? candidate as RecordReference : undefined;
};

/** Reads the rows below a step as data for the Web API */
const dataOfRows = async (context: StepContext, entityName: string): Promise<Record<string, unknown>> => {
    const data: Record<string, unknown> = {};

    for (const [column, raw] of tableRows(context, "create via API")) {
        const record = asReference(argFromText(raw, context.variables).variable);

        if (record && !column.includes("@")) {
            Object.assign(data, await context.xrm.Metadata.getLookupBinding(entityName, column, record));
        }
        else {
            const value = apiValue(raw, context.variables);

            // Digits in a text column, e.g. a phone number, have to be sent as text and keep their leading zeros
            data[column] = typeof value === "number" && await context.xrm.Metadata.isText(entityName, column) ? argFromText(raw, context.variables).text.trim() : value;
        }
    }

    return data;
};

const NO_RECORD = { id: "", entityType: "", name: undefined };

/** The remembered record which a sentence about the Web API is about */
const referenceOf = ({ text, variable }: StepArg, sentence: string): RecordReference => {
    const reference = asReference(variable);

    if (!reference) {
        throw new Error(`"${text}" is not a remembered record. Use for example "Remember the record as customer" followed by "${sentence}"`);
    }

    return reference;
};

/** Creates a record which "Delete all test data" removes again */
const createTestRecord = async (context: StepContext, { logicalName, primaryNameAttribute }: EntityInfo, data: Record<string, unknown>): Promise<RecordReference> => {
    const { id } = await context.xrm.WebApi.createRecord(logicalName, data);

    context.created.push({ id, entityType: logicalName });

    const name = data[primaryNameAttribute === "fullname" && !data.fullname ? "lastname" : primaryNameAttribute ?? ""];

    context.log(`Created ${logicalName} ${normalizeGuid(id)}`);

    return { id: normalizeGuid(id), entityType: logicalName, name: typeof name === "string" ? name : undefined };
};

/**
 * Checks wait for the expected state, as business rules, scripts and plugins need a moment until their results show up
 */
const eventually = async (context: StepContext, check: () => Promise<string | undefined>): Promise<void> => {
    let deadline: number | undefined;

    for (; ;) {
        const failure = await check();

        if (failure === undefined) {
            return;
        }

        // The first check may have to load the definitions of the table, that must not use up the time
        deadline ??= Date.now() + context.assertTimeout;

        if (Date.now() >= deadline) {
            throw new StepAssertionError(failure);
        }

        await sleep(Math.max(50, context.xrm.settings.pollInterval));
    }
};

/** The current form, with the labels of all languages of the organization */
const describeForm = async (context: StepContext): Promise<FormDescription> => context.xrm.Metadata.translateForm(await context.xrm.Form.describe());

const describeField = async (context: StepContext, name: string): Promise<FieldReference> => {
    const reference = resolveField(await describeForm(context), name);
    const get = customControlOf(reference.attribute.name)?.get;

    return get ? { ...reference, attribute: { ...reference.attribute, value: await get(controlLocator(context.xrm, reference.attribute.name), context.xrm) } } : reference;
};

const settle = (context: StepContext) => Math.min(500, context.xrm.settings.settleTime);

const setField = async (context: StepContext, fieldName: string, value: StepArg, form?: FormDescription): Promise<void> => {
    const { attribute } = resolveField(form ?? await describeForm(context), fieldName);
    const custom = customControlOf(attribute.name)?.set;

    if (custom) {
        await custom(controlLocator(context.xrm, attribute.name), value.text, context.xrm);
        await context.xrm.waitForIdleness();
        return;
    }

    const coerced = coerceValue(value, attribute);

    if (coerced.kind === "lookupByName") {
        await context.xrm.Attribute.setLookupByName(attribute.name, coerced.name, undefined, settle(context));
    }
    else {
        await context.xrm.Attribute.setValue(attribute.name, coerced.value, settle(context));
    }
};

const tableRows = (context: StepContext, stepName: string): Array<[string, string]> => {
    const rows = (context.table?.rows ?? []).filter(row => row.some(cell => cell.trim()));

    if (!rows.length) {
        throw new Error(`The step "${stepName}" needs a table below it with one row per field: | Field | Value |`);
    }

    return rows.map(row => {
        if (row.length < 2) {
            throw new Error(`Each row of the table needs two columns (field and value), but found: | ${row.join(" | ")} |`);
        }

        return [row[0].trim(), row[1]];
    });
};

/** Several texts: "A", "B" and "C", or without quotes A, B and C */
const listOf = (arg: StepArg): Array<string> => (arg.items.length > 1 ? arg.items : arg.quoted ? [arg.text] : arg.text.split(/[,;]|\s+(?:y|e|and|und|et)\s+/)).map(o => o.trim()).filter(Boolean);

/** Finds a column of the list which is open, by its label in any language or by its logical name */
const resolveColumn = async (context: StepContext, name: string): Promise<{ name: string; label: string }> => {
    const { columns } = await context.xrm.Grid.getContent();
    const wanted = foldLabel(name);
    const find = (names: Array<string>) => columns.find(c => names.includes(foldLabel(c.name)));
    let column = columns.find(c => foldLabel(c.label) === wanted) ?? find([wanted]);

    if (!column) {
        const entityName = await context.xrm.Grid.getEntityName();

        column = entityName ? find(await context.xrm.Metadata.findAttributes(entityName, name)) : undefined;
    }

    if (!column) {
        throw new Error(columns.length ? `The list has no column "${name}". Columns: ${columns.map(c => `"${c.label}" (${c.name})`).join(", ")}` : `Column "${name}" was not found, as no list is shown`);
    }

    return column;
};

const parsePosition = (arg: StepArg) => {
    const position = parseCount(arg.text);

    if (position < 1) {
        throw new Error("Counting starts at 1");
    }

    return position;
};

/** Operators of column filters. Negative ones come first, as the positive ones are part of them. */
const FILTER_OPERATORS: Array<[operator: string, en: string, es: string]> = [
    ["not-null", "[that ](with data|with a value|is not empty|has a value|not empty)", "[que ](con datos|con valor|no está vacío|no está vacía|no esté vacío|no esté vacía)"],
    ["null", "[that ](without data|without a value|is empty|has no value|empty)", "[que ](sin datos|sin valor|está vacío|está vacía|esté vacío|esté vacía)"],
    ["not-like", "[that ](not containing|does not contain|doesn't contain) {values*}", "[que ](no contiene|no contenga) {values*}"],
    ["like", "[that ](containing|contains) {values*}", "[que ](contiene|contenga|conteniendo) {values*}"],
    ["begins-with", "[that ](starting with|starts with|beginning with|begins with) {values*}", "[que ](empieza por|empiece por|empieza con|empiece con|comienza por|comience por) {values*}"],
    ["ends-with", "[that ](ending with|ends with|ending in|ends in) {values*}", "[que ](termina en|termine en|acaba en|acabe en) {values*}"],
    ["on-or-after", "(since|on or after|from) {values*}", "(desde el|desde|a partir del|a partir de) {values*}"],
    ["on-or-before", "(until|on or before) {values*}", "(hasta el|hasta) {values*}"],
    ["gt", "[that is |is ](greater than|more than|above) {values*}", "[que sea |que es |es ](mayor que|más de|superior a) {values*}"],
    ["lt", "[that is |is ](less than|below) {values*}", "[que sea |que es |es ](menor que|menos de|inferior a) {values*}"],
    ["ne", "[that ](is not|not equal to|other than|not) {values*}", "[que ](no es|no sea|distinto de|distinta de|no igual a) {values*}"],
    ["eq", "[that ](is|equal to|equals|on) {values*}", "[que ](es|sea|igual a|con valor|el) {values*}"],
    ["eq", "{values!}", "{values!}"]
];

const stripShortcut = (label: string) => foldLabel(label.replace(/\s*\([^)]*\)\s*$/, ""));

/** Standard commands. Labels of buttons only exist in the language of the user, but the command in the data-id is always the same, e.g. account|NoRelationship|Form|Mscrm.Form.account.SaveAndClose */
const COMMANDS: Record<string, Array<string>> = {
    "save": ["save"], "guardar": ["save"], "speichern": ["save"], "enregistrer": ["save"], "salvar": ["save"],
    "save & close": ["saveandclose"], "save and close": ["saveandclose"], "guardar y cerrar": ["saveandclose"], "speichern und schließen": ["saveandclose"], "speichern & schließen": ["saveandclose"],
    "enregistrer et fermer": ["saveandclose"], "enregistrer & fermer": ["saveandclose"], "guardar e fechar": ["saveandclose"], "salvar e fechar": ["saveandclose"],
    "new": ["newrecord"], "nuevo": ["newrecord"], "nueva": ["newrecord"], "neu": ["newrecord"], "nouveau": ["newrecord"], "novo": ["newrecord"], "nova": ["newrecord"],
    "delete": ["delete", "deletemenu"], "eliminar": ["delete", "deletemenu"], "loschen": ["delete", "deletemenu"], "supprimer": ["delete", "deletemenu"], "excluir": ["delete", "deletemenu"],
    "activate": ["activate"], "activar": ["activate"], "aktivieren": ["activate"], "activer": ["activate"], "ativar": ["activate"],
    "deactivate": ["deactivate"], "desactivar": ["deactivate"], "deaktivieren": ["deactivate"], "desactiver": ["deactivate"], "desativar": ["deactivate"],
    "assign": ["assign"], "asignar": ["assign"], "zuweisen": ["assign"], "attribuer": ["assign"], "affecter": ["assign"], "atribuir": ["assign"],
    "refresh": ["refresh", "refreshmodernbutton"], "actualizar": ["refresh", "refreshmodernbutton"], "aktualisieren": ["refresh", "refreshmodernbutton"], "actualiser": ["refresh", "refreshmodernbutton"], "atualizar": ["refresh", "refreshmodernbutton"]
};

interface FoundButton {
    dataId: string;
    label: string;
}

/**
 * Finds a command bar button by its label, ignoring case, accents and keyboard shortcuts like "Save (CTRL+S)", or by its command.
 * If the button is inside of the overflow menu, the menu stays open (menuOpen) so the button can be clicked.
 */
const findButton = async (context: StepContext, name: string): Promise<{ button?: FoundButton; menuOpen: boolean; available: Array<string> }> => {
    const { Button, page } = context.xrm;
    const wanted = foldLabel(name);
    const available = new Set<string>();

    // The header has a "New" button on every page, the one of the form or list comes first
    const search = async (isGlobal = false) => {
        const buttons = (await Button.list()).filter(b => b.isGlobal === isGlobal);

        buttons.forEach(b => b.label && available.add(b.label));

        return buttons.find(b => b.dataId && (b.dataId === name || foldLabel(b.label) === wanted || stripShortcut(b.label) === wanted))
            ?? buttons.find(b => b.dataId.includes("|") && (COMMANDS[wanted] ?? [wanted]).includes(b.dataId.split(".").pop()!.toLowerCase()));
    };

    let button = await search();
    let menuOpen = false;

    if (!button && await Button.expandMoreCommands()) {
        button = await search();
        menuOpen = !!button;

        if (!button) {
            await page.keyboard.press("Escape");
        }
    }

    button ??= await search(true);

    return { button, menuOpen, available: [...available] };
};

/**
 * Commands with Power Fx can need a sign in of their own. Until then, D365 may leave the whole command bar empty.
 * Never sign in here: it can send an MFA request to a person.
 */
const signInHint = async (context: StepContext): Promise<string> => {
    // Only these languages are known
    const isShown = await context.xrm.page.locator(D365Selectors.SignInBanner.button).filter({ hasText: /^\s*(sign in|iniciar sesión)\s*$/i, visible: true }).first().isVisible().catch(() => false);

    return isShown ? " Dynamics 365 shows that some components of this app require you to sign in, and may hide buttons until then. The saved session is not enough for them." : "";
};

/** D365 shows this for the whole app if the session is not enough for Power Fx. It says nothing about the form, so only checks which name it find it. */
const SIGN_IN_NOTIFICATION = /^(some components of this app require you to sign in|algunos componentes de esta aplicación requieren que inicie sesión)/i;

const clickButton = async (context: StepContext, name: string): Promise<void> => {
    const deadline = Date.now() + context.assertTimeout;

    // D365 may draw the command bar again after it said to be idle, e.g. after saving. The button is missing in the meantime.
    for (; ;) {
        const { button, available } = await findButton(context, name);

        try {
            await (button
                ? context.xrm.Button.click({ byDataId: button.dataId }, false)
                : context.xrm.Button.click(name.includes("|") ? { byDataId: name } : { byLabel: name }));
            return;
        }
        catch (e) {
            // Anything else may have happened after the click, which must not be repeated
            if (!/^Failed to find button/.test((e as Error).message)) {
                throw e;
            }
        }

        if (Date.now() < deadline) {
            await sleep(500);
            continue;
        }

        const hints = suggest(name, available);

        throw new Error(`Button "${name}" was not found.${hints.length ? ` Did you mean: ${hints.map(h => `"${h}"`).join(", ")}?` : ""} Visible buttons: ${available.map(a => `"${a}"`).join(", ") || "none"}.${await signInHint(context)}`.replace(/\.$/, ""));
    }
};

const isButtonVisible = async (context: StepContext, name: string): Promise<boolean> => {
    const { button, menuOpen } = await findButton(context, name);

    // The overflow menu would cover the form if it stayed open. Without it, Escape would close dialogs instead.
    if (menuOpen) {
        await context.xrm.page.keyboard.press("Escape").catch(() => undefined);
    }

    return !!button;
};

const plainText = (value: unknown, attribute: FormAttributeInfo): string => {
    if (isEmptyValue(value)) {
        return "";
    }

    const optionText = (v: unknown) => (attribute.options ?? []).find(o => o.value === v)?.text ?? `${v as string}`;

    switch (attribute.type) {
        case "optionset":
        case "boolean":
            return optionText(value);
        case "multiselectoptionset":
            return (value as Array<unknown>).map(optionText).join(", ");
        case "lookup":
            return (value as Array<{ name?: string; id: string }>).map(v => v.name ?? v.id).join(", ");
        default:
            return `${value as string}`;
    }
};

const quote = (arg: StepArg) => arg.text === "" ? "empty" : arg.items.length > 1 && arg.source ? arg.source : `"${arg.text}"`;

const FIELD_STATE_TEXT: Record<string, string> = {
    visible: "visible", hidden: "hidden", editable: "editable", locked: "locked", required: "required", notRequired: "not required",
    optional: "optional", notOptional: "not optional", recommended: "recommended", notRecommended: "not recommended", empty: "empty", notEmpty: "filled"
};

const fieldStateFailure = ({ attribute, controls, label }: FieldReference, state: string): string | undefined => {
    const visible = controls.filter(c => c.visible);
    const relevant = visible.length ? visible : controls;
    const fail = (actual: string) => `Expected "${label}" to be ${FIELD_STATE_TEXT[state]}, but it is ${actual}`;

    switch (state) {
        case "visible": return visible.length ? undefined : fail(controls.length ? "hidden" : "not on the form");
        case "hidden": return visible.length ? fail("visible") : undefined;
        case "editable": return visible.some(c => !c.disabled) ? undefined : fail(visible.length ? "locked" : "hidden");
        case "locked": return relevant.some(c => !c.disabled) ? fail("editable") : undefined;
        case "required": return attribute.requiredLevel === "required" ? undefined : fail(attribute.requiredLevel === "none" ? "optional" : attribute.requiredLevel);
        case "notRequired": return attribute.requiredLevel !== "required" ? undefined : fail("required");
        case "optional": return attribute.requiredLevel === "none" ? undefined : fail(attribute.requiredLevel);
        case "notOptional": return attribute.requiredLevel !== "none" ? undefined : fail("optional");
        case "recommended": return attribute.requiredLevel === "recommended" ? undefined : fail(attribute.requiredLevel === "none" ? "optional" : attribute.requiredLevel);
        case "notRecommended": return attribute.requiredLevel !== "recommended" ? undefined : fail("recommended");
        case "empty": return isEmptyValue(attribute.value) ? undefined : fail(displayValue(attribute.value, attribute));
        case "notEmpty": return isEmptyValue(attribute.value) ? fail("empty") : undefined;
        default: throw new Error(`Unknown field state '${state}'`);
    }
};

interface StatePair {
    positive: string;
    negative: string;
    en: [string, string?];
    es: [string, string?];
}

const VISIBILITY: StatePair = {
    positive: "visible", negative: "hidden",
    en: ["(visible|shown|displayed|available)", "(hidden|invisible|unavailable)"],
    es: ["(visible|visibles|disponible|mostrado|mostrada)", "(oculto|oculta|invisible|escondido|escondida)"]
};

const FIELD_STATES: Array<StatePair> = [
    VISIBILITY,
    {
        positive: "editable", negative: "locked",
        en: ["(editable|unlocked|enabled)", "(locked|read only|read-only|readonly|disabled)"],
        es: ["(editable|desbloqueado|desbloqueada|habilitado|habilitada|modificable)", "(bloqueado|bloqueada|de solo lectura|solo lectura|deshabilitado|deshabilitada|inhabilitado|inhabilitada)"]
    },
    { positive: "required", negative: "notRequired", en: ["(business required|required|mandatory)"], es: ["(obligatorio|obligatoria|requerido|requerida)"] },
    { positive: "optional", negative: "notOptional", en: ["optional"], es: ["(opcional|opcionales)"] },
    { positive: "recommended", negative: "notRecommended", en: ["(business recommended|recommended)"], es: ["(recomendado|recomendada)"] },
    {
        positive: "empty", negative: "notEmpty",
        en: ["(empty|blank)", "(filled in|filled|populated|set)"],
        es: ["(vacío|vacía|en blanco)", "(relleno|rellena|rellenado|rellenada|informado|informada)"]
    }
];

const TAB_STATES: Array<StatePair> = [
    VISIBILITY,
    {
        positive: "expanded", negative: "collapsed",
        en: ["(expanded|open|opened|active|selected)", "(collapsed|closed)"],
        es: ["(expandida|abierta|desplegada|activa|seleccionada)", "(contraída|cerrada|plegada)"]
    }
];

/** States with the words of one language */
const statesOf = (language: "en" | "es", pairs: Array<StatePair>): Array<StateWords> => pairs.map(p => ({ positive: p.positive, negative: p.negative, words: p[language] }));

const statePatterns = (language: "en" | "es", subject: string, pairs: Array<StatePair>) => stateSentences(language === "en" ? EN : ES, subject, statesOf(language, pairs));

const COUNT_MODES: Record<"en" | "es", CountWords> = {
    en: {
        min: "(at least|a minimum of|minimum|no less than|no fewer than)", max: "(at most|a maximum of|maximum|no more than|up to)", more: "more than", less: "(less than|fewer than)", exact: "[exactly ]",
        none: `(has no|have no|contains no|shows no|should have no|should contain no|should show no|must have no) ${EN.records}`, empty: "empty"
    },
    es: {
        min: "(al menos|como mínimo|mínimo|por lo menos)", max: "(como máximo|máximo|como mucho|no más de|hasta)", more: "más de", less: "menos de", exact: "[exactamente ]",
        none: `no ${ES.have} [ningún |ninguna ]${ES.records}`, empty: "(vacía|vacío)"
    }
};

const countPatterns = (language: "en" | "es", subject: string, emptySubject: string) => countSentences({ ...(language === "en" ? EN : ES), ...COUNT_MODES[language] }, subject, emptySubject);

const countFailure = (what: string, actual: number, mode: string, expected: number): string | undefined => {
    const checks: Record<string, [boolean, string]> = {
        exact: [actual === expected, `${expected}`],
        min: [actual >= expected, `at least ${expected}`],
        max: [actual <= expected, `at most ${expected}`],
        more: [actual > expected, `more than ${expected}`],
        less: [actual < expected, `less than ${expected}`]
    };

    const [ok, text] = checks[mode];

    return ok ? undefined : `Expected ${what} to have ${text} record(s), but it has ${actual}`;
};

const apiValue = (raw: string, variables: Map<string, unknown>): unknown => {
    const arg = argFromText(raw, variables);
    const reference = asReference(arg.variable);

    if (reference) {
        return reference.id;
    }

    if (arg.quoted) {
        return arg.variable !== undefined && typeof arg.variable !== "object" ? arg.variable : arg.text;
    }

    const text = arg.text.trim();

    if (text === "true" || text === "false") {
        return text === "true";
    }

    if (text === "null" || text === "") {
        return null;
    }

    return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text;
};

const sanitizeFileName = (name: string) => name.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^_+|_+$/g, "") || "screenshot";

const COMPARE_TEXT: Record<string, string> = { gt: "greater than", gte: "at least", lt: "less than", lte: "at most" };

const compareFailure = ({ attribute, label }: FieldReference, expected: StepArg, mode: string): string | undefined => {
    const actual = attribute.value;
    const message = (actualText: string) => `Expected "${label}" to be ${COMPARE_TEXT[mode]} ${expected.text}, but it is ${actualText}`;

    if (isEmptyValue(actual)) {
        return message("empty");
    }

    let left: number;
    let right: number;

    if (attribute.type === "datetime") {
        const parsed = parseDate(expected.text.trim());

        if (!parsed) {
            throw new Error(`"${expected.text}" is not a date I understand. Use for example 2026-12-31, 31/12/2026, today or today + 7 days`);
        }

        const actualDate = new Date(actual as string);

        left = parsed.hasTime ? actualDate.getTime() : new Date(actualDate.getFullYear(), actualDate.getMonth(), actualDate.getDate()).getTime();
        right = parsed.date.getTime();
    }
    else {
        const number = parseNumber(expected.text);

        if (number === undefined || typeof actual !== "number") {
            throw new Error(explainNumber(expected.text) ?? `"${label}" can't be compared with "${expected.text}", only numbers and dates can be greater or less than a value`);
        }

        left = actual;
        right = number;
    }

    const ok = mode === "gt" ? left > right : mode === "gte" ? left >= right : mode === "lt" ? left < right : left <= right;

    return ok ? undefined : message(displayValue(actual, attribute));
};

// ---------------------------------------------------------------------------------------------------------------------
// The steps. The first step which matches wins, so specific steps come before generic ones.
// ---------------------------------------------------------------------------------------------------------------------

/** Names of keys which differ from those of Playwright, in all languages and without accents */
const KEYS: Record<string, string> = {
    intro: "Enter", entrar: "Enter", eingabe: "Enter", eingabetaste: "Enter", entree: "Enter", return: "Enter", esc: "Escape", echap: "Escape", tabulador: "Tab", tabulator: "Tab",
    espacio: "Space", leertaste: "Space", espace: "Space", espaco: "Space", supr: "Delete", suprimir: "Delete", entf: "Delete", suppr: "Delete", eliminar: "Delete",
    up: "ArrowUp", "flecha arriba": "ArrowUp", arriba: "ArrowUp", down: "ArrowDown", "flecha abajo": "ArrowDown", abajo: "ArrowDown", left: "ArrowLeft", "flecha izquierda": "ArrowLeft", right: "ArrowRight", "flecha derecha": "ArrowRight",
    ctrl: "Control", strg: "Control", mayus: "Shift", umschalt: "Shift", maj: "Shift", inicio: "Home", fin: "End"
};

const toKeys = (text: string) => text.split("+").map(part => KEYS[foldText(part)] ?? (part.trim().length > 1 ? part.trim()[0].toUpperCase() + part.trim().slice(1) : part.trim().toLowerCase())).join("+");

const EN_WEB = webSentences({
    on: { website: "(on|in) ~(website|web site|portal)", custom: "(on|in) ~(custom page|canvas app|canvas page)", dialog: `(on|in) ${EN.dialog}`, screen: "on ~screen" },
    upload: "(upload|uploads|attach|attaches) {file!} (with|to|in|into|using) ~[button |field ]{name*}",
    click: "(click|clicks|press|presses|choose|chooses|open|opens)[ on] ~[button |link |tab ]",
    set: ["(set|sets|fill in|fill|fills) ~[field ]{field+} (to|with|as) {value*}", "(enter|enters|type|types|select|selects) {value+} (in|into|for|as) ~[field ]{field*}"],
    shown: "(is shown|is visible|is displayed|appears|see|sees|shows)",
    notShown: "(is not shown|isn't shown|is not visible|is not displayed|don't see|do not see)",
    is: "(is|should be|must be|has the value)",
    page: { contains: `${EN.check}the (page|screen) (contains|shows|should contain|should show)`, containsNot: `${EN.check}the (page|screen) (does not contain|doesn't contain|does not show|doesn't show|should not contain|should not show)` }
});

const ES_WEB = webSentences({
    on: { website: "en ~(sitio web|página web|web|portal)", custom: "en ~(página personalizada|aplicación de lienzo|app de lienzo|aplicación canvas|app canvas)", dialog: `en ${ES.dialog}`, screen: "en ~pantalla" },
    upload: "(subir|sube|subo|adjuntar|adjunta|adjunto) {file!} (con|en|a) ~[botón |campo ]{name*}",
    click: "(hacer clic en|hace clic en|hago clic en|haz clic en|pulsar en|pulsar|pulsa|pulso|abrir|abre|abro|elegir|elige|elijo) ~[botón |enlace |pestaña ]",
    set: ["(establecer|establece|establezco|poner|pone|pongo|rellenar|rellena|relleno) ~[campo ]{field+} (en|a|con|como) {value*}", "(escribir|escribe|escribo|introducir|introduce|introduzco|seleccionar|selecciona|selecciono) {value+} (en|como) ~[campo ]{field*}"],
    shown: "(se muestra|se ve|es visible|está visible|aparece|veo|ver)",
    notShown: "(no se muestra|no se ve|no es visible|no está visible|no aparece|no veo)",
    is: "(es|está en|debe ser|tiene el valor)",
    page: { contains: `${ES.check}la (página|pantalla) (contiene|muestra|debe contener|debe mostrar)`, containsNot: `${ES.check}la (página|pantalla) no (contiene|muestra|debe contener|debe mostrar)` }
});

export const builtInSteps: Array<StepDefinition> = translateSteps([
    // ------------------------------------------------------------------------------------------ websites and custom pages
    {
        id: "website.openPage",
        category: "website",
        description: { en: "Opens a custom page of the current app, by its name. Sentences starting with \"On the custom page\" act on it.", es: "Abre una página personalizada de la aplicación actual por su nombre. Las frases que empiezan por \"En la página personalizada\" actúan sobre ella." },
        patterns: { en: withConstants({ target: "custom" }, `${EN.open} ~custom page {name*}`), es: withConstants({ target: "custom" }, `${ES.open} ~página personalizada {name*}`) },
        examples: { en: ["Open the custom page \"Overview\""], es: ["Abrir la página personalizada \"Resumen\""] },
        run: async (context, { name }) => {
            await context.xrm.Navigation.openCustomPage(name.text);
            await waitForCustomPage(context);
        }
    },
    {
        id: "website.signIn",
        category: "website",
        description: {
            en: "Signs in to the Power Pages site with a local account. User and password come from D365_UI_TEST_PORTAL_USERNAME and D365_UI_TEST_PORTAL_PASSWORD, for \"as Partner\" with _PARTNER at the end. Use one user per web role.",
            es: "Inicia sesión en el sitio de Power Pages con una cuenta local. Usuario y contraseña vienen de D365_UI_TEST_PORTAL_USERNAME y D365_UI_TEST_PORTAL_PASSWORD, para \"como Socio\" con _SOCIO al final. Usa un usuario por rol web."
        },
        patterns: {
            en: ["(sign in|signs in|log in|logs in) (to|on) ~(website|web site|portal) as {user*}", "(sign in|signs in|log in|logs in) (to|on) ~(website|web site|portal)"],
            es: ["(iniciar sesión|inicia sesión|inicio sesión|entrar|entra|entro) en ~(sitio web|web|portal) como {user*}", "(iniciar sesión|inicia sesión|inicio sesión|entrar|entra|entro) en ~(sitio web|web|portal)"]
        },
        examples: { en: ["Sign in to the website", "Sign in to the website as Partner"], es: ["Iniciar sesión en el sitio web", "Iniciar sesión en el sitio web como Socio"] },
        run: async (context, { user }) => {
            await signInToWebsite(context, user?.text);
        }
    },
    {
        id: "website.open",
        category: "website",
        description: { en: "Opens the Power Pages site of the configuration, one of its pages by path, or any address. It stays open next to D365 until the scenario ends.", es: "Abre el sitio de Power Pages de la configuración, una de sus páginas por su ruta o cualquier dirección. Queda abierto junto a D365 hasta que termina el escenario." },
        patterns: { en: [`${EN.open} ~(website|web site|portal) {url!}`, `${EN.open} ~(website|web site|portal)`], es: [`${ES.open} ~(sitio web|página web|portal) {url!}`, `${ES.open} ~(sitio web|página web|portal)`] },
        examples: { en: ["Open the website", "Open the website \"/support\""], es: ["Abrir el sitio web", "Abrir el sitio web \"/soporte\""] },
        run: async (context, { url }) => {
            await openWebsite(context, url?.text ?? "");
        }
    },
    {
        id: "website.shows",
        category: "website",
        description: { en: "Checks whether the website, custom page, dialog or anything else on the screen shows a text.", es: "Comprueba si el sitio web, la página personalizada, el diálogo o cualquier parte de la pantalla muestra un texto." },
        patterns: { en: EN_WEB.shows, es: ES_WEB.shows },
        examples: { en: ["On the website, \"Thank you\" is shown", "On the custom page, \"Error\" is not shown", "\"Send\" is shown in the dialog", "The page contains \"Approved\""], es: ["En el sitio web, \"Gracias\" se muestra", "En la página personalizada, \"Error\" no se muestra", "\"Enviar\" se muestra en el diálogo", "La página contiene \"Aprobado\""] },
        run: async (context, { target, text, negate }) => {
            await expectText(context, target.text as WebTarget, text.text, !negate.text);
        }
    },
    {
        id: "website.upload",
        category: "website",
        description: { en: "Uploads a file with a button or field of the website, custom page, dialog or screen. The path of the file starts at the folder of the tests.", es: "Sube un archivo con un botón o campo del sitio web, de la página personalizada, del diálogo o de la pantalla. La ruta del archivo empieza en la carpeta de las pruebas." },
        patterns: { en: EN_WEB.upload, es: ES_WEB.upload },
        examples: { en: ["In the dialog, upload \"files/offer.pdf\" with \"Choose file\""], es: ["En el diálogo, subir \"archivos/oferta.pdf\" con \"Elegir archivo\""] },
        run: async (context, { target, file, name }) => {
            await uploadOnPage(context, target.text as WebTarget, name.text, file.text);
        }
    },
    {
        id: "website.click",
        category: "website",
        description: { en: "Clicks a button, link or text on the website or custom page, in the dialog or anywhere on the screen, also inside of web resources. Controls of custom pages are also found by their name in Power Apps Studio.", es: "Hace clic en un botón, enlace o texto del sitio web o de la página personalizada, del diálogo o de cualquier parte de la pantalla, también dentro de recursos web. Los controles de páginas personalizadas también se encuentran por su nombre en Power Apps Studio." },
        patterns: { en: EN_WEB.click, es: ES_WEB.click },
        examples: { en: ["On the website, click \"Submit\"", "On the custom page, click \"IconButton_Accept1\"", "Click \"Send\" in the dialog", "On the screen, click \"Calculate\""], es: ["En el sitio web, hacer clic en \"Enviar\"", "En la página personalizada, hacer clic en \"IconButton_Accept1\"", "Pulsar \"Enviar\" en el diálogo", "En la pantalla, pulsar \"Calcular\""] },
        run: async (context, { target, name }) => {
            await clickOnPage(context, target.text as WebTarget, name.text);
        }
    },
    {
        id: "website.set",
        category: "website",
        description: { en: "Fills in a field of the website, custom page, dialog or screen: text, list or check box.", es: "Rellena un campo del sitio web, de la página personalizada, del diálogo o de la pantalla: texto, lista o casilla." },
        patterns: { en: EN_WEB.set, es: ES_WEB.set },
        examples: { en: ["On the website, set \"Email\" to \"jane@example.com\"", "On the custom page, enter \"Contoso\" in \"Account Name\"", "In the dialog, set \"Reason\" to \"Too expensive\""], es: ["En el sitio web, establecer \"Correo\" en \"ana@example.com\"", "En la página personalizada, escribir \"Contoso\" en \"Nombre\"", "En el diálogo, establecer \"Motivo\" en \"Demasiado caro\""] },
        run: async (context, { target, field, value }) => {
            await setOnPage(context, target.text as WebTarget, field.text, value.text);
        }
    },
    {
        id: "website.hasValue",
        category: "website",
        description: { en: "Checks the value of a field of the website, custom page, dialog or screen.", es: "Comprueba el valor de un campo del sitio web, de la página personalizada, del diálogo o de la pantalla." },
        patterns: { en: EN_WEB.hasValue, es: ES_WEB.hasValue },
        examples: { en: ["On the website, \"Country\" is \"Spain\""], es: ["En el sitio web, \"País\" es \"España\""] },
        run: async (context, { target, field, value }) => {
            await expectValue(context, target.text as WebTarget, field.text, value.text);
        }
    },

    // ------------------------------------------------------------------------------------------------------- test data
    {
        id: "data.create",
        category: "data",
        description: {
            en: "Creates a record directly via Web API, which is much faster than the UI. Ideal for preparing test data. Columns are logical names. Add \"as <name>\" to use the record later as {{name}}.",
            es: "Crea un registro directamente por Web API, mucho más rápido que por la interfaz. Ideal para preparar datos de prueba. Las columnas son nombres lógicos. Añade \"como <nombre>\" para usar el registro después como {{nombre}}."
        },
        patterns: {
            en: [
                `(create|creates|insert|inserts) ~{entity+} ${EN.api}[ with ~following (values|data)] as {name}`,
                `(create|creates|insert|inserts) ~{entity+} ${EN.api}[ with ~following (values|data)]`
            ],
            es: [
                `(crear|crea|creo|insertar|inserta|inserto) ~{entity+} ${ES.api}[ con ~siguientes (valores|datos)] como {name}`,
                `(crear|crea|creo|insertar|inserta|inserto) ~{entity+} ${ES.api}[ con ~siguientes (valores|datos)]`
            ]
        },
        examples: { en: ["Create an account via API as customer"], es: ["Crear una cuenta por API como cliente"] },
        needsTable: true,
        rawArgs: ["name"],
        run: async (context, { entity, name }) => {
            const info = await context.xrm.Metadata.resolveEntity(entity.text);
            const reference = await createTestRecord(context, info, await dataOfRows(context, info.logicalName));

            if (name) {
                context.variables.set(name.text, reference);
            }
        }
    },
    {
        id: "data.prepare",
        category: "data",
        description: {
            en: "Creates a record with related records via Web API. They are named after {{random}}, their table and a number: \"{{random}} account\", \"{{random}} contact 1\". Columns of the first record can be given below the step.",
            es: "Crea por Web API un registro con registros relacionados. Se llaman como {{aleatorio}}, su tabla y un número: \"{{aleatorio}} account\", \"{{aleatorio}} contact 1\". Debajo del paso se pueden indicar columnas del primer registro."
        },
        patterns: {
            en: ["(prepare|prepares|set up|sets up) ~{entity+} with {related+} as {name}", "(prepare|prepares|set up|sets up) ~{entity+} with {related+}"],
            es: ["(preparar|prepara|preparo) ~{entity+} con {related+} como {name}", "(preparar|prepara|preparo) ~{entity+} con {related+}"]
        },
        examples: { en: ["Prepare an account with 3 contacts and an opportunity as customer"], es: ["Preparar una cuenta con 3 contactos y una oportunidad como cliente"] },
        rawArgs: ["name"],
        run: async (context, { entity, related, name }) => {
            const { Metadata: metadata } = context.xrm;
            const info = await metadata.resolveEntity(entity.text);
            // Everything is looked up first, so that a typo leaves no records behind
            const children = await Promise.all(parseRelated(related.text).map(async ({ table, count }) => {
                const child = await metadata.resolveEntity(table);

                return { child, count, lookup: await findParentLookup(metadata, child.logicalName, info.logicalName) };
            }));
            const prefix = variableToText(lookupVariable("random", context.variables));
            const named = ({ logicalName, primaryNameAttribute }: EntityInfo, suffix = "") => primaryNameAttribute
                // The full name of persons is calculated
                ? { [primaryNameAttribute === "fullname" ? "lastname" : primaryNameAttribute]: `${prefix} ${logicalName}${suffix}` }
                : {};

            const parent = await createTestRecord(context, info, { ...named(info), ...(context.table?.rows.length ? await dataOfRows(context, info.logicalName) : {}) });

            if (name) {
                context.variables.set(name.text, parent);
            }

            for (const { child, count, lookup } of children) {
                const binding = await metadata.getLookupBinding(child.logicalName, lookup, parent);

                for (let i = 1; i <= count; i++) {
                    await createTestRecord(context, child, { ...named(child, ` ${i}`), ...binding });
                }
            }
        }
    },
    {
        id: "data.update",
        category: "data",
        description: {
            en: "Changes columns of a remembered record via Web API, e.g. to do what another system or user would do. Columns are logical names. A form which is open does not show the change before it is refreshed.",
            es: "Cambia por Web API columnas de un registro recordado, p. ej. para hacer lo que haría otro sistema u otro usuario. Las columnas son nombres lógicos. Un formulario abierto no muestra el cambio hasta que se actualiza."
        },
        patterns: {
            en: [`(update|updates|change|changes|modify|modifies) ~[record ]{record!} ${EN.api}[ with ~following (values|data)]`],
            es: [`(actualizar|actualiza|actualizo|cambiar|cambia|cambio|modificar|modifica|modifico) ~[registro ]{record!} ${ES.api}[ con ~siguientes (valores|datos)]`]
        },
        examples: { en: ["Update {{customer}} via API"], es: ["Actualizar {{cliente}} por API"] },
        needsTable: true,
        run: async (context, { record }) => {
            const { entityType, id } = referenceOf(record, "Update {{customer}} via API");

            await context.xrm.WebApi.updateRecord(entityType, id, await dataOfRows(context, entityType));
        }
    },
    {
        id: "data.check",
        category: "data",
        description: {
            en: "Checks columns of a remembered record via Web API, also those which are not on a form. Columns are logical names. Nothing or \"empty\" as value means that the column has none. Choices can be given by label or number.",
            es: "Comprueba por Web API columnas de un registro recordado, también las que no están en un formulario. Las columnas son nombres lógicos. Nada o \"vacío\" como valor significa que la columna no tiene ninguno. Las opciones se pueden indicar por etiqueta o número."
        },
        patterns: {
            en: [`(check|checks|verify|verifies|validate|validates) ~[record ]{record!} ${EN.api}[ with ~following (values|data)]`],
            es: [`(comprobar|comprueba|compruebo|verificar|verifica|verifico|validar|valida|valido) ~[registro ]{record!} ${ES.api}[ con ~siguientes (valores|datos)]`]
        },
        examples: { en: ["Check {{customer}} via API"], es: ["Comprobar {{cliente}} por API"] },
        needsTable: true,
        run: async (context, { record }) => {
            const { entityType, id } = referenceOf(record, "Check {{customer}} via API");
            const rows = tableRows(context, "check via API");

            await eventually(context, async () => {
                const data = await context.xrm.WebApi.retrieveRecord(entityType, id) as Record<string, unknown>;
                const wrong: Array<string> = [];

                for (const [column, raw] of rows) {
                    // Lookups are only returned as id
                    const key = [`_${column}_value`, column].find(k => k in data);

                    if (!key) {
                        const hints = suggest(column, Object.keys(data).filter(k => !k.includes("@")).map(k => /^_(.+)_value$/.exec(k)?.[1] ?? k));

                        throw new Error(`${entityType} has no column "${column}". Use logical names.${hints.length ? ` Did you mean: ${hints.map(h => `"${h}"`).join(", ")}?` : ""}`);
                    }

                    const expected = argFromText(raw, context.variables);
                    const formatted = data[`${key}@OData.Community.Display.V1.FormattedValue`] as string | undefined;

                    if (!apiValueMatches(data[key], formatted, expected)) {
                        const actual = isEmptyValue(data[key]) ? "empty" : `"${data[key] as string}"${formatted && formatted !== `${data[key] as string}` ? ` (${formatted})` : ""}`;

                        wrong.push(`Expected column "${column}" to be ${expectsEmpty(expected) ? "empty" : `"${expected.text.trim()}"`}, but it is ${actual}`);
                    }
                }

                return wrong.length ? wrong.join("\n") : undefined;
            });
        }
    },
    {
        id: "data.count",
        // As a check, it can be waited for
        category: "checks",
        description: {
            en: "Checks via Web API how many records of a table belong to a remembered record, also if no subgrid shows them. They are found through the usual lookup, such as the customer.",
            es: "Comprueba por Web API cuántos registros de una tabla pertenecen a un registro recordado, aunque no los muestre ninguna subcuadrícula. Se encuentran por la búsqueda habitual, como el cliente."
        },
        patterns: {
            en: countSentences({ ...EN, ...COUNT_MODES.en, none: `(has no|have no|should have no|must have no) {entity+} ${EN.api}`, records: `{entity+} ${EN.api}` }, `${EN.check}{record!}`),
            es: countSentences({ ...ES, ...COUNT_MODES.es, none: `no ${ES.have} [ningún |ninguna ]{entity+} ${ES.api}`, records: `{entity+} ${ES.api}` }, `${ES.check}{record!}`)
        },
        examples: { en: ["{{customer}} has 2 contacts via API", "{{customer}} has no opportunities via API"], es: ["{{cliente}} tiene 2 contactos por API", "{{cliente}} no tiene oportunidades por API"] },
        run: async (context, { record, entity, mode, count }) => {
            const { entityType, id, name } = referenceOf(record, "{{customer}} has 2 contacts via API");
            const { Metadata: metadata, WebApi } = context.xrm;
            const child = await metadata.resolveEntity(entity.text);
            const lookup = await findParentLookup(metadata, child.logicalName, entityType, "Count them in a list or a subgrid instead.");
            const expected = parseCount(count.text);

            await eventually(context, async () => {
                const { entities } = await WebApi.retrieveMultipleRecords(child.logicalName, `?$select=${child.primaryIdAttribute ?? `${child.logicalName}id`}&$filter=_${lookup}_value eq ${normalizeGuid(id)}`);

                return countFailure(`"${name ?? id}" (${child.logicalName})`, entities.length, mode.text, expected);
            });
        }
    },
    {
        id: "data.link",
        category: "data",
        description: { en: "Links two remembered records of a many-to-many relationship via Web API, by the name of the relationship.", es: "Vincula por Web API dos registros recordados de una relación de varios a varios, con el nombre de la relación." },
        patterns: {
            en: ["(link|links|associate|associates|relate|relates) {record!} (with|and|to) {related!} (through|via|by|with)[ ~relationship] {relationship}"],
            es: ["(vincular|vincula|vinculo|asociar|asocia|asocio|relacionar|relaciona|relaciono) {record!} (con|y|a) {related!} (mediante|por|vía|con)[ ~relación] {relationship}"]
        },
        examples: { en: ["Link {{account}} with {{lead}} through accountleads_association"], es: ["Vincular {{cuenta}} con {{lead}} mediante accountleads_association"] },
        run: async (context, { record, related, relationship }) => {
            const [from, to] = [asReference(record.variable), asReference(related.variable)];

            if (!from || !to) {
                throw new Error("Linking needs two remembered records, e.g. Create an account via API as account");
            }

            await context.xrm.WebApi.associate(from, to, relationship.text);
        }
    },
    {
        id: "data.cleanup",
        category: "data",
        description: { en: "Deletes all records which the scenario created, via API or by saving a form, the last one first. Ideal as cleanup.", es: "Elimina todos los registros que el escenario creó, por API o al guardar un formulario, empezando por el último. Ideal para la limpieza." },
        patterns: {
            en: ["(delete|deletes|remove|removes) all ~(test data|created records|records created via api)"],
            es: ["(eliminar|elimina|elimino|borrar|borra|borro) todos ~(datos de prueba|registros creados|registros creados por api)"]
        },
        examples: { en: ["Delete all test data"], es: ["Borrar todos los datos de prueba"] },
        run: async context => {
            const errors: Array<string> = [];

            // One record which can't be deleted must not keep the others from being removed
            for (const { entityType, id } of [...context.created, ...context.saved].reverse()) {
                await context.xrm.WebApi.deleteRecord(entityType, id).catch((e: Error) => {
                    if (!/does not exist|not found|0x80040217/i.test(e.message)) {
                        errors.push(e.message);
                    }
                });
            }

            if (errors.length) {
                throw new Error(errors.join("\n"));
            }
        }
    },
    {
        id: "data.delete",
        category: "data",
        description: {
            en: "Deletes a remembered record via Web API. Ideal for cleaning up. Does not fail if the record is already gone.",
            es: "Elimina por Web API un registro recordado. Ideal para la limpieza. No falla si el registro ya no existe."
        },
        patterns: {
            en: [`(delete|deletes|remove|removes) ~[record ]{record!} ${EN.api}`],
            es: [`(eliminar|elimina|elimino|borrar|borra|borro) ~[registro ]{record!} ${ES.api}`]
        },
        examples: { en: ["Delete {{customer}} via API"], es: ["Eliminar {{cliente}} por API"] },
        run: async (context, { record }) => {
            const reference = asReference(record.variable);

            if (!reference) {
                throw new Error("Deleting via API needs a remembered record, e.g. \"Remember the record as customer\" followed by \"Delete {{customer}} via API\"");
            }

            try {
                await context.xrm.WebApi.deleteRecord(reference.entityType, reference.id);
            }
            catch (e) {
                if (!/does not exist|not found|0x80040217/i.test((e as Error).message)) {
                    throw e;
                }

                context.log(`${reference.entityType} ${reference.id} was already deleted`);
            }
        }
    },

    // ------------------------------------------------------------------------------------------------------- variables
    {
        id: "variables.define",
        category: "other",
        description: { en: "Defines a variable which can be used in later steps as {{name}}.", es: "Define una variable que se puede usar en pasos posteriores como {{nombre}}." },
        patterns: {
            en: ["(define|defines|set|sets) ~variable {name} (as|to|=) {value*}"],
            es: ["(definir|define|defino|establecer|establece|establezco) ~variable {name} (como|a|=) {value*}"]
        },
        examples: { en: ["Define variable company as \"Contoso {{random}}\""], es: ["Definir la variable empresa como \"Contoso {{random}}\""] },
        rawArgs: ["name"],
        run: (context, { name, value }) => {
            context.variables.set(name.text, value.variable ?? value.text);
            return Promise.resolve();
        }
    },
    {
        id: "variables.rememberRecord",
        category: "other",
        description: {
            en: "Remembers the record which is currently open, or which a quick create form just saved, for opening it again, using it in lookups or deleting it during cleanup.",
            es: "Recuerda el registro abierto actualmente, o el que se acaba de guardar en una creación rápida, para volver a abrirlo, usarlo en lookups o eliminarlo en la limpieza."
        },
        patterns: {
            en: ["(remember|remembers|store|stores|keep|keeps|save|saves) ~[current ][record ](record|id) as {name}"],
            es: ["(recordar|recuerda|recuerdo|guardar|guarda|guardo|almacenar|almacena|almaceno|anotar|anota|anoto) ~(id del registro|identificador|registro|id) como {name}"]
        },
        examples: { en: ["Remember the record as customer"], es: ["Recordar el registro como cliente"] },
        rawArgs: ["name"],
        run: async (context, { name }) => {
            const { behind, record } = context.quickCreate;
            const shown = await context.xrm.Entity.getEntityReference().catch((e: Error) => {
                if (behind === undefined) {
                    throw e;
                }

                return NO_RECORD;
            });
            // Right after a quick create, its record is meant and not the one behind it
            const isQuickCreate = behind !== undefined && behind === (shown.id && normalizeGuid(shown.id));

            if (isQuickCreate && !record) {
                throw new Error("Dynamics 365 did not tell which record the quick create form created, so it can't be remembered. Open it first, e.g. from its list");
            }

            const reference = isQuickCreate ? record! : shown;

            if (!reference.id) {
                throw new Error("The record has no id yet, save it before remembering it");
            }

            context.variables.set(name.text, { id: normalizeGuid(reference.id), entityType: reference.entityType, name: reference.name });
        }
    },
    {
        id: "variables.rememberValue",
        category: "other",
        description: { en: "Remembers the current value of a field as variable.", es: "Recuerda el valor actual de un campo como variable." },
        patterns: {
            en: [`(remember|remembers|store|stores|keep|keeps|save|saves) ${EN.valueOf}${EN.field}{field+} as {name}`],
            es: [`(recordar|recuerda|recuerdo|guardar|guarda|guardo|almacenar|almacena|almaceno|anotar|anota|anoto) ${ES.valueOf}${ES.field}{field+} como {name}`]
        },
        examples: { en: ["Remember the value of Account Name as company"], es: ["Recordar el valor de Nombre de cuenta como empresa"] },
        rawArgs: ["name"],
        run: async (context, { field, name }) => {
            const { attribute } = await describeField(context, field.text);

            context.variables.set(name.text, attribute.type === "optionset" || attribute.type === "boolean" ? plainText(attribute.value, attribute) : attribute.value);
        }
    },

    // ----------------------------------------------------------------------------------------------------------- other
    {
        id: "other.screenshot",
        category: "other",
        description: { en: "Takes a screenshot of the whole page.", es: "Hace una captura de pantalla de toda la página." },
        patterns: {
            en: ["(take|takes|capture|captures|make|makes) ~screenshot[ (as|named|called|to) {name+}]"],
            es: ["(hacer|haz|hago|tomar|toma|tomo|capturar|captura|capturo|sacar|saca|saco) ~(captura de pantalla|captura|pantallazo|screenshot)[ (como|llamada|con nombre|en) {name+}]"]
        },
        examples: { en: ["Take a screenshot", "Take a screenshot as \"account-saved\""], es: ["Hacer una captura de pantalla", "Hacer una captura como \"cuenta-guardada\""] },
        run: async (context, { name }) => {
            const directory = context.artifactsDir ?? "reports";
            const file = path.join(directory, `${sanitizeFileName(name?.text ?? `screenshot-${Date.now()}`)}.png`);

            await mkdir(directory, { recursive: true });
            await context.xrm.page.screenshot({ path: file, fullPage: true });
            context.log(`Screenshot saved to ${file}`);
        }
    },
    {
        id: "wait.time",
        category: "other",
        description: {
            en: "Waits for a fixed time. Rarely needed, as every step already waits until D365 is idle.",
            es: "Espera un tiempo fijo. Rara vez hace falta, ya que cada paso espera a que D365 esté inactivo."
        },
        patterns: {
            en: [
                { pattern: "(wait|waits|pause|pauses|sleep|sleeps)[ for] {amount#} (milliseconds|millisecond|ms)", with: { unit: "ms" } },
                "(wait|waits|pause|pauses|sleep|sleeps)[ for] {amount#} (seconds|second|secs|sec|s)"
            ],
            es: [
                { pattern: "(esperar|espera|espero|pausar|pausa|pauso) {amount#} (milisegundos|milisegundo|ms)", with: { unit: "ms" } },
                "(esperar|espera|espero|pausar|pausa|pauso) {amount#} (segundos|segundo|seg|s)"
            ]
        },
        examples: { en: ["Wait 2 seconds"], es: ["Esperar 2 segundos"] },
        run: async (_context, { amount, unit }) => {
            let value = parseNumber(amount.text);

            if (value === undefined) {
                value = parseCount(amount.text);
            }

            await sleep(unit ? value : value * 1000);
        }
    },
    {
        id: "wait.idle",
        category: "other",
        description: { en: "Waits until D365 has finished all pending work.", es: "Espera hasta que D365 termina todo el trabajo pendiente." },
        patterns: {
            en: [
                "(wait|waits) (for|until) ~(application|app|page|form|system|record) (to finish loading|finishes loading|has finished loading|has loaded|to load|loads)",
                "(wait|waits)[ (for|until)] ~(application|app|page|form|system|record)[ (to become|to be|is)][ (idle|ready|loaded)]",
                "(wait|waits) (until|for) (everything|it) (is|has) (loaded|ready|idle)"
            ],
            es: [
                "(esperar|espera|espero) (a que|hasta que) ~(aplicación|app|página|formulario|sistema|registro) (esté|está|termine|acabe|cargue|haya cargado)[ (lista|listo|inactiva|inactivo|cargada|cargado|de cargar)]",
                "(esperar|espera|espero) (a que termine de cargar|a que todo cargue|a que cargue|a que esté listo|la carga)"
            ]
        },
        examples: { en: ["Wait until the form is ready"], es: ["Esperar a que el formulario esté listo"] },
        run: async (context) => {
            await context.xrm.waitForIdleness();
        }
    },

    {
        id: "wait.until",
        category: "other",
        description: {
            en: "Waits until a check holds, e.g. for flows, workflows and asynchronous plug-ins. Any sentence of the category checks can be used. The form or list is loaded again between the attempts, unless the form has unsaved changes. Waits up to one minute if no time is given.",
            es: "Espera a que se cumpla una comprobación, p. ej. por flujos, flujos de trabajo y plug-ins asíncronos. Sirve cualquier frase de la categoría de comprobaciones. Entre intentos se vuelve a cargar el formulario o la lista, salvo que el formulario tenga cambios sin guardar. Sin tiempo indicado espera hasta un minuto."
        },
        patterns: {
            en: waitPatterns("(wait|waits) (until|till) {condition*}", ["(for up to|for at most)", "(up to|at most|within|max)"], "(minutes|minute|mins|min)", "(seconds|second|secs|sec|s)"),
            es: waitPatterns("(esperar|espera|espero) (a que|hasta que) {condition*}", ["(como máximo|como mucho)", "(hasta|máximo|durante)"], "(minutos|minuto|min)", "(segundos|segundo|seg|s)")
        },
        examples: {
            en: ["Wait until Status is \"Approved\" (up to 2 minutes)", "Wait until the subgrid Contacts has 2 records"],
            es: ["Esperar a que Estado sea \"Aprobado\" (hasta 2 minutos)", "Esperar a que la subcuadrícula Contactos tenga 2 registros"]
        },
        conditionArg: "condition",
        run: async (context, { condition, amount, unit }) => {
            const seconds = amount ? (parseNumber(amount.text) ?? parseCount(amount.text)) * (unit.text === "min" ? 60 : 1) : 60;
            const deadline = Date.now() + seconds * 1000;

            for (; ;) {
                try {
                    await context.runCheck(condition.text);
                    return;
                }
                catch (e) {
                    // Everything else, like a field which does not exist, won't get better by waiting
                    if (!(e instanceof StepAssertionError)) {
                        throw e;
                    }

                    if (Date.now() >= deadline) {
                        throw new StepAssertionError(`${e.message} (waited ${seconds} seconds)`);
                    }
                }

                await sleep(Math.min(Math.max(200, context.xrm.settings.settleTime), Math.max(0, deadline - Date.now())));

                if (await context.xrm.Grid.getEntityName()) {
                    const { button } = await findButton(context, "refresh");

                    if (button) {
                        await context.xrm.Button.click({ byDataId: button.dataId }, false);
                        await context.xrm.waitForIdleness();
                    }
                }
                else {
                    await context.xrm.Form.reload();
                }
            }
        }
    },
    {
        id: "users.switch",
        category: "navigation",
        description: {
            en: "Continues as another test user, whose session was saved with: npx d365-test login --as Salesperson. Each user keeps the page they were on, so approvals can go back and forth. Every scenario starts as the default user.",
            es: "Continúa como otro usuario de prueba, cuya sesión se guardó con: npx d365-test login --as Comercial. Cada usuario conserva la página en la que estaba, así que las aprobaciones pueden ir y volver. Cada escenario empieza con el usuario predeterminado."
        },
        patterns: {
            en: ["(sign in|signs in|log in|logs in|continue|continues|switch|switches|act|acts) (as|to user|to) ~[user ]{user+}", "as ~[user ]{user+}"],
            es: ["(iniciar sesión|inicia sesión|inicio sesión|continuar|continúa|continúo|entrar|entra|entro|actuar|actúa|actúo) como ~[usuario |usuaria ]{user+}", "como ~[usuario |usuaria ]{user+}"]
        },
        examples: { en: ["As Salesperson", "Continue as \"Sales Manager\""], es: ["Como Comercial", "Continuar como \"Jefe de ventas\""] },
        run: async (context, { user }) => {
            if (!context.switchUser) {
                throw new Error("Switching users is not supported here. Pass the option switchUser to the NaturalRunner, or use d365-test run or the fixtures of d365-ui-testkit/playwright.");
            }

            await context.switchUser(user.text);
        }
    },

    // --------------------------------------------------------------------------------------------------------- dialogs
    {
        id: "dialog.closeHints",
        category: "buttons",
        description: { en: "Closes hints on new features and other messages of Microsoft which cover the app. Waits some seconds for them, and does nothing if there are none.", es: "Cierra las novedades y otros avisos de Microsoft que tapan la aplicación. Los espera unos segundos y no hace nada si no hay ninguno." },
        patterns: {
            en: ["(close|closes|dismiss|dismisses) ~(hints|messages|tips|announcements) (of|from|by) microsoft"],
            es: ["(cerrar|cierra|cierro|descartar|descarta|descarto) ~(avisos|mensajes|sugerencias|anuncios|novedades) de microsoft"]
        },
        examples: { en: ["Close the messages of Microsoft"], es: ["Cerrar los avisos de Microsoft"] },
        run: async (context) => {
            // After one, there is often another one
            for (let end = Date.now() + context.assertTimeout * 2; Date.now() < end;) {
                if (await context.xrm.Dialog.closeHint()) {
                    end = Math.min(end, Date.now() + 3000);
                }

                await sleep(200);
            }

            await context.xrm.waitForIdleness();
        }
    },
    {
        id: "keys.press",
        category: "buttons",
        description: { en: "Presses a key or a combination such as Control+S, wherever the cursor is.", es: "Pulsa una tecla o una combinación como Control+S, donde esté el cursor." },
        patterns: {
            en: ["(press|presses|hit|hits) ~key {key*}"],
            es: ["(pulsar|pulsa|pulso|presionar|presiona|presiono) ~tecla {key*}"]
        },
        examples: { en: ["Press the key Enter"], es: ["Pulsar la tecla Intro"] },
        run: async (context, { key }) => {
            await context.xrm.page.keyboard.press(toKeys(key.text));
            await context.xrm.waitForIdleness();
        }
    },
    {
        id: "dialog.confirm",
        category: "buttons",
        description: { en: "Confirms the dialog which is currently open (OK / Yes).", es: "Confirma el diálogo que está abierto (Aceptar / Sí)." },
        patterns: {
            en: [`(confirm|confirms|accept|accepts|approve|approves) ${EN.dialog}`, `(click|clicks|press|presses|choose|chooses) (ok|yes|confirm) (in|on) ${EN.dialog}`],
            es: [`(confirmar|confirma|confirmo|aceptar|acepta|acepto) ${ES.dialog}`, `(pulsar|pulsa|pulso|elegir|elige|elijo) (aceptar|ok|sí|confirmar) en ${ES.dialog}`]
        },
        examples: { en: ["Confirm the dialog"], es: ["Confirmar el diálogo"] },
        run: async (context) => {
            await context.xrm.Dialog.confirm();
        }
    },
    {
        id: "dialog.cancel",
        category: "buttons",
        description: { en: "Cancels the dialog which is currently open.", es: "Cancela el diálogo que está abierto." },
        patterns: {
            en: [`(cancel|cancels|dismiss|dismisses|close|closes|reject|rejects|decline|declines) ${EN.dialog}`, `(click|clicks|press|presses|choose|chooses) (cancel|no) (in|on) ${EN.dialog}`],
            es: [`(cancelar|cancela|cancelo|cerrar|cierra|cierro|rechazar|rechaza|rechazo|descartar|descarta|descarto) ${ES.dialog}`, `(pulsar|pulsa|pulso|elegir|elige|elijo) (cancelar|no) en ${ES.dialog}`]
        },
        examples: { en: ["Cancel the dialog"], es: ["Cancelar el diálogo"] },
        run: async (context) => {
            await context.xrm.Dialog.cancel();
        }
    },

    // ------------------------------------------------------------------------------- processes, before records which are called like a stage
    {
        id: "process.move",
        category: "record",
        description: { en: "Moves the business process flow to the next or previous stage, or finishes it. The record has to be saved.", es: "Pasa el flujo de proceso de negocio a la fase siguiente o anterior, o lo finaliza. El registro tiene que estar guardado." },
        patterns: {
            en: [
                ...withConstants({ action: "next" }, "(move|moves|go|goes|advance|advances|continue|continues|proceed|proceeds) to ~next (stage|phase)"),
                ...withConstants({ action: "previous" }, "(move|moves|go|goes|return|returns)[ back] to ~previous (stage|phase)"),
                ...withConstants({ action: "finish" }, "(finish|finishes|complete|completes) ~(business process flow|business process|process)")
            ],
            es: [
                ...withConstants({ action: "next" }, "(pasar|pasa|paso|avanzar|avanza|avanzo|ir|ve|voy|continuar|continúa|continúo) a ~(siguiente (fase|etapa)|(fase|etapa) siguiente)"),
                ...withConstants({ action: "previous" }, "(volver|vuelve|vuelvo|retroceder|retrocede|retrocedo|ir|ve|voy) a ~(anterior (fase|etapa)|(fase|etapa) anterior)"),
                ...withConstants({ action: "finish" }, "(finalizar|finaliza|finalizo|terminar|termina|termino|completar|completa|completo) ~(flujo de proceso de negocio|proceso de negocio|proceso)")
            ]
        },
        examples: { en: ["Move to the next stage", "Go back to the previous stage", "Finish the process"], es: ["Pasar a la siguiente fase", "Volver a la fase anterior", "Finalizar el proceso"] },
        run: async (context, { action }) => {
            const { Process } = context.xrm;

            await (action.text === "next" ? Process.moveNext() : action.text === "previous" ? Process.movePrevious() : Process.finish());
        }
    },
    {
        id: "process.moveTo",
        category: "record",
        description: { en: "Moves the business process flow forward or back until a stage is active. The record has to be saved, and the required steps in between need values.", es: "Avanza o retrocede el flujo de proceso de negocio hasta que una fase esté activa. El registro tiene que estar guardado y los pasos obligatorios intermedios, rellenos." },
        patterns: {
            en: ["(move|moves|go|goes|advance|advances|return|returns)[ back] to ~(stage|phase) {stage*}"],
            es: ["(pasar|pasa|paso|avanzar|avanza|avanzo|ir|ve|voy|volver|vuelve|vuelvo) a ~(fase|etapa) {stage*}"]
        },
        examples: { en: ["Move to the stage \"Propose\""], es: ["Pasar a la fase \"Proponer\""] },
        run: async (context, { stage }) => {
            await context.xrm.Process.moveTo(stage.text);
        }
    },
    {
        id: "process.switch",
        category: "record",
        description: { en: "Switches the record to another business process flow.", es: "Cambia el registro a otro flujo de proceso de negocio." },
        patterns: {
            en: ["(switch|switches|change|changes) to ~(business process flow|business process|process) {name*}", "(switch|switches|change|changes) ~(business process flow|business process|process) to {name*}"],
            es: ["(cambiar|cambia|cambio) (al|a) ~(flujo de proceso de negocio|proceso de negocio|proceso) {name*}", "(cambiar|cambia|cambio) ~(flujo de proceso de negocio|proceso de negocio|proceso) (a|por) {name*}"]
        },
        examples: { en: ["Switch to the process \"Fast Track\""], es: ["Cambiar al proceso \"Vía rápida\""] },
        run: async (context, { name }) => {
            await context.xrm.Process.switchTo(name.text);
        }
    },

    // ------------------------------------------------------------------------------------------------------ navigation
    {
        id: "navigation.openApp",
        category: "navigation",
        description: { en: "Opens a model-driven app by its name, unique name or id.", es: "Abre una aplicación basada en modelo por su nombre, nombre único o id." },
        patterns: {
            en: [`${EN.open} ~(application|app) {app+}`, "(switch|switches|change|changes) to ~(application|app) {app+}", `${EN.open} ~{app+} (application|app)`],
            es: [`${ES.open} ~(aplicación|app) {app+}`, "(cambiar|cambia|cambio) (al|a) ~(aplicación|app) {app+}"]
        },
        examples: { en: ["Open the app \"Sales Hub\""], es: ["Abrir la aplicación \"Centro de ventas\""] },
        run: async (context, { app }) => {
            await context.xrm.Navigation.openAppByName(app.text);
        }
    },
    {
        id: "navigation.quickCreate",
        category: "navigation",
        description: { en: "Opens the quick create form of a table.", es: "Abre el formulario de creación rápida de una tabla." },
        patterns: {
            en: ["(open|opens|start|starts|use|uses) ~quick create[ form] (for|of) ~{entity+}", "quick create ~{entity+}"],
            es: ["(abrir|abre|abro|iniciar|inicia|inicio|usar|usa|uso) ~creación rápida (de|para) ~{entity+}", "creación rápida de ~{entity+}"]
        },
        examples: { en: ["Open the quick create for contact"], es: ["Abrir la creación rápida de contacto"] },
        run: async (context, { entity }) => {
            const info = await context.xrm.Metadata.resolveEntity(entity.text);

            await context.xrm.Navigation.openQuickCreate(info.logicalName);
        }
    },
    {
        id: "navigation.cancelQuickCreate",
        category: "navigation",
        description: { en: "Closes the quick create form without saving it, and discards what was entered.", es: "Cierra la creación rápida sin guardarla y descarta lo escrito." },
        patterns: {
            en: ["(cancel|cancels|close|closes|discard|discards) ~quick create[ form]"],
            es: ["(cancelar|cancela|cancelo|cerrar|cierra|cierro|descartar|descarta|descarto) ~[formulario de ]creación rápida"]
        },
        examples: { en: ["Cancel the quick create"], es: ["Cancelar la creación rápida"] },
        run: async context => {
            if (!await context.xrm.Navigation.closeQuickCreate()) {
                throw new Error("There is no quick create form which could be cancelled");
            }
        }
    },
    {
        id: "checks.quickCreate",
        category: "checks",
        description: { en: "Checks whether the quick create form of a table is open, and waits for it. Use it after a button which opens one, or the next steps change the form behind it.", es: "Comprueba si está abierta la creación rápida de una tabla, y la espera. Úsala después de un botón que la abre, o los pasos siguientes cambiarán el formulario de detrás." },
        patterns: {
            en: [`${EN.check}~quick create[ form] (for|of) ~{entity+} ${EN.be} (open|opened|shown)`],
            es: [`${ES.check}~creación rápida (de|para) ~{entity+} (está|esté|queda|quede|debe estar) abierta`]
        },
        examples: { en: ["The quick create for contact is open"], es: ["La creación rápida de contacto está abierta"] },
        run: async (context, { entity }) => {
            const { logicalName } = await context.xrm.Metadata.resolveEntity(entity.text);

            await eventually(context, async () => {
                const isOpen = await context.xrm.page.locator(D365Selectors.QuickCreate.root).filter({ visible: true }).count() > 0;
                const shown = isOpen ? await context.xrm.Entity.getEntityReference().catch(() => NO_RECORD) : undefined;

                return !shown ? `Expected the quick create form of ${logicalName} to be open, but there is none`
                    : shown.id || shown.entityType !== logicalName ? `Expected the quick create form of ${logicalName} to be open, but it is another form` : undefined;
            });
        }
    },
    {
        id: "navigation.openRememberedRecord",
        category: "navigation",
        description: { en: "Opens a record which was remembered or created before.", es: "Abre un registro que se recordó o creó anteriormente." },
        patterns: { en: [`${EN.open} ~record {record!}`], es: [`${ES.open} ~registro {record!}`] },
        examples: { en: ["Open the record {{customer}}"], es: ["Abrir el registro {{cliente}}"] },
        run: async (context, { record }) => {
            const reference = asReference(record.variable);

            if (reference) {
                await context.xrm.Navigation.openUpdateForm(reference.entityType, reference.id);
            }
            else if (/^\d+$/.test(record.text.trim())) {
                await context.xrm.Grid.openNthRecord(Number(record.text) - 1);
            }
            else {
                throw new Error(`"${record.text}" is not a remembered record. Use "Remember the record as customer" first, or name the table: Open the account "${record.text}"`);
            }
        }
    },
    {
        id: "navigation.openView",
        category: "navigation",
        description: { en: "Switches the view of the list, or opens the list of a table with a view.", es: "Cambia la vista de la lista, o abre la lista de una tabla con una vista." },
        patterns: {
            en: ["(open|opens|go to|goes to|navigate to|navigates to|switch to|switches to|change to|changes to|show|shows) ~view {view!}[ (of|for) ~{entity+}]", "(open|opens|switch to|switches to|change to|changes to|show|shows) ~{view!} view[ (of|for) ~{entity+}]"],
            es: ["(abrir|abre|abro|ir a|ve a|voy a|cambiar a|cambia a|cambio a|mostrar|muestra|muestro) ~vista {view!}[ (de|para) ~{entity+}]"]
        },
        examples: { en: ["Switch to the view \"Active Accounts\"", "Open the view \"Active Accounts\" of accounts"], es: ["Cambiar a la vista \"Cuentas activas\"", "Abrir la vista \"Cuentas activas\" de cuentas"] },
        run: async (context, { view, entity }) => {
            await context.xrm.Navigation.openView(view.text, entity ? (await context.xrm.Metadata.resolveEntity(entity.text)).logicalName : undefined);
        }
    },
    {
        id: "grid.search",
        category: "navigation",
        description: { en: "Searches the list by keyword, with the search box above it.", es: "Busca en la lista por palabra clave, con el cuadro de búsqueda situado encima." },
        patterns: {
            en: [`(search|searches|look|looks) for {text+} in ${EN.list}`, `(search|searches) ${EN.list} for {text+}`],
            es: [`(buscar|busca|busco) {text+} en ${ES.list}`]
        },
        examples: { en: ["Search for \"Contoso\" in the list"], es: ["Buscar \"Contoso\" en la lista"] },
        run: async (context, { text }) => {
            await context.xrm.Grid.search(text.text);
        }
    },
    {
        id: "grid.sort",
        category: "navigation",
        description: { en: "Sorts the list by a column.", es: "Ordena la lista por una columna." },
        patterns: {
            en: [...withConstants({ direction: "descending" }, `(sort|sorts|order|orders) ${EN.list} by ~[column ]{column+} (descending|desc|in descending order)`), ...withConstants({ direction: "ascending" }, `(sort|sorts|order|orders) ${EN.list} by ~[column ]{column+}[ (ascending|asc|in ascending order)]`)],
            es: [...withConstants({ direction: "descending" }, `(ordenar|ordena|ordeno) ${ES.list} por ~[columna ]{column+} (descendente|desc|en orden descendente|de forma descendente)`), ...withConstants({ direction: "ascending" }, `(ordenar|ordena|ordeno) ${ES.list} por ~[columna ]{column+}[ (ascendente|asc|en orden ascendente|de forma ascendente)]`)]
        },
        examples: { en: ["Sort the list by Account Name", "Sort the list by Account Name descending"], es: ["Ordenar la lista por Nombre de cuenta", "Ordenar la lista por Nombre de cuenta descendente"] },
        run: async (context, { column, direction }) => {
            await context.xrm.Grid.sortBy((await resolveColumn(context, column.text)).name, direction.text as "ascending" | "descending");
        }
    },
    {
        id: "grid.clearFilter",
        category: "navigation",
        description: { en: "Removes the filter of a column of the list.", es: "Quita el filtro de una columna de la lista." },
        patterns: {
            en: ["(clear|clears|remove|removes) ~filter (of|from|on|by) ~[column ]{column+}"],
            es: ["(quitar|quita|quito|borrar|borra|borro|eliminar|elimina|elimino) ~filtro (de|por) ~[columna ]{column+}"]
        },
        examples: { en: ["Clear the filter of Account Name"], es: ["Quitar el filtro de Nombre de cuenta"] },
        run: async (context, { column }) => {
            await context.xrm.Grid.clearFilter((await resolveColumn(context, column.text)).name);
        }
    },
    {
        id: "grid.filter",
        category: "navigation",
        description: {
            en: "Filters the list by a column with the menu of its header: is, is not, contains, starts with, ends with, with data, without data, greater than, less than, since and until. Choices accept several values.",
            es: "Filtra la lista por una columna con el menú de su cabecera: es, no es, contiene, empieza por, termina en, con datos, sin datos, mayor que, menor que, desde y hasta. Las opciones admiten varios valores."
        },
        patterns: {
            en: filterSentences(`(filter|filters) ${EN.list} by ~[column ]{column+}`, FILTER_OPERATORS.map(([operator, en]) => [operator, en])),
            es: filterSentences(`(filtrar|filtra|filtro) ${ES.list} por ~[columna ]{column+}`, FILTER_OPERATORS.map(([operator, , es]) => [operator, es]))
        },
        examples: {
            en: ["Filter the list by City containing \"Madrid\"", "Filter the list by Priority is \"High\", \"Normal\"", "Filter the list by Due Date since today", "Filter the list by Main Phone without data"],
            es: ["Filtrar la lista por Ciudad que contenga \"Madrid\"", "Filtrar la lista por Prioridad igual a \"Alta\", \"Normal\"", "Filtrar la lista por Fecha de vencimiento desde hoy", "Filtrar la lista por Teléfono principal sin datos"]
        },
        run: async (context, { column, operator, values }) => {
            const { name } = await resolveColumn(context, column.text);
            const date = values && parseDate(values.text.trim())?.date;

            await context.xrm.Grid.filterBy(name, date && operator.text === "eq" ? "on" : operator.text, date ? [date] : values ? listOf(values) : []);
        }
    },
    {
        id: "grid.selectRecords",
        category: "navigation",
        description: { en: "Selects all or several records of the list, for running a command on them with the next step. Counting starts at 1.", es: "Selecciona todos o varios registros de la lista, para ejecutar un comando sobre ellos en el paso siguiente. Se empieza a contar en 1." },
        patterns: {
            en: [...withConstants({ all: "true" }, `(select|selects|check|checks|mark|marks) all ~(records|rows)[ (of|in|from) ${EN.list}]`), `(select|selects|mark|marks) ~(records|rows) {positions+}[ (of|in|from) ${EN.list}]`],
            es: [...withConstants({ all: "true" }, `(seleccionar|selecciona|selecciono|marcar|marca|marco) (todos|todas) ~(registros|filas)[ (del|de|en) ${ES.list}]`), `(seleccionar|selecciona|selecciono|marcar|marca|marco) ~(registros|filas) {positions+}[ (del|de|en) ${ES.list}]`]
        },
        examples: { en: ["Select records 1, 2 and 3 of the list", "Select all records"], es: ["Seleccionar los registros 1, 2 y 3 de la lista", "Seleccionar todos los registros"] },
        run: async (context, { all, positions }) => {
            if (all) {
                await context.xrm.Grid.selectAll();
                return;
            }

            const numbers = positions.text.split(/[,;\s]+|\b(?:y|e|and|und|et)\b/).filter(Boolean).map(Number);

            if (!numbers.length || numbers.some(n => !Number.isInteger(n) || n < 1)) {
                throw new Error(`"${positions.text}" is not a list of record numbers like 1, 2 and 3`);
            }

            for (const number of numbers) {
                await context.xrm.Grid.selectNthRecord(number - 1);
            }
        }
    },
    {
        id: "grid.openRecord",
        category: "navigation",
        description: { en: "Opens a record of the list which is currently shown. Counting starts at 1.", es: "Abre un registro de la lista que se muestra actualmente. Se empieza a contar en 1." },
        patterns: {
            en: [`${EN.open} ~(record|row) {position#}[ (of|in|from) ${EN.list}]`, `${EN.open} ~{position} (record|row)[ (of|in|from) ${EN.list}]`],
            es: [`${ES.open} ~(registro|fila) {position#}[ (del|de|en) ${ES.list}]`, `${ES.open} ~{position} (registro|fila)[ (del|de|en) ${ES.list}]`]
        },
        examples: { en: ["Open record 1 of the list", "Open the first record"], es: ["Abrir el registro 1 de la lista", "Abrir el primer registro"] },
        run: async (context, { position }) => {
            await context.xrm.Grid.openNthRecord(parseCount(position.text) - 1);
        }
    },
    {
        id: "grid.selectRecord",
        category: "navigation",
        description: { en: "Selects a record of the list which is currently shown. Counting starts at 1.", es: "Selecciona un registro de la lista que se muestra actualmente. Se empieza a contar en 1." },
        patterns: {
            en: [`(select|selects|check|checks|mark|marks) ~(record|row) {position#}[ (of|in|from) ${EN.list}]`, `(select|selects|mark|marks) ~{position} (record|row)[ (of|in|from) ${EN.list}]`],
            es: [`(seleccionar|selecciona|selecciono|marcar|marca|marco) ~(registro|fila) {position#}[ (del|de|en) ${ES.list}]`, `(seleccionar|selecciona|selecciono|marcar|marca|marco) ~{position} (registro|fila)[ (del|de|en) ${ES.list}]`]
        },
        examples: { en: ["Select record 2 of the list"], es: ["Seleccionar el registro 2 de la lista"] },
        run: async (context, { position }) => {
            await context.xrm.Grid.selectNthRecord(parseCount(position.text) - 1);
        }
    },
    {
        id: "subgrid.openRecord",
        category: "subgrids",
        description: { en: "Opens a record of a subgrid. Counting starts at 1.", es: "Abre un registro de una subcuadrícula. Se empieza a contar en 1." },
        patterns: {
            en: [`${EN.open} ~(record|row) {position#} (of|in|from) ${EN.subgrid}{subgrid+}`, `${EN.open} ~{position} (record|row) (of|in|from) ${EN.subgrid}{subgrid+}`],
            es: [`${ES.open} ~(registro|fila) {position#} (del|de|en) ${ES.subgrid}{subgrid+}`, `${ES.open} ~{position} (registro|fila) (del|de|en) ${ES.subgrid}{subgrid+}`]
        },
        examples: { en: ["Open record 1 of the subgrid Contacts", "Open the first record of Contacts"], es: ["Abrir el registro 1 de la subcuadrícula Contactos", "Abrir el primer registro de Contactos"] },
        run: async (context, { position, subgrid }) => {
            const control = resolveSubgrid(await describeForm(context), subgrid.text);

            await context.xrm.SubGrid.openNthRecord(control.name, parseCount(position.text) - 1);
        }
    },
    {
        id: "subgrid.newRecord",
        category: "subgrids",
        description: { en: "Clicks the add new button of a subgrid.", es: "Pulsa el botón de nuevo registro de una subcuadrícula." },
        patterns: {
            en: [
                `(add|adds|create|creates) ~[new ](record|row) (in|to|on) ${EN.subgrid}{subgrid+}`,
                `(add|adds|create|creates) ~[new ]{entity+} (in|to|on) ${EN.subgridWord} {subgrid+}`,
                `(click|clicks|press|presses) ~(add new|new|add)[ button] (in|of|on) ${EN.subgrid}{subgrid+}`
            ],
            es: [
                `(añadir|añade|añado|agregar|agrega|agrego|crear|crea|creo) ~[nuevo |nueva ](registro|fila) (en|a) ${ES.subgrid}{subgrid+}`,
                `(añadir|añade|añado|agregar|agrega|agrego|crear|crea|creo) ~[nuevo |nueva ]{entity+} (en|a) ${ES.subgridWord} {subgrid+}`
            ]
        },
        examples: { en: ["Add a new record in the subgrid Contacts"], es: ["Añadir un nuevo registro en la subcuadrícula Contactos"] },
        run: async (context, { subgrid }) => {
            const control = resolveSubgrid(await describeForm(context), subgrid.text);

            await context.xrm.SubGrid.createNewRecord(control.name);
        }
    },
    {
        id: "subgrid.refresh",
        category: "subgrids",
        description: { en: "Refreshes a subgrid.", es: "Actualiza una subcuadrícula." },
        patterns: { en: [`${EN.refresh} ${EN.subgridWord} {subgrid+}`], es: [`${ES.refresh} ${ES.subgridWord} {subgrid+}`] },
        examples: { en: ["Refresh the subgrid Contacts"], es: ["Actualizar la subcuadrícula Contactos"] },
        run: async (context, { subgrid }) => {
            const control = resolveSubgrid(await describeForm(context), subgrid.text);

            await context.xrm.SubGrid.refresh(control.name);
        }
    },
    {
        id: "navigation.openList",
        category: "navigation",
        description: { en: "Opens the list of records of a table.", es: "Abre la lista de registros de una tabla." },
        patterns: {
            en: [`${EN.open} ${EN.list} of ~{entity+}`, `${EN.open} ~{entity+} ${EN.list.slice(1)}`, "(show|shows|list|lists) all ~{entity+}"],
            es: [`${ES.open} ${ES.list} de ~{entity+}`, "(mostrar|muestra|muestro|listar|lista|listo) (todos|todas) ~{entity+}"]
        },
        examples: { en: ["Open the list of accounts", "Show all accounts"], es: ["Abrir la lista de cuentas", "Mostrar todas las cuentas"] },
        run: async (context, { entity }) => {
            const info = await context.xrm.Metadata.resolveEntity(entity.text);

            await context.xrm.Navigation.openEntityList(info.logicalName);
        }
    },
    {
        id: "navigation.openTab",
        category: "navigation",
        description: { en: "Opens a tab of the form, by label or name.", es: "Abre una pestaña del formulario, por etiqueta o nombre." },
        patterns: {
            en: [
                `${EN.open} ~tab {tab+}`,
                `${EN.open} ~{tab+} tab`,
                "(switch to|switches to|change to|changes to|select|selects|click on|click|clicks on|clicks|expand|expands) ~tab {tab+}",
                "(switch to|switches to|change to|changes to|select|selects|click on|click|clicks on|clicks|expand|expands) ~{tab+} tab"
            ],
            es: [
                `${ES.open} ~(pestaña|ficha) {tab+}`,
                "(seleccionar|selecciona|selecciono|pulsar|pulsa|pulso|expandir|expande|expando|cambiar a|cambia a|cambio a|hacer clic en|haz clic en|hago clic en) ~(pestaña|ficha) {tab+}"
            ]
        },
        examples: { en: ["Open the tab Details", "Go to the Details tab"], es: ["Abrir la pestaña Detalles", "Ir a la pestaña Detalles"] },
        run: async (context, { tab }) => {
            const info = resolveTab(await describeForm(context), tab.text);

            await context.xrm.Tab.open(info.name);
        }
    },
    {
        id: "navigation.newRecord",
        category: "navigation",
        description: { en: "Opens the form for creating a new record. Tables can be named by logical name or display name.", es: "Abre el formulario para crear un registro nuevo. Las tablas se pueden indicar por nombre lógico o nombre para mostrar." },
        patterns: {
            en: [
                "(create|creates|open|opens|add|adds|start|starts) ~new {entity+}[ record| form]",
                "new {entity+}[ record| form]",
                `${EN.open} ~(create form|new form) (for|of) ~{entity+}`,
                "(create|creates) ~{entity+}[ record]"
            ],
            es: [
                "(crear|crea|creo|cree|abrir|abre|abro|añadir|añade|añado|agregar|agrega|agrego) ~(nuevo|nueva) {entity+}",
                "(nuevo|nueva) {entity+}",
                `${ES.open} ~formulario de (creación|alta) de ~{entity+}`,
                "(crear|crea|creo|cree) ~{entity+}"
            ]
        },
        examples: { en: ["Create a new account", "Open a new contact form"], es: ["Crear una nueva cuenta", "Abrir un nuevo contacto"] },
        run: async (context, { entity }) => {
            const info = await context.xrm.Metadata.resolveEntity(entity.text);

            await context.xrm.Navigation.openCreateForm(info.logicalName);
        }
    },
    {
        id: "navigation.switchForm",
        category: "navigation",
        description: { en: "Switches to another form of the table, by its label or id.", es: "Cambia a otro formulario de la tabla, por su etiqueta o id." },
        patterns: {
            en: ["(switch|switches|change|changes) to ~form {form+}", "(switch|switches|change|changes) to ~{form+} form", "(use|uses|select|selects|open|opens) ~form {form+}"],
            es: ["(cambiar|cambia|cambio) (al|a) ~formulario {form+}", "(usar|usa|uso|seleccionar|selecciona|selecciono|abrir|abre|abro) ~formulario {form+}"]
        },
        examples: { en: ["Switch to the form \"Account for Interactive experience\""], es: ["Cambiar al formulario \"Cuenta para experiencia interactiva\""] },
        run: async (context, { form }) => {
            await context.xrm.Form.switch(isGuid(form.text) ? { byId: normalizeGuid(form.text) } : { byName: form.text });
        }
    },
    {
        id: "navigation.openRecord",
        category: "navigation",
        description: {
            en: "Opens an existing record by its name (has to be unique), its id or a remembered record.",
            es: "Abre un registro existente por su nombre (tiene que ser único), su id o un registro recordado."
        },
        patterns: {
            en: [`${EN.open} ~{entity+}[ record] (named|called|with ~name|with ~id) {name!}`, `${EN.open} ~{entity+}[ record] {name!}`],
            es: [`${ES.open} ~{entity+} (llamado|llamada|con ~nombre|de nombre|con ~identificador|con ~id) {name!}`, `${ES.open} ~{entity+} {name!}`]
        },
        examples: { en: ["Open the account \"Contoso\"", "Open the contact named \"Jane Doe\""], es: ["Abrir la cuenta \"Contoso\"", "Abrir el contacto llamado \"Jane Doe\""] },
        run: async (context, { entity, name }) => {
            const reference = asReference(name.variable);

            if (reference) {
                await context.xrm.Navigation.openUpdateForm(reference.entityType, reference.id);
                return;
            }

            const info = await context.xrm.Metadata.resolveEntity(entity.text);

            if (isGuid(name.text)) {
                await context.xrm.Navigation.openUpdateForm(info.logicalName, normalizeGuid(name.text));
            }
            else {
                await context.xrm.Navigation.openRecordByName(info.logicalName, name.text);
            }
        }
    },

    // ---------------------------------------------------------------------------------------------------------- fields
    {
        id: "fields.fill",
        category: "fields",
        description: {
            en: "Sets several fields at once. Needs a table (or a nested list) below it with one row per field: field and value.",
            es: "Establece varios campos a la vez. Necesita debajo una tabla (o una lista anidada) con una fila por campo: campo y valor."
        },
        patterns: {
            en: [
                "(fill in|fills in|fill out|fills out|fill|fills|complete|completes) ~(form|fields|record)[ with ~following (values|data)]",
                "(fill in|fills in|fill|fills|set|sets|enter|enters) ~following (fields|values|data)"
            ],
            es: [
                "(rellenar|rellena|relleno|completar|completa|completo) ~(formulario|campos|registro)[ con ~siguientes (valores|datos)]",
                "(rellenar|rellena|relleno|establecer|establece|establezco|introducir|introduce|introduzco) ~siguientes (campos|valores|datos)"
            ]
        },
        examples: { en: ["Fill in the form"], es: ["Rellenar el formulario"] },
        needsTable: true,
        run: async (context) => {
            for (const [field, raw] of tableRows(context, "fill in the form")) {
                await setField(context, field, argFromText(raw, context.variables));
            }
        }
    },
    {
        id: "fields.pickAdvanced",
        category: "fields",
        description: { en: "Searches a record with the advanced lookup, the dialog behind the link below the results of a lookup.", es: "Busca un registro con la búsqueda avanzada, el cuadro de diálogo del enlace que hay bajo los resultados de un lookup." },
        patterns: {
            en: [`(search|searches|look|looks) for {text+} in ~advanced lookup of ${EN.field}{field+} and (select|selects|pick|picks|choose|chooses) {record+}`],
            es: [`(buscar|busca|busco) {text+} en ~(búsqueda avanzada|lookup avanzado) de ${ES.field}{field+} y (seleccionar|selecciona|selecciono|elegir|elige|elijo|escoger|escoge|escojo) {record+}`]
        },
        examples: { en: ["Search for \"Jane\" in the advanced lookup of Primary Contact and select \"Jane Doe\""], es: ["Buscar \"Jane\" en la búsqueda avanzada de Contacto principal y elegir \"Jane Doe\""] },
        run: async (context, { text, field, record }) => {
            const { attribute } = await describeField(context, field.text);

            await context.xrm.Attribute.pickFromAdvancedLookup(attribute.name, text.text, record.text);
        }
    },
    {
        id: "fields.pick",
        category: "fields",
        description: { en: "Types into a lookup and picks one of the records which it offers. Unlike setting the field, this respects the filters of the lookup.", es: "Escribe en un lookup y elige uno de los registros que ofrece. A diferencia de establecer el campo, respeta los filtros del lookup." },
        patterns: {
            en: [`(search|searches|look|looks) for {text+} in ${EN.field}{field+} and (select|selects|pick|picks|choose|chooses) {record+}`],
            es: [`(buscar|busca|busco) {text+} en ${ES.field}{field+} y (seleccionar|selecciona|selecciono|elegir|elige|elijo|escoger|escoge|escojo) {record+}`]
        },
        examples: { en: ["Search for \"Jane\" in Primary Contact and select \"Jane Doe\""], es: ["Buscar \"Jane\" en Contacto principal y elegir \"Jane Doe\""] },
        run: async (context, { text, field, record }) => {
            const { attribute } = await describeField(context, field.text);

            await context.xrm.Attribute.pickFromLookup(attribute.name, text.text, record.text);
        }
    },
    {
        id: "record.saveFails",
        category: "checks",
        description: {
            en: "Tries to save and expects that saving is refused, e.g. by a required field or a validation. Optionally checks the error message.",
            es: "Intenta guardar y espera que el guardado se rechace, p. ej. por un campo obligatorio o una validación. Opcionalmente comprueba el mensaje de error."
        },
        patterns: {
            en: [
                "(saving|save)[ ~(record|form)] (fails|should fail|must fail|is refused|is rejected)[ with {message*}]",
                "~(record|form) (cannot|can't|can not|should not|must not) be saved[ because {message*}]"
            ],
            es: [
                "(guardar|el guardado|guardado)[ ~(registro|formulario)] (falla|debe fallar|debería fallar|da error|es rechazado)[ con {message*}]",
                "~(registro|formulario) no (se puede|se debe poder|se debería poder) guardar[ porque {message*}]"
            ]
        },
        examples: { en: ["Saving fails", "Saving fails with \"Account Name\""], es: ["Guardar falla", "Guardar falla con \"Nombre de cuenta\""] },
        run: async (context, { message }) => {
            let error: Error | undefined;

            try {
                await context.xrm.Entity.save();
            }
            catch (e) {
                error = e as Error;
            }

            if (!error) {
                throw new StepAssertionError("Expected saving to fail, but the record was saved");
            }

            const contains = (text: string) => foldText(error!.message).includes(foldText(text));

            // The message has the labels of the user's language, the step may name the field in another one
            if (message && !contains(message.text) && !await describeField(context, message.text).then(f => contains(f.label), () => false)) {
                throw new StepAssertionError(`Expected saving to fail with "${message.text}", but it failed with: ${error.message}`);
            }
        }
    },
    {
        id: "record.save",
        category: "record",
        description: { en: "Saves the record. Duplicate warnings make it fail, unless you ask to ignore them.", es: "Guarda el registro. Los avisos de duplicados lo hacen fallar, salvo que pidas ignorarlos." },
        patterns: {
            en: [
                { pattern: "(save|saves)[ ~(record|form|changes)] (ignoring|and ignore|and ignores|and accept|accepting) ~[possible ](duplicates|duplicate warning|duplicate detection)", with: { duplicates: "ignore" } },
                "(save|saves)[ ~(record|form|changes)]"
            ],
            es: [
                { pattern: "(guardar|guarda|guardo|guarde)[ ~(registro|formulario|cambios)] (ignorando|e ignorar|e ignoro|e ignora|aceptando) ~[posibles ](duplicados|aviso de duplicados|detección de duplicados)", with: { duplicates: "ignore" } },
                "(guardar|guarda|guardo|guarde)[ ~(registro|formulario|cambios)]"
            ]
        },
        examples: { en: ["Save", "Save the record", "Save the record ignoring duplicates"], es: ["Guardar", "Guardar el registro", "Guardar el registro ignorando duplicados"] },
        run: async (context, { duplicates }) => {
            const { Entity: entity, page } = context.xrm;
            const entityType = await entity.getEntityName().catch(() => "");
            const wasNew = !!entityType && !await entity.getId();
            const isQuickCreate = await page.locator(D365Selectors.QuickCreate.root).filter({ visible: true }).count() > 0;
            const start = Date.now();
            let confirmed: { id: string; name?: string } | undefined;

            try {
                confirmed = await entity.saveAndConfirm(!!duplicates);
            }
            finally {
                const shown = await entity.getEntityReference().catch(() => NO_RECORD);
                // Also if saving failed late, e.g. while the form was loading again. But a script can have opened a record which existed before, e.g. a duplicate,
                // and what is open after a quick create is another record too. Neither of them must ever be taken for the new one.
                const isNew = async () => wasNew && !isQuickCreate && !!shown.id && shown.entityType === entityType
                    && await context.xrm.WebApi.retrieveRecord(entityType, normalizeGuid(shown.id), "?$select=createdon").then(({ createdon }) => new Date(createdon as string).getTime() >= start - 2000, () => false);
                const record = confirmed ?? (await isNew() ? shown : undefined);

                const saved = wasNew && record ? { id: normalizeGuid(record.id), entityType, name: record.name ?? (shown.id && normalizeGuid(shown.id) === normalizeGuid(record.id) ? shown.name : undefined) } : undefined;

                if (saved) {
                    context.saved.push(saved);
                }

                Object.assign(context.quickCreate, { behind: isQuickCreate ? shown.id && normalizeGuid(shown.id) : undefined, record: saved });
            }
        }
    },
    {
        id: "record.delete",
        category: "record",
        description: { en: "Deletes the record which is open, using the delete button and confirming the dialog.", es: "Elimina el registro abierto, usando el botón eliminar y confirmando el diálogo." },
        patterns: { en: ["(delete|deletes|remove|removes) ~[current ]record"], es: ["(eliminar|elimina|elimino|borrar|borra|borro) ~registro[ actual]"] },
        examples: { en: ["Delete the record"], es: ["Eliminar el registro"] },
        run: async (context) => {
            await context.xrm.Entity.delete();
        }
    },
    {
        id: "record.deactivate",
        category: "record",
        description: { en: "Deactivates the record which is open.", es: "Desactiva el registro abierto." },
        patterns: { en: ["(deactivate|deactivates) ~[current ]record"], es: ["(desactivar|desactiva|desactivo) ~registro[ actual]"] },
        examples: { en: ["Deactivate the record"], es: ["Desactivar el registro"] },
        run: async (context) => {
            await context.xrm.Entity.deactivate();
        }
    },
    {
        id: "record.activate",
        category: "record",
        description: { en: "Activates the record which is open.", es: "Activa el registro abierto." },
        patterns: { en: ["(activate|activates|reactivate|reactivates) ~[current ]record"], es: ["(activar|activa|activo|reactivar|reactiva|reactivo) ~registro[ actual]"] },
        examples: { en: ["Activate the record"], es: ["Activar el registro"] },
        run: async (context) => {
            await context.xrm.Entity.activate();
        }
    },
    {
        id: "timeline.add",
        category: "record",
        description: { en: "Adds a note, a task or a phone call to the timeline of the record. It is created through the Web API. The record has to be saved.", es: "Añade una nota, una tarea o una llamada a la escala de tiempo del registro. Se crea mediante la Web API. El registro tiene que estar guardado." },
        patterns: {
            en: ([["note", "note"], ["task", "task"], ["phonecall", "(phone call|call)"]] as const).flatMap(([type, word]) => withConstants({ type }, `(add|adds) ~${word} {text!}[ to ~(timeline|record)]`)),
            es: ([["note", "nota"], ["task", "tarea"], ["phonecall", "(llamada telefónica|llamada de teléfono|llamada)"]] as const).flatMap(([type, word]) => withConstants({ type }, `(añadir|añade|añado|agregar|agrega|agrego) ~${word} {text!}[ (a|al) ~(escala de tiempo|línea de tiempo|cronología|registro)]`))
        },
        examples: { en: ["Add a note \"Called back\"", "Add a task \"Send the offer\" to the timeline", "Add a phone call \"First contact\""], es: ["Añadir una nota \"Llamado de vuelta\"", "Añadir una tarea \"Enviar la oferta\" a la escala de tiempo", "Añadir una llamada \"Primer contacto\""] },
        run: async (context, { type, text }) => {
            await context.xrm.Timeline.add(type.text as TimelineEntryType, text.text);
        }
    },
    {
        id: "record.refresh",
        category: "record",
        description: { en: "Reloads the data of the form without saving.", es: "Recarga los datos del formulario sin guardar." },
        patterns: { en: [`${EN.refresh} ~(record|form|page)`], es: [`${ES.refresh} ~(registro|formulario|página)`] },
        examples: { en: ["Refresh the form"], es: ["Actualizar el formulario"] },
        run: async (context) => {
            await context.xrm.Entity.refresh(false);
        }
    },
    {
        id: "fields.clear",
        category: "fields",
        description: { en: "Clears the value of a field.", es: "Vacía el valor de un campo." },
        patterns: {
            en: [`(remove|removes|delete|deletes|clear|clears) ~value (of|from|in) ${EN.field}{field+}`, `(clear|clears|empty|empties|blank|blanks) ${EN.field}{field+}`],
            es: [`(quitar|quita|quito|borrar|borra|borro|eliminar|elimina|elimino|vaciar|vacía|vacío) ~valor (del|de) ${ES.field}{field+}`, `(vaciar|vacía|vacío|limpiar|limpia|limpio|borrar|borra|borro) ${ES.field}{field+}`]
        },
        examples: { en: ["Clear Main Phone"], es: ["Vaciar Teléfono principal"] },
        run: async (context, { field }) => {
            const { attribute } = await describeField(context, field.text);

            await context.xrm.Attribute.setValue(attribute.name, null, settle(context));
        }
    },
    {
        id: "fields.set",
        category: "fields",
        description: {
            en: "Sets a field, found by its label or logical name. Works like a user: hidden or locked fields make it fail. Options are set by their label, lookups by the name of the record, dates as 2026-12-31, 31/12/2026, today, tomorrow or today + 7 days. Use empty for clearing.",
            es: "Establece un campo, buscado por su etiqueta o nombre lógico. Funciona como un usuario: falla con campos ocultos o bloqueados. Las opciones se indican por su etiqueta, los lookups por el nombre del registro y las fechas como 2026-12-31, 31/12/2026, hoy, mañana u hoy + 7 días. Usa vacío para borrar."
        },
        patterns: {
            en: [
                `(fill in|fills in|fill out|fills out|fill|fills|set|sets|change|changes|update|updates) ${EN.field}{field+} (to|with|as|=) {value*}`,
                `(type in|types in|type|types|enter|enters|write|writes|put|puts|input|inputs) {value+} (into|in to|in|as) ${EN.field}{field+}`,
                `(select|selects|choose|chooses|pick|picks) {value+} (in|for|as|from) ${EN.field}{field+}`
            ],
            es: [
                `(establecer|establece|establezco|poner|pon|pongo|cambiar|cambia|cambio|rellenar|rellena|relleno|fijar|fija|fijo|asignar|asigna|asigno|actualizar|actualiza|actualizo) ${ES.field}{field+} (a|en|con|como|=) {value*}`,
                `(escribir|escribe|escribo|introducir|introduce|introduzco|teclear|teclea|tecleo|poner|pon|pongo|ingresar|ingresa|ingreso) {value+} en ${ES.field}{field+}`,
                `(seleccionar|selecciona|selecciono|elegir|elige|elijo|escoger|escoge|escojo) {value+} (en|para|como) ${ES.field}{field+}`
            ]
        },
        examples: {
            en: ["Set Account Name to \"Contoso\"", "Enter \"Contoso\" in Account Name", "Select \"Customer\" in Relationship Type", "Set Credit Limit to 50000", "Set Primary Contact to \"Jane Doe\""],
            es: ["Establecer Nombre de cuenta a \"Contoso\"", "Escribir \"Contoso\" en Nombre de cuenta", "Seleccionar \"Cliente\" en Tipo de relación", "Poner Límite de crédito a 50000", "Establecer Contacto principal a \"Jane Doe\""]
        },
        run: async (context, { field, value }) => {
            const form = await describeForm(context);
            const isField = (name: string) => {
                try {
                    return !!resolveField(form, name);
                }
                catch {
                    return false;
                }
            };

            // "Poner X en Y" can mean both "put X into Y" and "set X to Y". What exists as field on the form decides.
            if (!isField(field.text) && isField(value.text)) {
                await setField(context, value.text, field, form);
            }
            else {
                await setField(context, field.text, value, form);
            }
        }
    },

    // --------------------------------------------------------------------------------------------------------- buttons
    {
        id: "buttons.click",
        category: "buttons",
        description: {
            en: "Clicks a command bar button by its label. Buttons inside of the \"more commands\" menu are found as well.",
            es: "Pulsa un botón de la barra de comandos por su etiqueta. También encuentra los botones del menú \"más comandos\"."
        },
        patterns: {
            en: [
                "(click|clicks|press|presses|push|pushes|hit|hits|tap|taps)[ on] ~{button+} (button|command)",
                "(click|clicks|press|presses|push|pushes|hit|hits|tap|taps)[ on] ~[button |command ]{button+}"
            ],
            es: ["(pulsar|pulsa|pulso|pulse|hacer clic|haz clic|hago clic|clic|presionar|presiona|presiono|pinchar|pincha|pincho|clicar|clica|clico)[ en| sobre] ~[botón |comando ]{button+}"]
        },
        examples: { en: ["Click the button \"Check Credit\"", "Click on Refresh"], es: ["Pulsar el botón \"Comprobar crédito\"", "Hacer clic en Actualizar"] },
        run: async (context, { button }) => {
            await clickButton(context, button.text);
        }
    },

    // ---------------------------------------------------------------------------------------------------------- checks
    {
        id: "checks.dialog",
        category: "checks",
        description: { en: "Checks whether a dialog is open, and optionally what it says.", es: "Comprueba si hay un diálogo abierto y, opcionalmente, qué dice." },
        patterns: {
            en: [
                { pattern: `${EN.check}${EN.dialog} (says|shows|contains|reads|has ~text|should say|should show|should contain|should read|with ~text) {text*}`, with: { mode: "text" } },
                ...withConstants({ mode: "closed" }, `${EN.check}no ${EN.dialog.slice(1)} ${EN.be} (open|opened|shown|displayed|visible)`, `${EN.check}${EN.dialog} ${EN.notBe} (open|opened|shown|displayed|visible)`, `${EN.check}there is no ${EN.dialog.slice(1)}`),
                ...withConstants({ mode: "open" }, `${EN.check}${EN.dialog} ${EN.be} (open|opened|shown|displayed|visible)`, `${EN.check}${EN.dialog} (appears|shows up|opens)`, `${EN.check}there is ${EN.dialog}`)
            ],
            es: [
                { pattern: `${ES.check}${ES.dialog} (dice|muestra|contiene|pone|indica|debe decir|debe mostrar|debe contener|debe indicar|con ~texto) {text*}`, with: { mode: "text" } },
                ...withConstants({ mode: "closed" }, `${ES.check}no (aparece|se muestra|se abre|hay|existe) [ningún |ninguna ]${ES.dialog}`, `${ES.check}${ES.dialog} ${ES.notBe} (abierto|abierta|visible)`),
                ...withConstants({ mode: "open" }, `${ES.check}${ES.dialog} ${ES.be} (abierto|abierta|visible)`, `${ES.check}(aparece|se muestra|se abre|hay|existe) ${ES.dialog}`)
            ]
        },
        examples: { en: ["The dialog says \"Do you want to delete this record?\"", "A dialog is open", "No dialog is open"], es: ["El diálogo dice \"¿Desea eliminar este registro?\"", "Aparece un diálogo", "No aparece ningún diálogo"] },
        run: async (context, { mode, text }) => {
            await eventually(context, async () => {
                const dialog = await context.xrm.Dialog.get();
                const content = `${dialog.title ?? ""} ${dialog.text ?? ""}`.trim();

                if (mode.text === "closed") {
                    return dialog.isOpen ? `Expected no dialog to be open, but there is one: "${content}"` : undefined;
                }

                if (!dialog.isOpen) {
                    return "Expected a dialog to be open, but there is none";
                }

                return mode.text === "open" || foldText(content).includes(foldText(text.text)) ? undefined : `Expected the dialog to say "${text.text}", but it says "${content}"`;
            });
        }
    },
    {
        id: "checks.notification",
        category: "checks",
        description: {
            en: "Checks whether an error, warning or other notification is shown: above the form, at a field, for the whole app, as a toast, or as the error dialog of a plug-in.",
            es: "Comprueba si se muestra un error, una advertencia u otra notificación: sobre el formulario, en un campo, para toda la aplicación, como aviso emergente o como diálogo de error de un plug-in."
        },
        patterns: {
            en: [
                ...withConstants({ negate: "true" }, `${EN.check}(no|there is no) ${EN.notification}[ with ~text]( {text!}|)[ ${EN.be} (shown|displayed|visible)]`, `${EN.check}~${EN.notification}[ with ~text] {text!} ${EN.notBe} (shown|displayed|visible)`),
                `${EN.check}${EN.field}{field+} (shows|has|should show|should have) ~${EN.notification} {text!}`,
                `${EN.check}~${EN.notification}[ with ~text] {text!} ${EN.be} (shown|displayed|visible)`,
                `${EN.check}~${EN.notification} (says|shows|contains|reads|should say|should contain) {text*}`,
                `${EN.check}~${EN.notification} ${EN.be} (shown|displayed|visible)`
            ],
            es: [
                ...withConstants({ negate: "true" }, `${ES.check}no (aparece|se muestra|hay|aparezca|se muestre|haya) [~|ningún |ninguna ]${ES.notification}[ con ~texto| que dice]( {text!}|)`, `${ES.check}~${ES.notification}[ con ~texto] {text!} no (aparece|se muestra|está visible)`),
                // Comes first, as "se" would be taken for a field otherwise
                `${ES.check}(aparece|se muestra|hay|aparezca|se muestre|haya) ~${ES.notification}[ con ~texto| que dice]( {text!}|)`,
                `${ES.check}${ES.field}{field+} (muestra|tiene|debe mostrar|muestre) ~${ES.notification} {text!}`,
                `${ES.check}~${ES.notification}[ con ~texto] {text!} (aparece|se muestra|está visible)`,
                `${ES.check}~${ES.notification} (dice|contiene|indica|debe decir|debe contener) {text*}`
            ]
        },
        examples: {
            en: ["The notification \"Credit limit exceeded\" is shown", "An error with the text \"refused\" is shown", "Main Phone shows the error \"Invalid number\"", "No notification is shown"],
            es: ["Se muestra la notificación \"Límite de crédito superado\"", "Aparece un error con el texto \"rechazó\"", "Teléfono principal muestra el error \"Número no válido\"", "No se muestra ninguna notificación"]
        },
        run: async (context, { negate, field, text }) => {
            const name = field ? (await describeField(context, field.text)).attribute.name : undefined;

            await eventually(context, async () => {
                const dialog = await context.xrm.Dialog.get();
                const shown = (await context.xrm.Form.getNotifications()).filter(n => (!name || n.field === name) && (text || !SIGN_IN_NOTIFICATION.test(n.text))).map(n => n.text);

                if (!name && dialog.isOpen) {
                    shown.push(`${dialog.title ?? ""} ${dialog.text ?? ""}`.trim());
                }

                const found = text ? shown.some(s => foldText(s).includes(foldText(text.text))) : shown.length > 0;
                const actual = shown.map(s => `"${s}"`).join(", ") || "none";

                return found === !negate ? undefined : `Expected ${negate ? "no" : "a"} notification${text ? ` "${text.text}"` : ""}${field ? ` at "${field.text}"` : ""}, but found: ${actual}`;
            });
        }
    },
    {
        id: "checks.stage",
        category: "checks",
        description: { en: "Checks the active stage of the business process flow.", es: "Comprueba la fase activa del flujo de proceso de negocio." },
        patterns: {
            en: [{ pattern: `${EN.check}~(active|current)[ process] (stage|phase) ${EN.notBe} {stage*}`, with: { negate: "true" } }, `${EN.check}~(active|current)[ process] (stage|phase) ${EN.be} {stage*}`],
            es: [{ pattern: `${ES.check}~(fase|etapa)[ del proceso] (activa|actual) ${ES.notBe} {stage*}`, with: { negate: "true" } }, `${ES.check}~(fase|etapa)[ del proceso] (activa|actual) ${ES.be} {stage*}`]
        },
        examples: { en: ["The active stage is \"Qualify\""], es: ["La fase activa es \"Calificar\""] },
        run: async (context, { stage, negate }) => {
            await eventually(context, async () => {
                const actual = await context.xrm.Process.getActiveStage();

                if (actual === undefined) {
                    return "Expected an active business process flow, but the form has none";
                }

                return (foldText(actual) === foldText(stage.text)) === !negate ? undefined : `Expected the active stage ${negate ? "not " : ""}to be "${stage.text}", but it is "${actual}"`;
            });
        }
    },
    {
        id: "checks.loadTime",
        category: "checks",
        description: { en: "Loads the open record or list again and checks how long it takes until D365 is idle.", es: "Vuelve a cargar el registro o la lista y comprueba cuánto tarda D365 en quedar inactivo." },
        patterns: {
            en: [`${EN.check}~(form|record|list|page) (loads|opens|should load|should open|must load) (within|in less than|in under) {amount#} (seconds|second)`],
            es: [`${ES.check}~(formulario|registro|lista|página) (carga|se carga|se abre|abre|debe cargar|debe abrirse) en menos de {amount#} (segundos|segundo)`]
        },
        examples: { en: ["The form loads within 5 seconds"], es: ["El formulario se carga en menos de 5 segundos"] },
        run: async (context, { amount }) => {
            const { Navigation, Form, Grid, settings } = context.xrm;
            const list = await Grid.getEntityName();
            const form = list ? undefined : await Form.describe();

            if (!list && !form?.entityName) {
                throw new Error("Open a record or a list first");
            }

            if (form?.isDirty) {
                throw new Error("The form has unsaved changes. Save first, as it is loaded again for measuring");
            }

            const limit = parseCount(amount.text);
            const start = Date.now();

            await (list ? Navigation.openEntityList(list) : form!.id ? Navigation.openUpdateForm(form!.entityName, normalizeGuid(form!.id)) : Navigation.openCreateForm(form!.entityName));

            // Being idle only counts after it lasted for a while, that is not part of loading
            const seconds = Math.max(0, Date.now() - start - settings.settleTime) / 1000;

            context.log(`Loaded in ${seconds.toFixed(1)} s`);

            if (seconds > limit) {
                throw new StepAssertionError(`Expected the ${list ? "list" : "form"} to load within ${limit} seconds, but it took ${seconds.toFixed(1)}`);
            }
        }
    },
    {
        id: "checks.accessibility",
        category: "checks",
        description: {
            en: "Checks the form or the page with axe for accessibility problems. With \"serious\" or \"critical\" only problems of this impact or above count, which helps as D365 has some of its own. Needs the package axe-core.",
            es: "Comprueba la accesibilidad del formulario o de la página con axe. Con \"graves\" o \"críticos\" solo cuentan los problemas de ese impacto o superior, lo que ayuda porque D365 tiene algunos propios. Necesita el paquete axe-core."
        },
        patterns: {
            en: [["critical", "critical "], ["serious", "serious "], ["minor", ""]].flatMap(([level, word]) => ["form", "page"].flatMap(scope => withConstants({ level, scope }, `${EN.check}~${scope} (has no|should have no|must have no) ${word}accessibility (violations|problems|issues|errors)`))),
            es: [["critical", " críticos"], ["serious", " graves"], ["minor", ""]].flatMap(([level, word]) => [["form", "formulario"], ["page", "página"]].flatMap(([scope, name]) => withConstants({ level, scope }, `${ES.check}~${name} no (tiene|debe tener) (problemas|errores)${word} de accesibilidad`)))
        },
        examples: { en: ["The form has no critical accessibility violations", "The page has no accessibility violations"], es: ["El formulario no tiene problemas críticos de accesibilidad", "La página no tiene problemas de accesibilidad"] },
        run: async (context, { scope, level }) => {
            const violations = await findAccessibilityViolations(context.xrm.page, scope.text as "form" | "page", level.text);

            if (violations.length) {
                throw new StepAssertionError(`The ${scope.text} has ${violations.length} kind(s) of accessibility problems:\n${violations.map(v => `  - ${v}`).join("\n")}`);
            }
        }
    },
    {
        id: "checks.looksLike",
        category: "checks",
        description: {
            en: "Compares the form or the page with a picture. The first run takes it, and later runs fail if more than 1% differs. Use records with fixed values, as dates and names are part of the picture.",
            es: "Compara el formulario o la página con una imagen. La primera ejecución la toma y las siguientes fallan si difiere más del 1%. Usa registros con valores fijos, porque las fechas y los nombres son parte de la imagen."
        },
        patterns: {
            en: ["form", "page"].flatMap(scope => withConstants({ scope }, `${EN.check}~${scope} (looks like|should look like|must look like) {name+} with a tolerance of {tolerance#}( percent|%)`, `${EN.check}~${scope} (looks like|should look like|must look like) {name*}`)),
            es: [["form", "formulario"], ["page", "página"]].flatMap(([scope, name]) => withConstants({ scope }, `${ES.check}~${name} (se ve como|debe verse como|tiene el aspecto de) {name+} con una tolerancia del {tolerance#}( por ciento|%)`, `${ES.check}~${name} (se ve como|debe verse como|tiene el aspecto de) {name*}`))
        },
        examples: { en: ["The form looks like \"new account\"", "The page looks like \"dashboard\" with a tolerance of 5%"], es: ["El formulario se ve como \"cuenta nueva\"", "La página se ve como \"panel\" con una tolerancia del 5%"] },
        run: async (context, { scope, name, tolerance }) => {
            const failure = await compareWithBaseline(context.xrm.page, scope.text as "form" | "page", sanitizeFileName(name.text), {
                baselineDir: context.baselineDir, artifactsDir: context.artifactsDir, update: context.updateBaselines, tolerance: (tolerance ? parseNumber(tolerance.text) ?? 1 : 1) / 100
            });

            if (failure) {
                throw new StepAssertionError(failure);
            }
        }
    },
    {
        id: "checks.timeline",
        category: "checks",
        description: { en: "Checks whether an entry of the timeline contains a text. Only the entries which are loaded count, the latest ones.", es: "Comprueba si una entrada de la escala de tiempo contiene un texto. Solo cuentan las entradas cargadas, es decir, las más recientes." },
        patterns: {
            en: [{ pattern: `${EN.check}~timeline (does not contain|doesn't contain|does not show|doesn't show|should not contain|should not show) {text*}`, with: { negate: "true" } }, `${EN.check}~timeline (contains|shows|should contain|should show) {text*}`],
            es: [{ pattern: `${ES.check}~(escala de tiempo|línea de tiempo|cronología) no (contiene|muestra|debe contener|debe mostrar) {text*}`, with: { negate: "true" } }, `${ES.check}~(escala de tiempo|línea de tiempo|cronología) (contiene|contenga|muestra|muestre|debe contener|debe mostrar) {text*}`]
        },
        examples: { en: ["The timeline contains \"Called back\""], es: ["La escala de tiempo contiene \"Llamado de vuelta\""] },
        run: async (context, { text, negate }) => {
            await eventually(context, async () => {
                const entries = await context.xrm.Timeline.getEntries();
                const found = entries.some(e => foldText(e).includes(foldText(text.text)));

                return found === !negate ? undefined : `Expected the timeline ${negate ? "not " : ""}to contain "${text.text}". Its entries: ${entries.map(e => `"${e}"`).join(", ") || "none"}`;
            });
        }
    },
    {
        id: "checks.lookupOffers",
        category: "checks",
        description: { en: "Checks which records a lookup offers, e.g. because it is filtered. The lookup has to be empty.", es: "Comprueba qué registros ofrece un lookup, p. ej. porque está filtrado. El lookup tiene que estar vacío." },
        patterns: {
            en: [{ pattern: `${EN.check}~lookup {field+} (does not offer|doesn't offer|does not find|doesn't find|should not offer) {records*}`, with: { negate: "true" } }, `${EN.check}~lookup {field+} (offers|finds|should offer) {records*}`],
            es: [{ pattern: `${ES.check}~(lookup|búsqueda) {field+} no (ofrece|encuentra|debe ofrecer) {records*}`, with: { negate: "true" } }, `${ES.check}~(lookup|búsqueda) {field+} (ofrece|encuentra|debe ofrecer) {records*}`]
        },
        examples: { en: ["The lookup Primary Contact offers \"Jane Doe\"", "The lookup Primary Contact does not offer \"Contoso\""], es: ["El lookup Contacto principal ofrece \"Jane Doe\"", "El lookup Contacto principal no ofrece \"Contoso\""] },
        run: async (context, { field, records, negate }) => {
            const { attribute, label } = await describeField(context, field.text);

            for (const record of listOf(records)) {
                const offered = await context.xrm.Attribute.searchLookup(attribute.name, record);

                await context.xrm.page.keyboard.press("Escape");

                if (offered.some(o => foldText(o) === foldText(record)) === !!negate) {
                    throw new StepAssertionError(`Expected the lookup "${label}" ${negate ? "not " : ""}to offer "${record}", but it offers: ${offered.map(o => `"${o}"`).join(", ") || "nothing"}`);
                }
            }
        }
    },
    {
        id: "checks.cell",
        category: "checks",
        description: { en: "Checks the text of a cell in the list, exactly as it is shown. Counting starts at 1.", es: "Comprueba el texto de una celda de la lista, tal como se muestra. Se empieza a contar en 1." },
        patterns: {
            en: [
                { pattern: `${EN.check}~(column|cell) {column+} (of|in) ~(row|record) {position#}[ (of|in) ${EN.list}] ${EN.notBe} {value*}`, with: { mode: "not" } },
                { pattern: `${EN.check}~(column|cell) {column+} (of|in) ~(row|record) {position#}[ (of|in) ${EN.list}] (contains|should contain) {value*}`, with: { mode: "contains" } },
                { pattern: `${EN.check}~(column|cell) {column+} (of|in) ~(row|record) {position#}[ (of|in) ${EN.list}] ${EN.be} {value*}`, with: { mode: "is" } }
            ],
            es: [
                { pattern: `${ES.check}~(columna|celda) {column+} (de|del|en) ~(fila|registro) {position#}[ (de|del|en) ${ES.list}] ${ES.notBe} {value*}`, with: { mode: "not" } },
                { pattern: `${ES.check}~(columna|celda) {column+} (de|del|en) ~(fila|registro) {position#}[ (de|del|en) ${ES.list}] (contiene|debe contener) {value*}`, with: { mode: "contains" } },
                { pattern: `${ES.check}~(columna|celda) {column+} (de|del|en) ~(fila|registro) {position#}[ (de|del|en) ${ES.list}] ${ES.be} {value*}`, with: { mode: "is" } }
            ]
        },
        examples: { en: ["The column Main Phone of row 1 is \"555-0100\""], es: ["La columna Teléfono principal de la fila 1 es \"555-0100\""] },
        run: async (context, { column, position, value, mode }) => {
            const number = parsePosition(position);

            await eventually(context, async () => {
                const { name, label } = await resolveColumn(context, column.text);
                const row = (await context.xrm.Grid.getContent()).rows[number - 1];

                if (!row) {
                    return `Expected the list to have a row ${number}, but it has fewer`;
                }

                const actual = row.cells[name] ?? "";
                const ok = mode.text === "contains" ? foldText(actual).includes(foldText(value.text)) : (foldText(actual) === foldText(value.text)) === (mode.text === "is");

                return ok ? undefined : `Expected "${label}" of row ${number} ${mode.text === "contains" ? "to contain" : mode.text === "is" ? "to be" : "not to be"} "${value.text}", but it is "${actual}"`;
            });
        }
    },
    {
        id: "checks.listContains",
        category: "checks",
        description: { en: "Checks whether the list shows a text in any cell. Only the rows which fit on screen count, so search for the record first in long lists.", es: "Comprueba si la lista muestra un texto en alguna celda. Solo cuentan las filas que caben en pantalla, así que en listas largas conviene buscar antes el registro." },
        patterns: {
            en: [{ pattern: `${EN.check}${EN.list} (does not contain|doesn't contain|does not show|doesn't show|should not contain|should not show) {text!}`, with: { negate: "true" } }, `${EN.check}${EN.list} (contains|shows|should contain|should show) {text!}`],
            es: [{ pattern: `${ES.check}${ES.list} no (contiene|muestra|debe contener|debe mostrar) {text!}`, with: { negate: "true" } }, `${ES.check}${ES.list} (contiene|contenga|muestra|muestre|debe contener|debe mostrar) {text!}`]
        },
        examples: { en: ["The list contains \"Contoso\"", "The list does not contain \"Fabrikam\""], es: ["La lista contiene \"Contoso\"", "La lista no contiene \"Fabrikam\""] },
        run: async (context, { text, negate }) => {
            await eventually(context, async () => {
                const { rows } = await context.xrm.Grid.getContent();
                const found = rows.some(r => Object.values(r.cells).some(c => foldText(c).includes(foldText(text.text))));

                return found === !negate ? undefined : `Expected the list ${negate ? "not " : ""}to contain "${text.text}", but it ${negate ? "does" : `does not. It shows ${rows.length} rows, starting with: ${rows.slice(0, 5).map(r => `"${Object.values(r.cells).find(Boolean) ?? ""}"`).join(", ")}`}`;
            });
        }
    },
    {
        id: "checks.quickView",
        category: "checks",
        description: { en: "Checks the value of a field in a quick view, found by its name or label.", es: "Comprueba el valor de un campo de una vista rápida, buscada por su nombre o etiqueta." },
        patterns: {
            en: [{ pattern: `${EN.check}${EN.field}{field+} (of|in) ~quick view[ form] {quickView} ${EN.notBe} {value*}`, with: { negate: "true" } }, `${EN.check}${EN.field}{field+} (of|in) ~quick view[ form] {quickView} ${EN.be} {value*}`],
            es: [{ pattern: `${ES.check}${ES.field}{field+} (de|en) ~vista rápida {quickView} ${ES.notBe} {value*}`, with: { negate: "true" } }, `${ES.check}${ES.field}{field+} (de|en) ~vista rápida {quickView} ${ES.be} {value*}`]
        },
        examples: { en: ["Email of the quick view \"Contact Card\" is \"jane.doe@example.com\""], es: ["Correo electrónico de la vista rápida \"Tarjeta de contacto\" es \"jane.doe@example.com\""] },
        run: async (context, { field, quickView, value, negate }) => {
            await eventually(context, async () => {
                const { attribute, label } = resolveField(await context.xrm.Form.describe(quickView.text), field.text);

                return valueMatches(attribute.value, value, attribute) === !negate ? undefined : `Expected "${label}" of the quick view "${quickView.text}" ${negate ? "not " : ""}to be ${quote(value)}, but it is ${displayValue(attribute.value, attribute)}`;
            });
        }
    },
    {
        id: "checks.recordSaved",
        category: "checks",
        description: { en: "Checks whether the record is saved, i.e. it exists and has no unsaved changes.", es: "Comprueba si el registro está guardado, es decir, existe y no tiene cambios sin guardar." },
        patterns: {
            en: [
                ...withConstants({ state: "dirty" }, `${EN.check}~(record|form) (has|should have) unsaved changes`, `${EN.check}~(record|form) ${EN.be} (dirty|unsaved)`, `${EN.check}~(record|form) ${EN.notBe} saved`),
                ...withConstants({ state: "saved" }, `${EN.check}~(record|form) (is|was|has been|should be|must be) saved`, `${EN.check}~(record|form) (has|should have) no unsaved changes`, `${EN.check}~(record|form) ${EN.notBe} dirty`)
            ],
            es: [
                ...withConstants({ state: "dirty" }, `${ES.check}~(registro|formulario) tiene cambios (sin guardar|pendientes)`, `${ES.check}~(registro|formulario) no (está|esté|fue|ha sido|debe estar) guardado`),
                ...withConstants({ state: "saved" }, `${ES.check}~(registro|formulario) (está|esté|fue|ha sido|se ha|debe estar|queda|quede|debe quedar) guardado`, `${ES.check}~(registro|formulario) no tiene cambios (sin guardar|pendientes)`)
            ]
        },
        examples: { en: ["The record is saved", "The form has unsaved changes"], es: ["El registro está guardado", "El formulario tiene cambios sin guardar"] },
        run: async (context, { state }) => {
            await eventually(context, async () => {
                const dirty = await context.xrm.Form.isDirty();
                const id = await context.xrm.Entity.getId();

                if (state.text === "dirty") {
                    return dirty ? undefined : "Expected the form to have unsaved changes, but it has none";
                }

                return !id ? "Expected the record to be saved, but it was not created yet" : dirty ? "Expected the record to be saved, but the form has unsaved changes" : undefined;
            });
        }
    },
    {
        id: "checks.listCount",
        category: "checks",
        description: { en: "Checks how many records the list shows which is currently open.", es: "Comprueba cuántos registros muestra la lista que está abierta." },
        patterns: { en: countPatterns("en", `${EN.check}${EN.list}`, `${EN.check}${EN.list}`), es: countPatterns("es", `${ES.check}${ES.list}`, `${ES.check}${ES.list}`) },
        examples: { en: ["The list shows at least 3 records"], es: ["La lista muestra al menos 3 registros"] },
        run: async (context, { mode, count }) => {
            const expected = parseCount(count.text);

            await eventually(context, async () => countFailure("the list", await context.xrm.Grid.getRenderedRecordCount(), mode.text, expected));
        }
    },
    {
        id: "checks.subgridCount",
        category: "checks",
        description: { en: "Checks how many records a subgrid contains.", es: "Comprueba cuántos registros contiene una subcuadrícula." },
        patterns: {
            en: countPatterns("en", `${EN.check}${EN.subgrid}{subgrid+}`, `${EN.check}${EN.subgridWord} {subgrid+}`),
            es: countPatterns("es", `${ES.check}${ES.subgrid}{subgrid+}`, `${ES.check}${ES.subgridWord} {subgrid+}`)
        },
        examples: {
            en: ["The subgrid Contacts has 2 records", "Contacts has at least 1 record", "The subgrid Opportunities is empty"],
            es: ["La subcuadrícula Contactos tiene 2 registros", "Contactos tiene al menos 1 registro", "La subcuadrícula Oportunidades está vacía"]
        },
        run: async (context, { subgrid, mode, count }) => {
            const expected = parseCount(count.text);

            await eventually(context, async () => {
                const control = resolveSubgrid(await describeForm(context), subgrid.text);
                const actual = await context.xrm.SubGrid.getRecordCount(control.name);

                return countFailure(`subgrid "${control.label || control.name}"`, actual ?? 0, mode.text, expected);
            });
        }
    },
    {
        id: "checks.tabState",
        category: "checks",
        description: { en: "Checks whether a tab is visible, hidden, expanded or collapsed.", es: "Comprueba si una pestaña está visible, oculta, expandida o contraída." },
        patterns: {
            en: [...statePatterns("en", `${EN.check}~tab {tab+}`, TAB_STATES), ...statePatterns("en", `${EN.check}~{tab+} tab`, TAB_STATES)],
            es: statePatterns("es", `${ES.check}~(pestaña|ficha) {tab+}`, TAB_STATES)
        },
        examples: { en: ["The tab Administration is hidden", "The Details tab is visible"], es: ["La pestaña Administración está oculta", "La pestaña Detalles es visible"] },
        run: async (context, { tab, state }) => {
            await eventually(context, async () => {
                const info = resolveTab(await describeForm(context), tab.text);
                const states: Record<string, boolean> = { visible: info.visible, hidden: !info.visible, expanded: info.visible && info.expanded, collapsed: !info.expanded };
                const actual = states[state.text];

                return actual ? undefined : `Expected tab "${info.label}" to be ${state.text}, but it is ${!info.visible ? "hidden" : info.expanded ? "expanded" : "collapsed"}`;
            });
        }
    },
    {
        id: "checks.sectionState",
        category: "checks",
        description: { en: "Checks whether a section is visible or hidden.", es: "Comprueba si una sección está visible u oculta." },
        patterns: {
            en: statePatterns("en", `${EN.check}~section {section+}[ (of|in|on) ~tab {tab+}]`, [VISIBILITY]),
            es: statePatterns("es", `${ES.check}~sección {section+}[ (del|de|en) ~(pestaña|ficha) {tab+}]`, [VISIBILITY])
        },
        examples: { en: ["The section \"Partner Details\" is hidden", "The section Billing of tab Details is visible"], es: ["La sección \"Detalles de socio\" está oculta", "La sección Facturación de la pestaña Detalles es visible"] },
        run: async (context, { section, tab, state }) => {
            await eventually(context, async () => {
                const reference = resolveSection(await describeForm(context), section.text, tab?.text);
                const visible = reference.section.visible && reference.tab.visible;

                return visible === (state.text === "visible") ? undefined : `Expected section "${reference.section.label}" to be ${state.text}, but it is ${visible ? "visible" : "hidden"}`;
            });
        }
    },
    {
        id: "checks.buttonState",
        category: "checks",
        description: { en: "Checks whether a command bar button is available.", es: "Comprueba si un botón de la barra de comandos está disponible." },
        patterns: {
            en: statePatterns("en", `${EN.check}~(button|command) {button+}`, [VISIBILITY]),
            es: statePatterns("es", `${ES.check}~(botón|comando) {button+}`, [VISIBILITY])
        },
        examples: { en: ["The button \"Deactivate\" is visible", "The button \"Activate\" is not visible"], es: ["El botón \"Desactivar\" es visible", "El botón \"Activar\" no es visible"] },
        run: async (context, { button, state }) => {
            await eventually(context, async () => {
                const visible = await isButtonVisible(context, button.text);

                return visible === (state.text === "visible") ? undefined : `Expected button "${button.text}" to be ${state.text}, but it is ${visible ? "visible" : `not available.${await signInHint(context)}`.replace(/\.$/, "")}`;
            });
        }
    },
    {
        id: "checks.options",
        category: "checks",
        description: { en: "Checks whether a choice field offers certain options.", es: "Comprueba si un campo de opciones ofrece determinadas opciones." },
        patterns: {
            en: [
                { pattern: `${EN.check}${EN.field}{field+} (does not have|doesn't have|does not offer|doesn't offer|does not contain|doesn't contain|should not have|should not offer|should not contain|must not have|has no) ~option[s] {options*}`, with: { negate: "true" } },
                `${EN.check}${EN.field}{field+} (has|offers|contains|should have|should offer|should contain|must have) ~option[s] {options*}`
            ],
            es: [
                { pattern: `${ES.check}${ES.field}{field+} no (tiene|ofrece|contiene|debe tener|debe ofrecer|debe contener|debería tener) ~(opciones|opción) {options*}`, with: { negate: "true" } },
                `${ES.check}${ES.field}{field+} (tiene|ofrece|contiene|debe tener|debe ofrecer|debe contener|debería tener) ~(opciones|opción) {options*}`
            ]
        },
        examples: { en: ["Shipping Method has the options \"DHL\", \"FedEx\"", "Shipping Method does not have the option \"UPS\""], es: ["Método de envío tiene las opciones \"DHL\", \"FedEx\"", "Método de envío no tiene la opción \"UPS\""] },
        run: async (context, { field, options, negate }) => {
            const wanted = listOf(options);

            await eventually(context, async () => {
                const reference = await describeField(context, field.text);
                const options = reference.attribute.options ?? [];
                let available: Array<{ text: string; value: unknown }> = options;

                // Scripts remove options from the control, not from the attribute
                if (reference.controls.length) {
                    available = await context.xrm.Control.getOptions(reference.controls[0].name).catch(() => available);
                }

                const folded = available.flatMap(a => [a.text, ...options.find(o => Number(o.value) === Number(a.value))?.translations ?? []]).map(foldText);
                const wrong = wanted.filter(option => folded.includes(foldText(option)) === !!negate);

                return !wrong.length ? undefined : `Expected "${reference.label}" ${negate ? "not to offer" : "to offer"} ${wrong.map(o => `"${o}"`).join(", ")}, but its options are: ${available.map(o => `"${o.text}"`).join(", ") || "none"}`;
            });
        }
    },
    {
        id: "checks.fieldState",
        category: "checks",
        description: {
            en: "Checks the state of a field: visible, hidden, locked, editable, required, recommended, optional, empty or filled.",
            es: "Comprueba el estado de un campo: visible, oculto, bloqueado, editable, obligatorio, recomendado, opcional, vacío o relleno."
        },
        patterns: {
            en: [
                ...withConstants({ state: "empty" }, `${EN.check}${EN.field}{field+} (has no|should have no|must have no) value`, `${EN.check}${EN.field}{field+} (does not have|doesn't have|should not have|must not have) ~value`),
                ...withConstants({ state: "notEmpty" }, `${EN.check}${EN.field}{field+} (has|should have|must have) ~value`),
                ...withConstants({ state: "hidden" }, `${EN.check}${EN.field}{field+} (does not appear|doesn't appear|does not show|doesn't show|disappears)`),
                ...withConstants({ state: "visible" }, `${EN.check}${EN.field}{field+} (appears|shows up)`),
                ...statePatterns("en", `${EN.check}${EN.field}{field+}`, FIELD_STATES)
            ],
            es: [
                ...withConstants({ state: "empty" }, `${ES.check}${ES.field}{field+} no (tiene|tenga|debe tener|debería tener) [ningún ]valor`),
                ...withConstants({ state: "notEmpty" }, `${ES.check}${ES.field}{field+} (tiene|tenga|debe tener|debería tener) ~valor`),
                ...withConstants({ state: "hidden" }, `${ES.check}${ES.field}{field+} (no|ya no) (se muestra|se muestre|se ve|se vea|aparece|aparezca|se visualiza)`),
                ...withConstants({ state: "visible" }, `${ES.check}${ES.field}{field+} (se muestra|se muestre|se ve|se vea|aparece|aparezca|se visualiza)`),
                ...statePatterns("es", `${ES.check}${ES.field}{field+}`, FIELD_STATES)
            ]
        },
        examples: {
            en: ["Credit Limit is locked", "Credit Limit is required", "Main Phone is empty", "Check that Credit Limit is not visible"],
            es: ["Límite de crédito está bloqueado", "Límite de crédito es obligatorio", "Teléfono principal está vacío", "Comprobar que Límite de crédito no es visible"]
        },
        run: async (context, { field, state }) => {
            await eventually(context, async () => fieldStateFailure(await describeField(context, field.text), state.text));
        }
    },
    {
        id: "checks.compare",
        category: "checks",
        description: { en: "Compares a number or date field with a value.", es: "Compara un campo numérico o de fecha con un valor." },
        patterns: {
            en: [
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (is greater than or equal to|is at least|should be at least|must be at least|is not less than|is on or after|>=) {value*}`, with: { mode: "gte" } },
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (is less than or equal to|is at most|should be at most|must be at most|is not more than|is on or before|<=) {value*}`, with: { mode: "lte" } },
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (is greater than|is more than|is above|is over|is after|should be greater than|should be more than|should be above|should be after|must be greater than|>) {value*}`, with: { mode: "gt" } },
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (is less than|is below|is under|is before|should be less than|should be below|should be before|must be less than|<) {value*}`, with: { mode: "lt" } }
            ],
            es: [
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (es mayor o igual que|es mayor o igual a|es al menos|es como mínimo|debe ser mayor o igual que|debe ser al menos|no es menor que|>=) {value*}`, with: { mode: "gte" } },
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (es menor o igual que|es menor o igual a|es como máximo|debe ser menor o igual que|debe ser como máximo|no es mayor que|<=) {value*}`, with: { mode: "lte" } },
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (es mayor que|es mayor a|es superior a|es posterior a|debe ser mayor que|debe ser superior a|debe ser posterior a|>) {value*}`, with: { mode: "gt" } },
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (es menor que|es menor a|es inferior a|es anterior a|debe ser menor que|debe ser inferior a|debe ser anterior a|<) {value*}`, with: { mode: "lt" } }
            ]
        },
        examples: { en: ["Credit Limit is greater than 1000", "Last On Hold Time is on or before today"], es: ["Límite de crédito es mayor que 1000", "Última suspensión es menor o igual que hoy"] },
        run: async (context, { field, value, mode }) => {
            await eventually(context, async () => compareFailure(await describeField(context, field.text), value, mode.text));
        }
    },
    {
        id: "checks.text",
        category: "checks",
        description: { en: "Checks whether the text of a field contains, starts with or ends with a text. Ignores case.", es: "Comprueba si el texto de un campo contiene, empieza o termina con un texto. No distingue mayúsculas." },
        patterns: {
            en: [
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (does not contain|doesn't contain|should not contain|must not contain|does not include) {value*}`, with: { mode: "notContains" } },
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (contains|should contain|must contain|includes|should include) {value*}`, with: { mode: "contains" } },
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (starts with|should start with|begins with|should begin with) {value*}`, with: { mode: "startsWith" } },
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (ends with|should end with) {value*}`, with: { mode: "endsWith" } }
            ],
            es: [
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} no (contiene|debe contener|debería contener|incluye|debe incluir) {value*}`, with: { mode: "notContains" } },
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (contiene|debe contener|debería contener|incluye|debe incluir) {value*}`, with: { mode: "contains" } },
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (empieza por|empieza con|comienza por|comienza con|debe empezar por|debe empezar con) {value*}`, with: { mode: "startsWith" } },
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (termina en|termina con|acaba en|acaba con|debe terminar en|debe terminar con) {value*}`, with: { mode: "endsWith" } }
            ]
        },
        examples: { en: ["Description contains \"credit\"", "Account Name starts with \"Con\""], es: ["Descripción contiene \"crédito\"", "Nombre de cuenta empieza por \"Con\""] },
        run: async (context, { field, value, mode }) => {
            const wanted = foldText(value.text);

            await eventually(context, async () => {
                const reference = await describeField(context, field.text);
                const actual = plainText(reference.attribute.value, reference.attribute);
                const folded = foldText(actual);

                const results: Record<string, [boolean, string]> = {
                    contains: [folded.includes(wanted), "to contain"],
                    notContains: [!folded.includes(wanted), "not to contain"],
                    startsWith: [folded.startsWith(wanted), "to start with"],
                    endsWith: [folded.endsWith(wanted), "to end with"]
                };

                const [ok, verb] = results[mode.text];

                return ok ? undefined : `Expected "${reference.label}" ${verb} "${value.text}", but it is ${actual === "" ? "empty" : `"${actual}"`}`;
            });
        }
    },
    {
        id: "checks.value",
        category: "checks",
        description: {
            en: "Checks the value of a field. Options are compared by their label, lookups by the name of the record, dates by day. The check waits a few seconds for the value to show up.",
            es: "Comprueba el valor de un campo. Las opciones se comparan por su etiqueta, los lookups por el nombre del registro y las fechas por día. La comprobación espera unos segundos a que aparezca el valor."
        },
        patterns: {
            en: [
                { pattern: `${EN.check}${EN.valueOf}${EN.field}{field+} (is not equal to|is not|isn't|does not equal|doesn't equal|should not be|shouldn't be|should not equal|must not be|is different from|differs from|!=|<>) {value*}`, with: { negate: "true" } },
                `${EN.check}${EN.valueOf}${EN.field}{field+} (is equal to|is set to|is|equals|should be equal to|should be set to|should be|should equal|must be|must equal|has ~value|should have ~value|shows|should show|==|=) {value*}`
            ],
            es: [
                { pattern: `${ES.check}${ES.valueOf}${ES.field}{field+} (no es igual a|no es|no vale|no debe ser|no debería ser|no sea|es distinto de|es distinta de|es diferente de|es diferente a|!=|<>) {value*}`, with: { negate: "true" } },
                `${ES.check}${ES.valueOf}${ES.field}{field+} (es igual a|es|vale|sea|debe ser igual a|debe ser|debería ser|tiene que ser|tiene ~valor|debe tener ~valor|debe valer|muestra|debe mostrar|==|=) {value*}`
            ]
        },
        examples: {
            en: ["Account Name is \"Contoso\"", "Check that Relationship Type is \"Customer\"", "Credit Limit should be 50000", "Primary Contact is not \"John Smith\""],
            es: ["Nombre de cuenta es \"Contoso\"", "Comprobar que Tipo de relación es \"Cliente\"", "Límite de crédito debe ser 50000", "Contacto principal no es \"John Smith\""]
        },
        run: async (context, { field, value, negate }) => {
            await eventually(context, async () => {
                const reference = await describeField(context, field.text);
                const matches = valueMatches(reference.attribute.value, value, reference.attribute);

                if (matches === !negate) {
                    return undefined;
                }

                return negate
                    ? `Expected "${reference.label}" not to be ${quote(value)}, but it is`
                    : `Expected "${reference.label}" to be ${quote(value)}, but it is ${displayValue(reference.attribute.value, reference.attribute)}`;
            });
        }
    }
]);
