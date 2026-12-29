import { D365Selectors } from "../domain/D365Selectors";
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

const quote = quoteText;
const cleanId = (id?: string) => (id ?? "").replace(/[{}]/g, "").toLowerCase();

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

    return attribute.type === "datetime" && attribute.format === "date" ? text.slice(0, 10) : text;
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

    if (after.isQuickCreate && is && !before.isQuickCreate) {
        // Steps which come too early would change the form behind it
        return [(afterButton ? words.quickCreateOpen : words.quickCreate)(tableName(is.entityName, false))];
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
            return [];
        }

        // The primary name is the title of the record, which describe does not mark. The first text of the form is it in practice.
        const title = is.attributes.find(a => ["name", "fullname", "subject", "title"].includes(a.name) && !isEmptyValue(a.value))
            ?? is.attributes.find(a => a.type === "string" && !isEmptyValue(a.value));

        return cleanId(is.id) ? [words.open(tableName(is.entityName, false), quote(`${title?.value as string | undefined ?? is.id}`))] : [words.create(tableName(is.entityName, false))];
    }

    const checks: Array<string> = [];

    for (const attribute of is.attributes) {
        const previous = was.attributes.find(a => a.name === attribute.name);

        if (!previous) {
            continue;
        }

        const name = nameOf(is, attribute.name);
        const [old, now] = [stateOf(was, previous), stateOf(is, attribute)];

        if (JSON.stringify(previous.value ?? null) !== JSON.stringify(attribute.value ?? null)) {
            const isEmpty = isEmptyValue(attribute.value);

            // Controls can have a name of their own, e.g. if a column is on the form twice
            if ([attribute.name, ...attribute.controls].some(n => touched.has(n))) {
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
    kind: "field" | "button" | "other" | "saveQuickCreate" | "confirm" | "cancel" | "inDialog" | "setInDialog" | "uploadInDialog";
    name: string;
    label?: string;
    /** For adding records to a subgrid: its name, or "" if the button is in a menu outside of it */
    subgrid?: string;
    /** The dialog asks what to do with the changes before another page opens */
    isLeaving?: boolean;
}

/** Commands whose effect is recorded as a sentence of its own */
const OWN_SENTENCE = /\.(Save|SavePrimary|NewRecord|NewRecordFromGrid)$/;

const DIALOGS = { container: D365Selectors.PopUp.container, confirm: `${D365Selectors.PopUp.confirm}, ${D365Selectors.PopUp.ok}`, cancel: `${D365Selectors.PopUp.cancel}, ${D365Selectors.SetStateDialog.cancel}`, unsaved: "unsaved changes|cambios (?:sin guardar|no guardados)|nicht gespeicherte|non enregistr|n[ãa]o salvas" };

const listen = (dialogs: typeof DIALOGS) => {
    const page = window as any;

    if (page.oss_isRecording) {
        return;
    }

    page.oss_isRecording = true;

    const field = (event: Event) => {
        const element = (event.target as Element | null)?.closest?.("[data-control-name], [data-id*='.fieldControl'], [data-id$='-FieldSectionItemContainer']");
        const name = element?.getAttribute("data-control-name") ?? element?.getAttribute("data-id")?.split(/\.fieldControl|-FieldSectionItemContainer/)[0];

        if (name) {
            void page.oss_recorded({ kind: "field", name });
        }
    };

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
            void page.oss_recorded({ kind: "saveQuickCreate", name: "" });
            return;
        }

        if (dialog && clicked && dialog.contains(clicked)) {
            const name = clicked.getAttribute("aria-label") || clicked.innerText.trim().split("\n")[0];
            // Announcements only have an icon for closing them. They are not there in every run.
            const isAnnouncement = !Array.from(dialog.querySelectorAll("button")).some(b => b.innerText.trim());

            if (name && !isAnnouncement) {
                void page.oss_recorded({ kind: clicked.matches(dialogs.confirm) ? "confirm" : clicked.matches(dialogs.cancel) ? "cancel" : "inDialog", name, isLeaving: new RegExp(dialogs.unsaved, "i").test((dialog as HTMLElement).innerText) });
            }

            return;
        }

        const button = (event.target as Element | null)?.closest?.("[data-id*='|']");

        if (button) {
            void page.oss_recorded({ kind: "button", name: button.getAttribute("data-id"), label: button.getAttribute("aria-label") || (button as HTMLElement).innerText, subgrid: /SubGrid.*AddNew/.test(button.getAttribute("data-id")!) ? button.closest("[data-control-name]")?.getAttribute("data-control-name") ?? "" : undefined });
        }
        else {
            void page.oss_recorded({ kind: "other", name: target?.closest?.("[data-id='quickCreateCancelBtn'], [data-id='quickFormCloseBtn']") ? "cancel" : "" });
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
    private readonly _touched = new Set<string>();
    private _buttonAt = 0;
    private _quickSaveAt = 0;
    /** Whether the quick create form closes as somebody wants to save it */
    private _isQuickSave = false;
    /** The page behind the quick create form */
    private _behind?: { page: PageSnapshot; touched: Array<string> };
    /** Whether there was a form for a new record */
    private _wasNew = false;
    /** Counts what was done in dialogs, as the page can have changed before it is recorded */
    private _dialogEvents = 0;
    /** What was clicked or focused last on the form */
    private _lastField = "";
    /** What somebody chose for the changes when another page was opened */
    private _leavingBy?: "save" | "discard";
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
        await page.addInitScript(listen, DIALOGS);
        await page.evaluate(listen, DIALOGS);

        // Where the recording starts is no step. A form has to be seen twice before it is read.
        for (let i = 0; i < 4 && !this._last.form && !this._last.list; i++) {
            this._last = await this.look() ?? {};
            await page.waitForTimeout(this.options.interval ?? 400);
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

        return this.toMarkdown();
    };

    toMarkdown = (): string => {
        const isSpanish = this.options.language === "es";

        // Every replay creates the records again. This only deletes what the replay created itself, whatever it was that was recorded.
        const cleanup = this._wasNew && this.steps.includes(SENTENCES[isSpanish ? "es" : "en"].save()) ? [isSpanish ? "Borrar todos los datos de prueba" : "Delete all test data"] : [];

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
    private isFormReady = async (isQuickCreate: boolean): Promise<boolean> => {
        const { page } = this.xrm;

        await EnsureXrmGetter(page);

        const key = await page.evaluate(() => {
            const { entity } = window.oss_FindXrm().Page.data;

            return `${entity.getEntityName()} ${entity.getId()}`;
        }) + (isQuickCreate ? " quick" : "");

        // While it closes, it is still there but the client API already has the form behind it. That one must not be taken for it.
        if (isQuickCreate && (!key.endsWith("  quick") || Date.now() - this._quickSaveAt < 5000)) {
            return false;
        }

        if (key === this._formKey) {
            return true;
        }

        if (key !== this._loading.key) {
            this._loading = { key, since: Date.now() };
            return false;
        }

        const isShown = await page.evaluate(([root, isQuickCreate]) => Array.from(document.querySelectorAll("[data-control-name], [data-id*='.fieldControl']")).some(e => e.getClientRects().length > 0 && !!e.closest(root as string) === isQuickCreate), [D365Selectors.QuickCreate.root, isQuickCreate] as [string, boolean]);

        // The first tab can be one without fields
        if ((!isShown || isQuickCreate && this._last.isQuickCreate) && Date.now() - this._loading.since < 5000) {
            return false;
        }

        this._formKey = key;
        return true;
    };

    private look = async (): Promise<PageSnapshot | undefined> => {
        try {
            const hasQuickCreate = async () => await this.xrm.page.locator(D365Selectors.QuickCreate.root).filter({ visible: true }).count() > 0;
            // It can close while the form is read
            const wasQuickCreate = await hasQuickCreate();
            const list = wasQuickCreate ? undefined : await this.xrm.Grid.getEntityName();

            if (list) {
                this._formKey = "";
                return { list };
            }


            if (!await this.isFormReady(wasQuickCreate)) {
                return undefined;
            }

            const form = await this.xrm.Form.describe();

            // If it opened or closed meanwhile, nobody knows which form this is
            return wasQuickCreate === await hasQuickCreate() ? { form, isQuickCreate: wasQuickCreate } : undefined;
        }
        catch {
            // The page is just loading
            return undefined;
        }
    };

    private onEvent = (event: BrowserEvent) => {
        if (event.kind === "field") {
            this._touched.add(event.name.replace(/^(header_|footer_|.*_compositionLinkControl_)/, "").replace(/\d+$/, ""));
            this._touched.add(event.name);
            this._lastField = event.name;
        }
        else if (event.kind === "saveQuickCreate") {
            this._quickSaveAt = 0;
            this._isQuickSave = true;
            void this.poll().then(() => { this._quickSaveAt = Date.now(); });
        }
        // The page which comes next is not an effect of the button before
        else if (event.kind === "other") {
            this._buttonAt = 0;

            if (event.name === "cancel") {
                this._quickSaveAt = 0;
                this._isQuickSave = false;
            }
        }
        // Opening another page discards the changes in a replay too. If they were saved, that has to be a step.
        else if (event.isLeaving && (event.kind === "confirm" || event.kind === "cancel")) {
            this._buttonAt = 0;

            if (this._last.isQuickCreate) {
                this._isQuickSave = event.kind === "confirm";
            }
            else {
                this._leavingBy = event.kind === "confirm" ? "save" : "discard";
            }
        }
        else if (event.kind !== "button") {
            const { kind, name, label = "" } = event;

            this._dialogEvents++;

            // Without looking at the page, as the dialog can have changed it already. That belongs behind this step.
            this._queue = this._queue.then(() => {
                this._buttonAt = Date.now();
                this.add([SENTENCES[this.options.language === "es" ? "es" : "en"][kind](quote(name.trim()), quote(label.replace(/\s*\n\s*/g, " ").trim()))]);
            });
        }
        else if (!OWN_SENTENCE.test(event.name)) {
            const subgrids = this._last.form?.controls.filter(c => c.type === "subgrid") ?? [];
            const subgrid = event.subgrid === undefined ? undefined : subgrids.find(c => c.name === (event.subgrid || this._lastField));

            // What was entered before comes first
            void this.poll(true).then(() => {
                const label = quote((event.label || event.name).trim().split("\n")[0].replace(/\s*\([^)]*\)\s*$/, "").trim());

                const { button, newRow } = SENTENCES[this.options.language === "es" ? "es" : "en"];

                this._buttonAt = Date.now();
                this.add([subgrid ? newRow(quote(subgrid.label && subgrids.filter(c => c.label === subgrid.label).length === 1 ? subgrid.label : subgrid.name)) : button(label)]);

                if (/SaveAnd(Close|New)|SaveAndClosePrimary/i.test(event.name) && this._last.form && !cleanId(this._last.form.id)) {
                    this._leaving.push(label);
                }
            });
        }
    };

    /** Another page opens after somebody was asked about the changes of the form. The form can still be there for a moment. */
    private leave = (now: PageSnapshot) => {
        const { form } = this._last;
        const isThere = !now.list && now.form?.entityName === form?.entityName
            && (cleanId(now.form?.id) === cleanId(form?.id) ? !!cleanId(form?.id) || now.form?.isDirty === form?.isDirty : isCreation(this._last, now, this._touched));

        if (isThere) {
            // Then it is seen as any other save
            if (form?.isDirty && !now.form?.isDirty) {
                this._leavingBy = "discard";
            }

            return;
        }

        if (this._leavingBy === "save" && form) {
            this.add([SENTENCES[this.options.language === "es" ? "es" : "en"].save()]);
        }

        this._leavingBy = undefined;
        this._touched.clear();
        this._last = {};
    };

    private add = (steps: Array<string>) => {
        for (const step of steps) {
            this.steps.push(step);
            this.options.onStep?.(step);
        }
    };

    /** @param isBeforeClick The effect of the click can be there already. Then it is left for the next time, as the click has to be recorded first. */
    private poll = (isBeforeClick = false): Promise<void> => {
        this._queue = this._queue.then(async () => {
            const { _dialogEvents: before } = this;
            const now = await this.look();

            // What was seen can be an effect of the dialog, which has to be recorded first
            if (before !== this._dialogEvents) {
                return;
            }

            // A form which is loading has no attributes yet
            if (!now || (!now.list && !now.form?.attributes.length)) {
                return;
            }

            const pageOf = ({ list, form, isQuickCreate }: PageSnapshot) => [list, form?.entityName, cleanId(form?.id), !!isQuickCreate].join();

            if (isBeforeClick && pageOf(now) !== pageOf(this._last)) {
                return;
            }

            if (this._leavingBy) {
                this.leave(now);
            }

            const { save, cancelQuickCreate } = SENTENCES[this.options.language === "es" ? "es" : "en"];

            this._wasNew ||= !!now.form && !cleanId(now.form.id);

            if (now.isQuickCreate && !this._last.isQuickCreate) {
                this._behind = { page: this._last, touched: [...this._touched] };
                this._isQuickSave = false;
                this._quickSaveAt = 0;
            }
            else if (this._last.isQuickCreate && !now.isQuickCreate) {
                this.add([this._isQuickSave ? save() : cancelQuickCreate()]);
                // Another page can have been opened instead of going back to the one behind it
                this._touched.clear();
                this._behind?.touched.forEach(name => this._touched.add(name));
                this._last = this._behind?.page ?? now;
            }

            this.add(describeChanges(this._last, now, {
                language: this.options.language,
                touched: this._touched,
                afterButton: Date.now() - this._buttonAt < 10_000,
                tableName: (name, plural) => {
                    const label = this._tables.get(name)?.[plural ? 1 : 0] ?? name;

                    return /\s/.test(label) ? quote(label) : label.toLowerCase();
                }
            }));

            if (now.list !== this._last.list || now.form?.entityName !== this._last.form?.entityName || cleanId(now.form?.id) !== cleanId(this._last.form?.id) && !isCreation(this._last, now, this._touched)) {
                this._touched.clear();
            }

            this._last = now;
        });

        return this._queue;
    };
}
