import type { FormAttributeInfo, FormControlInfo, FormDescription } from "../xrm/Form";
import type { XrmUiTest } from "../xrm/XrmUITest";
import type { StepLanguage } from "./types";
import { displayValue, isEmptyValue } from "./values";

/** What the user sees at one moment */
export interface PageSnapshot {
    form?: FormDescription;
    /** Logical name of the table, if a list is open */
    list?: string;
}

type Words = Record<"set" | "clear" | "is" | "isEmpty" | "create" | "open" | "list" | "save" | "tab" | "button" | "visible" | "hidden" | "required" | "optional" | "locked" | "editable", (...args: Array<string>) => string>;

const SENTENCES: Record<"en" | "es", Words> = {
    en: {
        set: (field, value) => `Set ${field} to ${value}`, clear: field => `Clear ${field}`, is: (field, value) => `${field} is ${value}`, isEmpty: field => `${field} is empty`,
        create: table => `Create a new ${table}`, open: (table, name) => `Open the ${table} ${name}`, list: table => `Open the list of ${table}`, save: () => "Save", tab: tab => `Open the tab ${tab}`, button: button => `Click the button ${button}`,
        visible: field => `${field} is visible`, hidden: field => `${field} is hidden`, required: field => `${field} is required`, optional: field => `${field} is optional`, locked: field => `${field} is locked`, editable: field => `${field} is editable`
    },
    es: {
        set: (field, value) => `Establecer ${field} a ${value}`, clear: field => `Vaciar ${field}`, is: (field, value) => `${field} es ${value}`, isEmpty: field => `${field} está vacío`,
        create: table => `Crear un nuevo ${table}`, open: (table, name) => `Abrir el ${table} ${name}`, list: table => `Abrir la lista de ${table}`, save: () => "Guardar", tab: tab => `Abrir la pestaña ${tab}`, button: button => `Pulsar el botón ${button}`,
        visible: field => `${field} es visible`, hidden: field => `${field} está oculto`, required: field => `${field} es obligatorio`, optional: field => `${field} es opcional`, locked: field => `${field} está bloqueado`, editable: field => `${field} es editable`
    }
};

const quote = (text: string) => text.includes("\"") ? `“${text}”` : `"${text}"`;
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

    if (after.list) {
        return after.list !== before.list && !afterButton ? [words.list(tableName(after.list, true))] : [];
    }

    if (!is) {
        return [];
    }

    const wasSaved = !!was && was.entityName === is.entityName && !cleanId(was.id) && !!cleanId(is.id);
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
    if (was.isDirty && !is.isDirty) {
        steps.push(words.save());
    }

    return steps;
};

interface BrowserEvent {
    kind: "field" | "button";
    name: string;
    label?: string;
}

/** Commands whose effect is recorded as a sentence of its own */
const OWN_SENTENCE = /\.(Save|SavePrimary|NewRecord|NewRecordFromGrid)$/;

const listen = () => {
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
    document.addEventListener("click", event => {
        const button = (event.target as Element | null)?.closest?.("[data-id*='|']");

        if (button) {
            void page.oss_recorded({ kind: "button", name: button.getAttribute("data-id"), label: button.getAttribute("aria-label") || (button as HTMLElement).innerText });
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
        await page.addInitScript(listen);
        await page.evaluate(listen);

        this._last = await this.look() ?? {};
        this._timer = setInterval(() => void this.poll(), this.options.interval ?? 400);
    };

    /** Stops watching and returns the scenario as Markdown */
    stop = async (): Promise<string> => {
        clearInterval(this._timer);
        await this.poll().catch(() => undefined);

        return this.toMarkdown();
    };

    toMarkdown = (): string => {
        const isSpanish = this.options.language === "es";

        return [isSpanish ? "# Escenario grabado" : "# Recorded scenario", "", isSpanish ? "## Grabación" : "## Recording", ...this.steps.map(s => `- ${s}`), ""].join("\n");
    };

    private look = async (): Promise<PageSnapshot | undefined> => {
        try {
            const list = await this.xrm.Grid.getEntityName();

            return list ? { list } : { form: await this.xrm.Form.describe() };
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
        }
        else if (!OWN_SENTENCE.test(event.name)) {
            // What was entered before comes first
            void this.poll().then(() => {
                this._buttonAt = Date.now();
                this.add([SENTENCES[this.options.language === "es" ? "es" : "en"].button(quote((event.label || event.name).trim().split("\n")[0].replace(/\s*\([^)]*\)\s*$/, "").trim()))]);
            });
        }
    };

    private add = (steps: Array<string>) => {
        for (const step of steps) {
            this.steps.push(step);
            this.options.onStep?.(step);
        }
    };

    private poll = (): Promise<void> => {
        this._queue = this._queue.then(async () => {
            const now = await this.look();

            // A form which is loading has no attributes yet
            if (!now || (!now.list && !now.form?.attributes.length)) {
                return;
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

            if (now.list !== this._last.list || now.form?.entityName !== this._last.form?.entityName) {
                this._touched.clear();
            }

            this._last = now;
        });

        return this._queue;
    };
}
