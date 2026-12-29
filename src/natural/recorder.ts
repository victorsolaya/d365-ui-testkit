import { D365Selectors } from "../domain/D365Selectors";
import { readForm } from "../xrm/Form";
import type { FormAttributeInfo, FormControlInfo, FormDescription } from "../xrm/Form";
import { EnsureXrmGetter } from "../xrm/Global";
import type { XrmUiTest } from "../xrm/XrmUITest";
import { quoteText } from "./scenario";
import type { StepLanguage } from "./types";
import { displayValue, explainNumber, isEmptyValue } from "./values";

/** What the user sees at one moment */
export interface PageSnapshot {
    form?: FormDescription;
    /** Logical name of the table, if a list is open */
    list?: string;
    /** The form is a quick create form, with another page behind it */
    isQuickCreate?: boolean;
    /** Tells one quick create form from the next one */
    quickCreateId?: number;
}

type Words = Record<"newRow" | "quickCreateOpen" | "cancelQuickCreate" | "set" | "clear" | "is" | "isEmpty" | "create" | "open" | "list" | "save" | "tab" | "button" | "visible" | "hidden" | "required" | "optional" | "locked" | "editable" | "quickCreate" | "confirm" | "cancel" | "inDialog" | "setInDialog" | "uploadInDialog", (...args: Array<string>) => string>;

const SENTENCES: Record<"en" | "es", Words> = {
    en: {
        set: (field, value) => `Set ${field} to ${value}`, clear: field => `Clear ${field}`, is: (field, value) => `${field} is ${value}`, isEmpty: field => `${field} is empty`,
        create: table => `Create a new ${table}`, open: (table, name) => `Open the ${table} ${name}`, list: table => `Open the list of ${table}`, save: () => "Save", tab: tab => `Open the tab ${tab}`, button: button => `Click the button ${button}`,
        visible: field => `${field} is visible`, hidden: field => `${field} is hidden`, required: field => `${field} is required`, optional: field => `${field} is optional`, locked: field => `${field} is locked`, editable: field => `${field} is editable`,
        quickCreate: table => `Open the quick create for ${table}`, quickCreateOpen: table => `The quick create for ${table} is open`, cancelQuickCreate: () => "Cancel the quick create", newRow: subgrid => `Add a new record in the subgrid ${subgrid}`, confirm: () => "Confirm the dialog", cancel: () => "Cancel the dialog", inDialog: button => `Click ${button} in the dialog`, setInDialog: (field, value) => `In the dialog, set ${field} to ${value}`, uploadInDialog: (field, file) => `In the dialog, upload ${file} with ${field}`
    },
    es: {
        set: (field, value) => `Establecer ${field} a ${value}`, clear: field => `Vaciar ${field}`, is: (field, value) => `${field} es ${value}`, isEmpty: field => `${field} está vacío`,
        create: table => /(a|ión|dad|tud)"?$/i.test(table) ? `Crear una nueva ${table}` : `Crear un nuevo ${table}`, open: (table, name) => `Abrir ${/(a|ión|dad|tud)"?$/i.test(table) ? "la" : "el"} ${table} ${name}`, list: table => `Abrir la lista de ${table}`, save: () => "Guardar", tab: tab => `Abrir la pestaña ${tab}`, button: button => `Pulsar el botón ${button}`,
        visible: field => `${field} es visible`, hidden: field => `${field} está oculto`, required: field => `${field} es obligatorio`, optional: field => `${field} es opcional`, locked: field => `${field} está bloqueado`, editable: field => `${field} es editable`,
        quickCreate: table => `Abrir la creación rápida de ${table}`, quickCreateOpen: table => `La creación rápida de ${table} está abierta`, cancelQuickCreate: () => "Cancelar la creación rápida", newRow: subgrid => `Añadir un nuevo registro en la subcuadrícula ${subgrid}`, confirm: () => "Confirmar el diálogo", cancel: () => "Cancelar el diálogo", inDialog: button => `Hacer clic en ${button} en el diálogo`, setInDialog: (field, value) => `En el diálogo, establecer ${field} en ${value}`, uploadInDialog: (field, file) => `En el diálogo, subir ${file} con ${field}`
    }
};

/** What is on the page must never be taken for a variable */
const escaped = (text: string) => text.replace(/\{\{/g, "\\{{");
const quote = (text: string) => quoteText(escaped(text));
const cleanId = (id?: string) => (id ?? "").replace(/[{}]/g, "").toLowerCase();

/** Controls are named like their column, e.g. header_name or name1 */
const attributeOf = (control: string) => control.replace(/^(header_|footer_|.*_compositionLinkControl_)/, "").replace(/\d+$/, "");

const keyOf = (table: string, id: string, quickCreateId = 0) => `${table} ${cleanId(id)}${quickCreateId ? ` quick ${quickCreateId}` : ""}`;

/** What a page is called, no matter whether it was read or somebody clicked on it */
const pageKey = ({ list, entity = "", id = "", quickCreateId }: NonNullable<BrowserEvent["page"]>) => quickCreateId ? `quick ${quickCreateId}` : list ? `list ${list}` : keyOf(entity, id);

const pageOf = ({ list, form, quickCreateId }: PageSnapshot) => pageKey({ list, entity: form?.entityName, id: form?.id, quickCreateId });

const nameOf = (form: FormDescription, attribute: string): string => {
    const labelOf = (c: FormControlInfo) => c.label.trim();
    const controls = form.controls.filter(c => c.attribute === attribute && labelOf(c));
    const label = labelOf(controls.find(c => c.visible) ?? controls[0] ?? { label: "" } as FormControlInfo);

    // Labels which exist several times are ambiguous, logical names never are
    return quote(label && !form.controls.some(c => c.attribute && c.attribute !== attribute && labelOf(c) === label) ? label : attribute);
};

const valueOf = (attribute: FormAttributeInfo): string => {
    const text = displayValue(attribute.value, attribute);

    // 1.234 could also be a thousand
    if (typeof attribute.value === "number" && explainNumber(text)) {
        return `${text}0`;
    }

    if (attribute.type === "string" || attribute.type === "memo") {
        return quote((attribute.value as string).replace(/\s*\n\s*/g, " "));
    }

    return attribute.type === "datetime" && attribute.format === "date" ? text.slice(0, 10) : escaped(text);
};

const stateOf = (form: FormDescription, attribute: FormAttributeInfo) => {
    const controls = form.controls.filter(c => c.attribute === attribute.name);
    const visible = controls.filter(c => c.visible);

    return { onForm: controls.length > 0, visible: visible.length > 0, locked: visible.length > 0 && visible.every(c => c.disabled), required: attribute.requiredLevel === "required" };
};

/** Whether a new record was saved. A form for a new record can also be left for one which exists, so what the user entered has to be there still. */
const isCreation = ({ form: was, isQuickCreate }: PageSnapshot, { form: is }: PageSnapshot, touched: ReadonlySet<string>): boolean => {
    const entered = was?.attributes.filter(a => touched.has(a.name) && !isEmptyValue(a.value)) ?? [];

    // The record behind a quick create form was there before
    return !isQuickCreate && !!was && !!is && was.entityName === is.entityName && !cleanId(was.id) && !!cleanId(is.id) && entered.length > 0 && entered.every(a => is.attributes.some(b => b.name === a.name && displayValue(b.value, b) === displayValue(a.value, a)));
};

export interface DescribeChangesOptions {
    language?: StepLanguage;
    /** Logical names of the fields which the user had in hand. Everything else which changed is an effect, so it is written as a check. */
    touched?: ReadonlySet<string>;
    /** Whether a button was clicked just before, so that a new page is its effect */
    afterButton?: boolean;
    /** Names of tables for reading: singular and plural */
    tableName?: (logicalName: string, plural: boolean) => string;
}

/**
 * Tells in sentences what happened between two moments
 */
export const describeChanges = (before: PageSnapshot, after: PageSnapshot, { language = "en", touched = new Set(), afterButton = false, tableName = name => name }: DescribeChangesOptions = {}): Array<string> => {
    const words = SENTENCES[language === "es" ? "es" : "en"];
    const steps: Array<string> = [];
    const was = before.form?.entityName ? before.form : undefined;
    const is = after.form?.entityName && !after.list ? after.form : undefined;

    // Controls can have a name of their own, e.g. if a column is on the form twice
    const isTouched = (attribute: FormAttributeInfo) => [attribute.name, ...attribute.controls].some(n => touched.has(n));
    // Somebody can be faster than the first look at the form
    const enteredBefore = (attributes = is?.attributes ?? []) => attributes.filter(a => a.isDirty && isTouched(a) && !isEmptyValue(a.value)).map(a => words.set(nameOf(is!, a.name), valueOf(a)));

    if (after.isQuickCreate && is && !before.isQuickCreate) {
        // Steps which come too early would change the form behind it
        return [(afterButton ? words.quickCreateOpen : words.quickCreate)(tableName(is.entityName, false)), ...enteredBefore()];
    }

    // The page behind it was there before
    if (before.isQuickCreate && !after.isQuickCreate) {
        return [];
    }

    if (after.list) {
        return after.list !== before.list && !afterButton ? [words.list(tableName(after.list, true))] : [];
    }

    if (!is) {
        return [];
    }

    const wasSaved = isCreation(before, after, touched);
    const isSamePage = !before.list && !!was && was.entityName === is.entityName && (cleanId(was.id) === cleanId(is.id) || wasSaved);

    if (!isSamePage) {
        if (afterButton) {
            return enteredBefore();
        }

        // The primary name is the title of the record, which describe does not mark. The first text of the form is it in practice.
        const title = is.attributes.find(a => ["name", "fullname", "subject", "title"].includes(a.name) && !isEmptyValue(a.value))
            ?? is.attributes.find(a => a.type === "string" && !isEmptyValue(a.value));

        return [cleanId(is.id) ? words.open(tableName(is.entityName, false), quote(`${title?.value as string | undefined ?? is.id}`)) : words.create(tableName(is.entityName, false)), ...enteredBefore()];
    }

    const checks: Array<string> = [];

    for (const attribute of is.attributes) {
        const previous = was.attributes.find(a => a.name === attribute.name);

        if (!previous) {
            steps.push(...enteredBefore([attribute]));
            continue;
        }

        const name = nameOf(is, attribute.name);
        const [old, now] = [stateOf(was, previous), stateOf(is, attribute)];

        if (JSON.stringify(previous.value ?? null) !== JSON.stringify(attribute.value ?? null)) {
            const isEmpty = isEmptyValue(attribute.value);

            if (isTouched(attribute)) {
                steps.push(isEmpty ? words.clear(name) : words.set(name, valueOf(attribute)));
            }
            // Fields which nobody sees, and what the server fills in while saving, would only be noise
            else if (now.visible && !wasSaved) {
                checks.push(isEmpty ? words.isEmpty(name) : words.is(name, valueOf(attribute)));
            }
        }

        if (now.onForm && !wasSaved) {
            if (old.visible !== now.visible) { checks.push(now.visible ? words.visible(name) : words.hidden(name)); }
            if (now.visible && old.required !== now.required) { checks.push(now.required ? words.required(name) : words.optional(name)); }
            if (now.visible && old.visible && old.locked !== now.locked) { checks.push(now.locked ? words.locked(name) : words.editable(name)); }
        }
    }

    // Before the user did anything, it is just the form which finishes loading
    if (touched.size) {
        steps.push(...checks);
    }

    const tab = is.tabs.find(t => t.visible && t.expanded && was.tabs.some(o => o.name === t.name && !o.expanded));

    if (tab) {
        steps.push(words.tab(quote(tab.label || tab.name)));
    }

    // D365 first cleans the form and then sets the id of a new record
    // A quick create form is saved when it is gone
    if (was.isDirty && !is.isDirty && !after.isQuickCreate) {
        steps.push(words.save());
    }

    return steps;
};

interface BrowserEvent {
    kind: "field" | "check" | "button" | "other" | "saveQuickCreate" | "confirm" | "cancel" | "inDialog" | "setInDialog" | "uploadInDialog";
    name: string;
    label?: string;
    /** For adding records to a subgrid: its name, or "" if the button is in a menu outside of it */
    subgrid?: string;
    /** The dialog asks what to do with the changes before another page opens */
    isLeaving?: boolean;
    /** The page at the time of the click, as it can have been opened just before */
    page?: { list?: string; entity?: string; id?: string; quickCreateId?: number; form?: FormDescription };
}

/** Commands which open a form for a new record */
const NEW_RECORD = /\.NewRecord(FromGrid)?$/;

/** Commands whose effect is recorded as a sentence of its own */
const OWN_SENTENCE = /\.(Save|SavePrimary|NewRecord|NewRecordFromGrid)$/;

const DIALOGS = { container: D365Selectors.PopUp.container, confirm: `${D365Selectors.PopUp.confirm}, ${D365Selectors.PopUp.ok}`, cancel: `${D365Selectors.PopUp.cancel}, ${D365Selectors.SetStateDialog.cancel}`, unsaved: "unsaved changes|cambios (?:sin guardar|no guardados)|nicht gespeicherte|non enregistr|n[ãa]o salvas", quickCreate: D365Selectors.QuickCreate.root };

const listen = (dialogs: typeof DIALOGS) => {
    const page = window as any;

    if (page.oss_isRecording) {
        return;
    }

    page.oss_isRecording = true;

    const quickCreate = { id: Date.now(), table: "", behind: "", isOpen: false };

    // The next form can open while the last one is still closing, and the same one can be drawn again. So only the client API tells them apart:
    // it has the form behind as soon as one is saved or cancelled.
    const findQuickCreate = (): number => {
        if (!Array.from(document.querySelectorAll(dialogs.quickCreate)).some(e => e.getClientRects().length > 0)) {
            quickCreate.isOpen = false;
            return 0;
        }

        try {
            const { entity } = (page.oss_FindXrm ?? (() => page.Xrm))().Page.data;
            const table = entity.getEntityName() as string;

            if (entity.getId()) {
                quickCreate.isOpen = false;
            }
            else if (!quickCreate.isOpen || quickCreate.behind && table !== quickCreate.behind) {
                Object.assign(quickCreate, { id: quickCreate.id + 1, table, behind: "", isOpen: true });
            }
            else if (table !== quickCreate.table) {
                quickCreate.behind = table;
            }
        }
        catch {
            // The page is just loading
        }

        return quickCreate.id;
    };

    /** The form which the client API has: the quick create form, or the one behind it */
    const pageKey = (): string => {
        const { entity } = (page.oss_FindXrm ?? (() => page.Xrm))().Page.data;
        const id = `${entity.getId() ?? ""}`.replace(/[{}]/g, "").toLowerCase();
        const quickCreateId = findQuickCreate();

        return `${entity.getEntityName()} ${id}${quickCreateId && !id && !quickCreate.behind ? ` quick ${quickCreateId}` : ""}`;
    };

    // Reading a form while it loads breaks it. Whoever enters something shows that it is there.
    let readyForm = "";

    const checkReady = () => {
        try {
            readyForm = readyForm && pageKey() === readyForm ? readyForm : "";
        }
        catch {
            readyForm = "";
        }

        return readyForm;
    };

    page.oss_form = (ready?: string) => {
        readyForm = ready ?? readyForm;
        return { key: pageKey(), isReady: !!checkReady() };
    };

    const quickCreateIdOf = (element?: Element | null): number => element?.closest(dialogs.quickCreate) ? findQuickCreate() : 0;

    page.oss_quickCreate = findQuickCreate;
    setInterval(() => { findQuickCreate(); checkReady(); }, 100);

    const pageNow = (): BrowserEvent["page"] => {
        try {
            const xrm = (page.oss_FindXrm ?? (() => page.Xrm))();
            const quickCreateId = findQuickCreate();
            const { pageType, entityName } = xrm.Utility.getPageContext()?.input ?? {};

            if (pageType === "entitylist" && !quickCreateId) {
                return { list: entityName };
            }

            const { entity } = xrm.Page.data;

            return quickCreateId || pageType === "entityrecord" ? {
                entity: entity.getEntityName(), id: entity.getId(), quickCreateId: entity.getId() || quickCreate.behind ? 0 : quickCreateId, form: checkReady() ? page.oss_describe() : undefined
            } : undefined;
        }
        catch {
            return undefined;
        }
    };

    const fieldAt = (event: Event) => {
        const element = (event.target as Element | null)?.closest?.("[data-control-name], [data-id*='.fieldControl'], [data-id$='-FieldSectionItemContainer']") as HTMLElement | null | undefined;
        const name = element?.getAttribute("data-control-name") ?? element?.getAttribute("data-id")?.split(/\.fieldControl|-FieldSectionItemContainer/)[0];

        return element && name ? { element, name } : undefined;
    };

    // Only what somebody does: scripts can focus a field while the form still loads
    const markReady = (event: Event) => {
        const at = fieldAt(event);

        try {
            // While a quick create form closes, the client API has the form behind it already
            if (at && !!quickCreateIdOf(at.element) === pageKey().includes("  quick ")) {
                readyForm = pageKey();
            }
        }
        catch {
            // The page is just loading
        }
    };

    const field = (event: Event) => {
        const at = fieldAt(event);

        if (at && !(event as PointerEvent).altKey) {
            const entity = (page.oss_FindXrm ?? (() => page.Xrm))()?.Page?.data?.entity;
            const quickCreateId = quickCreateIdOf(at.element);

            void page.oss_recorded({ kind: "field", name: at.name, page: { entity: entity?.getEntityName(), id: entity?.getId(), quickCreateId } });
        }
    };

    window.addEventListener("pointerdown", markReady, true);
    window.addEventListener("keydown", event => {
        markReady(event);

        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && !event.repeat && event.key.toLowerCase() === "s") {
            const focused = document.activeElement as HTMLElement | null;

            // What is being entered only counts once the field is left. Leaving a list closes it, so that has to wait for the user.
            if (focused?.matches("input:not([role='combobox']), textarea")) {
                focused.blur();
                focused.focus();
            }

            const now = pageNow();

            void page.oss_recorded({ kind: now?.quickCreateId ? "saveQuickCreate" : "button", name: "keyboard.Save", page: now });
        }
    }, true);

    // Alt and a click checks the value of a field, and must do nothing else on the page
    let checked: ReturnType<typeof fieldAt>;

    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
        window.addEventListener(type, event => {
            if (type === "pointerdown") {
                checked = (event as MouseEvent).altKey ? fieldAt(event) : undefined;
            }

            // The page can be drawn again meanwhile, so the click can be on something else
            const at = checked;

            if (!at) {
                return;
            }

            // What is being entered only counts once the field is left
            if (type === "pointerdown") {
                (document.activeElement as HTMLElement | null)?.blur();
            }

            event.preventDefault();
            event.stopImmediatePropagation();

            // There is no click if what was pressed is not there any more. If there is one, it follows at once.
            if (type === "pointerup") {
                setTimeout(() => { checked = undefined; }, 50);
                at.element.animate([{ outline: "3px solid #107c10" }, { outline: "3px solid transparent" }], 1200);
                void page.oss_recorded({ kind: "check", name: at.name, page: pageNow() });
            }
        }, true);
    }

    document.addEventListener("focusin", field, true);
    document.addEventListener("pointerdown", field, true);
    // Dialogs are no part of the form, so what is done there is only known from the events
    document.addEventListener("change", event => {
        const input = event.target as HTMLInputElement;

        if (!input.closest?.(dialogs.container) || input.type === "password") {
            return;
        }

        const name = input.getAttribute("aria-label") || input.labels?.[0]?.innerText.trim() || input.placeholder;
        const label = input.type === "file" ? input.files?.[0]?.name : /^(checkbox|radio)$/.test(input.type) ? `${input.checked}` : input instanceof HTMLSelectElement ? input.selectedOptions[0]?.text : input.value;

        if (name && label) {
            void page.oss_recorded({ kind: input.type === "file" ? "uploadInDialog" : "setInDialog", name, label });
        }
    }, true);
    document.addEventListener("click", event => {
        const target = event.target as Element | null;
        const dialog = target?.closest?.(dialogs.container);
        const clicked = target?.closest?.("button, a[href], [role='button'], [role='option'], [role='menuitem'], [role='tab']") as HTMLElement | null | undefined;

        if (target?.closest?.("[data-id='quickCreateSaveAndCloseBtn']")) {
            void page.oss_recorded({ kind: "saveQuickCreate", name: "", page: pageNow() });
            return;
        }

        if (dialog && clicked && dialog.contains(clicked)) {
            const name = clicked.getAttribute("aria-label") || clicked.innerText.trim().split("\n")[0];
            // Announcements only have an icon for closing them. They are not there in every run.
            const isAnnouncement = !Array.from(dialog.querySelectorAll("button")).some(b => b.innerText.trim());

            if (name && !isAnnouncement) {
                void page.oss_recorded({ kind: clicked.matches(dialogs.confirm) ? "confirm" : clicked.matches(dialogs.cancel) ? "cancel" : "inDialog", name, isLeaving: new RegExp(dialogs.unsaved, "i").test((dialog as HTMLElement).innerText), page: pageNow() });
            }

            return;
        }

        const button = (event.target as Element | null)?.closest?.("[data-id*='|']");

        if (button) {
            const now = pageNow();

            // Another form of the same kind has to load first
            if (/New/.test(button.getAttribute("data-id")!)) {
                readyForm = "";
            }

            void page.oss_recorded({ kind: "button", name: button.getAttribute("data-id"), page: now, label: button.getAttribute("aria-label") || (button as HTMLElement).innerText, subgrid: /SubGrid.*AddNew/.test(button.getAttribute("data-id")!) ? button.closest("[data-control-name]")?.getAttribute("data-control-name") ?? "" : undefined });
        }
        else {
            void page.oss_recorded({ kind: "other", name: target?.closest?.("[data-id='quickCreateCancelBtn'], [data-id='quickFormCloseBtn']") ? "cancel" : "", page: pageNow() });
        }
    }, true);
};

export interface RecorderOptions {
    /** [en] Language of the sentences: en or es. The names of fields are the ones the user sees. */
    language?: StepLanguage;
    /** Called for each new step */
    onStep?: (step: string) => void;
    /** [400] How often the page is looked at, in ms */
    interval?: number;
}

/**
 * Writes down in sentences what somebody does in the browser. It watches the form through the client API instead of recording clicks,
 * so the result does not depend on how D365 is built: what the user enters becomes a step, what scripts and business rules do in reaction becomes a check.
 *
 * @example
 * const recorder = new ScenarioRecorder(xrmTest);
 * await recorder.start();
 * // ... somebody uses the browser ...
 * console.log(await recorder.stop());
 */
export class ScenarioRecorder {
    readonly steps: Array<string> = [];

    private _last: PageSnapshot = {};
    /** What the user had in hand, and on which page */
    private _touches: Array<{ page: string; names: Array<string> }> = [];
    private _buttonAt = 0;
    /** The quick create form which is closing after a click on save */
    private _savingQuickCreate = { id: 0, since: 0 };
    /** The ones which close as somebody wants to save them */
    private readonly _savedQuickCreates = new Set<number>();
    /** The page behind the quick create form */
    private _behind?: PageSnapshot;
    /** When the last form for a new record was seen first, 0 if there was none */
    private _newSince = 0;
    /** Counts the clicks, as the page can have changed before they are recorded */
    private _clicks = 0;
    /** What was clicked or focused last on the form */
    private _lastField = "";
    /** The form on which somebody clicked "Save & Close" or "Save & New". It stays for a while, or for good if it can't be saved. */
    private _closing?: PageSnapshot;
    /** The last click on save, as the browser can be closed before its effect is seen */
    private _saveClick = { page: "", at: 0 };
    /** What somebody chose for the changes when another page was opened */
    private _leavingBy?: "save" | "saved" | "discard";
    private _formKey = "";
    private _loading = { key: "", since: 0 };
    /** Buttons which save and close the form, so that nobody knows the record they created */
    private readonly _leaving: Array<string> = [];
    private _timer?: NodeJS.Timeout;
    /** Looking at the page happens one after the other */
    private _queue: Promise<void> = Promise.resolve();
    private readonly _tables = new Map<string, [string, string]>();

    constructor(private readonly xrm: XrmUiTest, private readonly options: RecorderOptions = {}) { }

    start = async (): Promise<void> => {
        const { page } = this.xrm;

        for (const { logicalName, displayName, displayCollectionName } of await this.xrm.Metadata.getEntities()) {
            this._tables.set(logicalName, [displayName ?? logicalName, displayCollectionName ?? logicalName]);
        }

        await page.exposeFunction("oss_recorded", (event: BrowserEvent) => this.onEvent(event));
        const describe = `window.oss_describe = ${readForm.toString()}`;

        await page.addInitScript({ content: describe });
        await page.evaluate(describe);
        await page.addInitScript(listen, DIALOGS);
        await page.evaluate(listen, DIALOGS);

        // Where the recording starts is no step. A form has to be seen twice before it is read.
        for (let i = 0; i < 4 && !this._last.form && !this._last.list; i++) {
            this._last = await this.look() ?? {};
            await page.waitForTimeout(this.options.interval ?? 400);
        }

        const { form, isQuickCreate } = this._last;

        // But without the form for a new record, a replay would change whatever is open then
        if (form && !isQuickCreate && !cleanId(form.id)) {
            this._newSince = Date.now();
            this.add([SENTENCES[this.options.language === "es" ? "es" : "en"].create(this.tableName(form.entityName, false))]);
        }

        let isBusy = false;

        // Looking can take longer than the interval, and must not pile up
        this._timer = setInterval(() => {
            if (!isBusy) {
                isBusy = true;
                void this.poll().finally(() => { isBusy = false; });
            }
        }, this.options.interval ?? 400);
    };

    /** Stops watching and returns the scenario as Markdown */
    stop = async (): Promise<string> => {
        clearInterval(this._timer);
        await this.poll().catch(() => undefined);

        const { form, isQuickCreate } = this._last;

        if (this.xrm.page.isClosed() && pageOf(this._last) === this._saveClick.page && Date.now() - this._saveClick.at < 10_000) {
            if (isQuickCreate) {
                this.leaveQuickCreate();
            }
            else if (form?.isDirty) {
                this.add([SENTENCES[this.options.language === "es" ? "es" : "en"].save()]);
            }
        }

        return this.toMarkdown();
    };

    toMarkdown = (): string => {
        const isSpanish = this.options.language === "es";

        // Every replay creates the records again. This only deletes what the replay created itself, whatever it was that was recorded.
        const cleanup = this._newSince && this.steps.includes(SENTENCES[isSpanish ? "es" : "en"].save()) ? [isSpanish ? "Borrar todos los datos de prueba" : "Delete all test data"] : [];

        const buttons = [...new Set(this._leaving)].join(", ");
        const note = !buttons ? [] : [isSpanish
            ? `Atención: ${buttons} guarda y cierra el registro nuevo, así que la prueba no lo puede eliminar y cada ejecución deja uno. Usa "Guardar" para que lo elimine al terminar.`
            : `Note: ${buttons} saves and closes the new record, so the test can't delete it and every run leaves one. Use "Save" for deleting it at the end.`, ""];

        return [
            isSpanish ? "# Escenario grabado" : "# Recorded scenario", "", ...note, isSpanish ? "## Grabación" : "## Recording", ...this.steps.map(s => `- ${s}`),
            ...cleanup.length ? ["", isSpanish ? "### Limpieza" : "### Cleanup", ...cleanup.map(s => `- ${s}`)] : [], ""
        ].join("\n");
    };

    /**
     * Reading the fields of a form which is still loading makes D365 believe for good that it has none, for its own scripts as well.
     * So a form is only read once its fields are on the screen and it is the same one as the last time.
     */
    private isFormReady = async (quickCreateId: number): Promise<boolean> => {
        const { page } = this.xrm;

        await EnsureXrmGetter(page);

        const { key, isReady } = await page.evaluate(() => (window as any).oss_form() as { key: string; isReady: boolean });

        // While it closes, it is still there but the client API already has the form behind it. That one must not be taken for it.
        if (quickCreateId && (!key.includes("  quick ") || quickCreateId === this._savingQuickCreate.id && Date.now() - this._savingQuickCreate.since < 5000)) {
            return false;
        }

        if (isReady) {
            this._formKey = key;
            return true;
        }

        if (key !== this._loading.key) {
            this._loading = { key, since: Date.now() };
            return false;
        }

        const isShown = await page.evaluate(([root, isQuickCreate]) => Array.from(document.querySelectorAll("[data-control-name], [data-id*='.fieldControl']")).some(e => e.getClientRects().length > 0 && !!e.closest(root as string) === isQuickCreate), [D365Selectors.QuickCreate.root, !!quickCreateId] as [string, boolean]);

        // The first tab can be one without fields
        if (!isShown && Date.now() - this._loading.since < 5000) {
            return false;
        }

        this._formKey = key;
        return (await page.evaluate(key => (window as any).oss_form(key) as { isReady: boolean }, key)).isReady;
    };

    private look = async (): Promise<PageSnapshot | undefined> => {
        try {
            const findQuickCreate = () => this.xrm.page.evaluate(() => (window as any).oss_quickCreate() as number);
            // It can close while the form is read
            const quickCreateId = await findQuickCreate();
            const list = quickCreateId ? undefined : await this.xrm.Grid.getEntityName();

            if (list) {
                this._formKey = "";
                return { list };
            }

            if (!await this.isFormReady(quickCreateId)) {
                return undefined;
            }

            const form = await this.xrm.Form.describe();

            // If it opened or closed meanwhile, nobody knows which form this is
            // While it closes it is still there, but the form is the one behind it
            return quickCreateId === await findQuickCreate() && keyOf(form.entityName, form.id, quickCreateId) === this._formKey ? { form, isQuickCreate: !!quickCreateId, quickCreateId } : undefined;
        }
        catch {
            // The page is just loading
            return undefined;
        }
    };

    private onEvent = (event: BrowserEvent) => {
        const words = SENTENCES[this.options.language === "es" ? "es" : "en"];
        const { kind, name, label = "", subgrid } = event;
        const lastField = this._lastField;

        if (kind === "field") {
            this._touches.push({ page: pageKey(event.page ?? {}), names: [attributeOf(name), name] });
            this._lastField = name;
        }
        else if (kind === "saveQuickCreate") {
            this.afterClick(event, () => {
                const id = event.page?.quickCreateId ?? 0;

                this._savedQuickCreates.add(id);
                this._savingQuickCreate = { id, since: Date.now() };
                this._saveClick = { page: pageKey(event.page ?? {}), at: Date.now() };
            });
        }
        else if (kind === "check") {
            this.afterClick(event, () => {
                // Never the value of another form, if this one could not be read yet
                const form = pageKey(event.page ?? {}) === pageOf(this._last) ? this._last.form : undefined;
                const attribute = form?.attributes.find(a => a.name === name || a.controls.includes(name)) ?? form?.attributes.find(a => a.name === attributeOf(name));

                if (form && attribute) {
                    const field = nameOf(form, attribute.name);

                    this.add([isEmptyValue(attribute.value) ? words.isEmpty(field) : words.is(field, valueOf(attribute))]);
                }
            });
        }
        // The page which comes next is an effect of this click, and not of a button or dialog before
        else if (kind === "other" || kind === "button" && NEW_RECORD.test(name)) {
            this.afterClick(event, () => {
                this._buttonAt = 0;

                if (name === "cancel") {
                    this._savingQuickCreate = { id: 0, since: 0 };
                    this._savedQuickCreates.delete(event.page?.quickCreateId ?? 0);
                }
            });
        }
        // Opening another page discards the changes in a replay too. If they were saved, that has to be a step.
        else if (event.isLeaving && (kind === "confirm" || kind === "cancel")) {
            this.afterClick(event, () => {
                this._buttonAt = 0;

                if (this._last.isQuickCreate) {
                    this._savedQuickCreates[kind === "confirm" ? "add" : "delete"](this._last.quickCreateId ?? 0);
                }
                else {
                    this._leavingBy = kind === "confirm" ? "save" : "discard";
                }
            });
        }
        else if (kind !== "button") {
            this.afterClick(event, () => {
                this._buttonAt = Date.now();
                this.add([words[kind](...[name, label].map(text => quote(text.replace(/\s*\n\s*/g, " ").trim())))]);
            });
        }
        else {
            this.afterClick(event, () => {
                // Its effect is recorded as a sentence of its own
                if (OWN_SENTENCE.test(name)) {
                    this._saveClick = { page: pageOf(this._last), at: Date.now() };
                    return;
                }

                const { form } = this._last;
                const subgrids = form?.controls.filter(c => c.type === "subgrid") ?? [];
                const target = subgrid === undefined ? undefined : subgrids.find(c => c.name === (subgrid || lastField));
                const text = quote((label || name).trim().split("\n")[0].replace(/\s*\([^)]*\)\s*$/, "").trim());

                this._buttonAt = Date.now();
                this.add([target ? words.newRow(quote(target.label && subgrids.filter(c => c.label === target.label).length === 1 ? target.label : target.name)) : words.button(text)]);

                if (/SaveAnd(Close|New)|SaveAndClosePrimary/i.test(name) && form) {
                    if (!cleanId(form.id)) {
                        this._leaving.push(text);
                    }

                    this._closing = this._last;
                    this.goTo({});
                }
            });
        }
    };

    /** The page as it was in the moment of the click comes first, then what the click means. Looks which are under way would see its effects too early. */
    private afterClick = ({ kind, page, isLeaving }: BrowserEvent, record: () => void) => {
        const found = this.load(page);

        this._clicks++;
        this._queue = this._queue.then(async () => {
            const now: PageSnapshot | undefined = page?.list ? { list: page.list } : page?.form ? { form: page.form, isQuickCreate: !!page.quickCreateId, quickCreateId: page.quickCreateId } : undefined;

            this._saveClick.page = "";

            // The form asks something before it is saved and closed
            if (this._closing && /confirm|cancel|dialog/i.test(kind) && !isLeaving && (!now || this.isStillClosing(now))) {
                record();
                return;
            }

            // It could not be saved, so everything goes on where it was
            if (this._closing && now && this.isStillClosing(now)) {
                this._last = this._closing;
            }

            this._closing = undefined;

            if (!page?.list && !(now && isCreation(this._last, now, this.touchedOn(this._last)))) {
                await this.catchUp(page, found);
            }

            if (now) {
                this.see(now);
            }

            record();
        });
    };

    /** Another page opens after somebody was asked about the changes of the form. The form can still be there for a moment. */
    private leave = (now: PageSnapshot) => {
        const { form } = this._last;
        const isThere = !now.list && now.form?.entityName === form?.entityName
            && (cleanId(now.form?.id) === cleanId(form?.id) ? !!cleanId(form?.id) || now.form?.isDirty === form?.isDirty : isCreation(this._last, now, this.touchedOn(this._last)));

        if (isThere) {
            if (!form?.isDirty || now.form?.isDirty) {
                return;
            }

            // Then it is seen as any other save
            if (this._leavingBy !== "discard") {
                this._leavingBy = "saved";
                return;
            }

            // The same record was opened again, which discards the changes in a replay as well
        }

        if (this._leavingBy === "save" && form) {
            this.add([SENTENCES[this.options.language === "es" ? "es" : "en"].save()]);
        }

        this._leavingBy = undefined;
        this.goTo({});
    };

    /** Name and age of the record on which somebody clicked. It is asked for at once, as the click can delete it. */
    private load = async (page: BrowserEvent["page"]): Promise<{ name?: string; createdon?: string }> => {
        const { entity, id } = page ?? {};

        if (!entity || !id || cleanId(this._last.form?.id) === cleanId(id)) {
            return {};
        }

        try {
            const { primaryNameAttribute: column } = await this.xrm.Metadata.resolveEntity(entity);
            const { createdon, [column ?? ""]: name } = await this.xrm.WebApi.retrieveRecord(entity, cleanId(id), `?$select=${[column, "createdon"].filter(Boolean).join()}`) as Record<string, string | undefined>;

            return { name, createdon };
        }
        catch {
            return {};
        }
    };

    /** Records which page was open when somebody clicked, if it was not seen yet. Otherwise the click would happen on the page before. */
    private catchUp = async (page: BrowserEvent["page"], record: ReturnType<ScenarioRecorder["load"]>) => {
        // What happens in a quick create form is seen before it closes
        if (!page || page.quickCreateId) {
            return;
        }

        if (this._last.isQuickCreate) {
            this.leaveQuickCreate();
        }

        const words = SENTENCES[this.options.language === "es" ? "es" : "en"];
        const { list, form } = this._last;
        const id = cleanId(page.id);

        if (!list && form?.entityName === page.entity && cleanId(form?.id) === id) {
            return;
        }

        if (this._leavingBy === "save" && form) {
            this.add([words.save()]);
        }

        this._leavingBy = undefined;

        const table = page.entity!;
        const { name, createdon } = await record;
        // The new record which was open before can have been saved meanwhile. If nobody knows, the steps have to go on with the one which the replay creates itself.
        const isSaved = !!id && !list && form?.entityName === table && !cleanId(form.id) && (!createdon || new Date(createdon).getTime() >= this._newSince - 2000);

        this._newSince = id ? this._newSince : Date.now();
        // The button before opened it
        const isEffect = !isSaved && this.isAfterButton();

        this.add(isEffect ? [] : [isSaved ? words.save() : id ? words.open(this.tableName(table, false), quote(name ?? id)) : words.create(this.tableName(table, false))]);

        const opened: PageSnapshot = { form: { entityName: table, id, formType: 2, isDirty: false, attributes: [], controls: [], tabs: [] } };

        if (isSaved) {
            this.moveTouches(opened);
        }

        this.goTo(opened);
    };

    private isStillClosing = (now: PageSnapshot) => !!this._closing && !!now.form?.isDirty && pageOf(now) === pageOf(this._closing);

    private isAfterButton = () => Date.now() - this._buttonAt < 10_000;

    private leaveQuickCreate = () => {
        const { save, cancelQuickCreate } = SENTENCES[this.options.language === "es" ? "es" : "en"];

        this.add([this._savedQuickCreates.has(this._last.quickCreateId ?? 0) ? save() : cancelQuickCreate()]);
        // Another page can have been opened instead of going back to the one behind it
        this.goTo(this._behind ?? {});
    };

    /** What was in hand on a page counts until somebody leaves it. A quick create form does not leave the page behind it. */
    private goTo = (page: PageSnapshot) => {
        const left = pageOf(this._last);

        if (left !== pageOf(page) && !page.isQuickCreate) {
            this._touches = this._touches.filter(t => t.page !== left);
        }

        this._last = page;
    };

    /** A new record gets its id when it is saved, and stays the same page */
    private moveTouches = (page: PageSnapshot) => {
        const before = pageOf(this._last);

        this._touches.filter(t => t.page === before).forEach(t => { t.page = pageOf(page); });
    };

    private touchedOn = (page: PageSnapshot): ReadonlySet<string> => new Set(this._touches.filter(t => t.page === pageOf(page)).flatMap(t => t.names));

    private tableName = (name: string, plural: boolean) => {
        const label = this._tables.get(name)?.[plural ? 1 : 0] ?? name;

        return /\s/.test(label) ? quote(label) : label.toLowerCase();
    };

    private add = (steps: Array<string>) => {
        for (const step of steps) {
            this.steps.push(step);
            this.options.onStep?.(step);
        }
    };

    private poll = (): Promise<void> => {
        const { _clicks: before } = this;

        this._queue = this._queue.then(async () => {
            const now = await this.look();

            // What was seen can be an effect of the click, which has to be recorded first
            if (before !== this._clicks) {
                return;
            }

            // A form which is loading has no attributes yet
            if (now && (now.list || now.form?.attributes.length) && !this.isStillClosing(now)) {
                this._closing = undefined;
                this.see(now);
            }
        });

        return this._queue;
    };

    /** Writes down what is different from what was seen last */
    private see = (now: PageSnapshot) => {
        // The save was successful. What is changed later is not saved.
        if (!now.isQuickCreate && (pageOf(now) !== this._saveClick.page || !now.form?.isDirty)) {
            this._saveClick.page = "";
        }

        if (this._leavingBy) {
            this.leave(now);
        }

        if (now.form && !cleanId(now.form.id) && pageOf(now) !== pageOf(this._last)) {
            this._newSince = Date.now();
        }

        // The next one can open before anybody saw that the last one is gone
        if (this._last.isQuickCreate && pageOf(now) !== pageOf(this._last)) {
            this.leaveQuickCreate();
        }

        if (now.isQuickCreate && !this._last.isQuickCreate) {
            this._behind = this._last;
        }

        if (isCreation(this._last, now, this.touchedOn(this._last))) {
            this.moveTouches(now);
        }

        this.add(describeChanges(this._last, now, {
            language: this.options.language,
            touched: this.touchedOn(now),
            afterButton: this.isAfterButton(),
            tableName: this.tableName
        }));

        this.goTo(now);
    };
}
