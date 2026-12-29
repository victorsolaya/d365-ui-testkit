import type { FormAttributeInfo, FormControlInfo, FormDescription, FormTabInfo } from "../xrm/Form";
import { foldLabel, suggest } from "../utils/Text";

const QUOTE_HINT = "Tip: put names in quotes if they contain words like \"to\", \"is\", \"en\" or \"es\".";

const didYouMean = (wanted: string, candidates: Array<string>) => {
    const hints = suggest(wanted, [...new Set(candidates.filter(Boolean))]);

    return hints.length ? ` Did you mean: ${hints.map(h => `"${h}"`).join(", ")}?` : "";
};

const unique = <T>(items: Array<T>): Array<T> => [...new Set(items)];

const isTranslation = (item: { translations?: Array<string> } | undefined, wanted: string) => !!item?.translations?.some(t => foldLabel(t) === wanted);

/** Tabs and sections have no translations, their schema name works in every language */
const nameAndLabel = (item: { name: string; label: string }) => item.label && item.label !== item.name ? `"${item.label}" (${item.name})` : `"${item.name}"`;

export interface FieldReference {
    attribute: FormAttributeInfo;
    /** All controls of the attribute, the visible ones first */
    controls: Array<FormControlInfo>;
    /** How the field is called on the form */
    label: string;
}

const toFieldReference = (form: FormDescription, attribute: FormAttributeInfo): FieldReference => {
    const controls = form.controls
        .filter(c => c.attribute === attribute.name)
        .sort((a, b) => Number(b.visible) - Number(a.visible));

    return { attribute, controls, label: controls.find(c => c.label)?.label ?? attribute.name };
};

/**
 * Finds a field of the form by its label, its logical name or the name of one of its controls. Labels of other languages only count if no label of the form matches.
 */
export const resolveField = (form: FormDescription, name: string): FieldReference => {
    const wanted = foldLabel(name);
    const lower = name.trim().toLowerCase();

    const byLogicalName = form.attributes.find(a => a.name.toLowerCase() === lower);

    if (byLogicalName) {
        return toFieldReference(form, byLogicalName);
    }

    const byControlName = form.controls.find(c => c.attribute && c.name.toLowerCase() === lower);

    if (byControlName) {
        return toFieldReference(form, form.attributes.find(a => a.name === byControlName.attribute)!);
    }

    let byLabel = form.controls.filter(c => c.attribute && foldLabel(c.label) === wanted);

    if (!byLabel.length) {
        const translated = new Set(form.attributes.filter(a => isTranslation(a, wanted)).map(a => a.name));

        byLabel = form.controls.filter(c => c.attribute && translated.has(c.attribute));
    }

    let attributeNames = unique(byLabel.map(c => c.attribute!));

    // The same label can exist several times, e.g. in the header and in a hidden tab. Prefer what the user can see.
    if (attributeNames.length > 1) {
        const visible = unique(byLabel.filter(c => c.visible).map(c => c.attribute!));

        attributeNames = visible.length ? visible : attributeNames;
    }

    // Phone on the first tab and "do not phone" on another one have the same label in every new environment. The open tab is the one the user sees.
    if (attributeNames.length > 1) {
        const open = new Set(form.tabs.filter(t => t.expanded).map(t => t.name));
        const shown = unique(byLabel.filter(c => c.visible && (!c.tab || open.has(c.tab))).map(c => c.attribute!));

        attributeNames = shown.length ? shown : attributeNames;
    }

    if (attributeNames.length === 1) {
        return toFieldReference(form, form.attributes.find(a => a.name === attributeNames[0])!);
    }

    if (attributeNames.length > 1) {
        throw new Error(`There are ${attributeNames.length} fields labeled "${name}" on the form. Open the tab of the one you mean first, or use its logical name: ${attributeNames.map(a => {
            const { tabLabel, sectionLabel } = byLabel.find(c => c.attribute === a)!;
            const place = [tabLabel, sectionLabel].filter(Boolean).join(" › ");

            return place ? `${a} (${place})` : a;
        }).join(", ")}`);
    }

    if (!form.attributes.length) {
        throw new Error(`Field "${name}" can't be found, as no form is open. Open a record or a create form first.`);
    }

    const candidates = [...form.controls.filter(c => c.attribute).map(c => c.label), ...form.attributes.map(a => a.name)];

    throw new Error(`Field "${name}" was not found on the ${form.entityName} form, neither by label nor by logical name.${didYouMean(name, candidates)} ${QUOTE_HINT}`);
};

export const resolveTab = (form: FormDescription, name: string): FormTabInfo => {
    const wanted = foldLabel(name);
    const lower = name.trim().toLowerCase();

    const byName = form.tabs.find(t => t.name.toLowerCase() === lower);

    if (byName) {
        return byName;
    }

    const byLabel = form.tabs.filter(t => foldLabel(t.label) === wanted);

    if (byLabel.length === 1) {
        return byLabel[0];
    }

    if (byLabel.length > 1) {
        throw new Error(`There are ${byLabel.length} tabs labeled "${name}". Use the name instead: ${byLabel.map(t => t.name).join(", ")}`);
    }

    throw new Error(`Tab "${name}" was not found on the ${form.entityName} form.${didYouMean(name, form.tabs.flatMap(t => [t.label, t.name]))} Available tabs: ${form.tabs.map(nameAndLabel).join(", ") || "none"}`);
};

export interface SectionReference {
    tab: FormTabInfo;
    section: FormTabInfo["sections"][number];
}

export const resolveSection = (form: FormDescription, name: string, tabName?: string): SectionReference => {
    const wanted = foldLabel(name);
    const lower = name.trim().toLowerCase();
    const tabs = tabName ? [resolveTab(form, tabName)] : form.tabs;
    const all = tabs.flatMap(tab => tab.sections.map(section => ({ tab, section })));

    let matches = all.filter(s => s.section.name.toLowerCase() === lower);

    if (!matches.length) {
        matches = all.filter(s => foldLabel(s.section.label) === wanted);
    }

    if (matches.length === 1) {
        return matches[0];
    }

    if (matches.length > 1) {
        throw new Error(`There are ${matches.length} sections called "${name}". Add the tab to tell them apart, e.g. section "${name}" of tab "${matches[0].tab.label}"`);
    }

    throw new Error(`Section "${name}" was not found on the ${form.entityName} form.${didYouMean(name, all.flatMap(s => [s.section.label, s.section.name]))} Available sections: ${all.map(s => nameAndLabel(s.section)).join(", ") || "none"}`);
};

export const resolveSubgrid = (form: FormDescription, name: string): FormControlInfo => {
    const wanted = foldLabel(name);
    const lower = name.trim().toLowerCase();
    const subgrids = form.controls.filter(c => c.type === "subgrid");

    const byName = subgrids.find(c => c.name.toLowerCase() === lower);

    if (byName) {
        return byName;
    }

    let byLabel = subgrids.filter(c => foldLabel(c.label) === wanted);

    if (!byLabel.length) {
        byLabel = subgrids.filter(c => isTranslation(c, wanted));
    }

    if (byLabel.length > 1 && byLabel.some(c => c.visible)) {
        byLabel = byLabel.filter(c => c.visible);
    }

    if (byLabel.length === 1) {
        return byLabel[0];
    }

    if (byLabel.length > 1) {
        throw new Error(`There are ${byLabel.length} subgrids labeled "${name}". Use the control name instead: ${byLabel.map(c => c.name).join(", ")}`);
    }

    throw new Error(`Subgrid "${name}" was not found on the ${form.entityName} form.${didYouMean(name, subgrids.flatMap(c => [c.label, c.name]))} Available subgrids: ${subgrids.map(nameAndLabel).join(", ") || "none"}`);
};

const ORDINALS: Record<string, number> = {
    first: 1, "1st": 1, primer: 1, primero: 1, primera: 1, "1o": 1, "1a": 1, "1º": 1, "1ª": 1,
    second: 2, "2nd": 2, segundo: 2, segunda: 2, "2o": 2, "2a": 2, "2º": 2, "2ª": 2,
    third: 3, "3rd": 3, tercer: 3, tercero: 3, tercera: 3, "3o": 3, "3a": 3, "3º": 3, "3ª": 3,
    fourth: 4, "4th": 4, cuarto: 4, cuarta: 4,
    fifth: 5, "5th": 5, quinto: 5, quinta: 5,
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, zero: 0, no: 0,
    un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, cero: 0, ningun: 0, ninguno: 0, ninguna: 0,
    erste: 1, ersten: 1, erster: 1, erstes: 1, zweite: 2, zweiten: 2, zweiter: 2, zweites: 2, dritte: 3, dritten: 3, dritter: 3, drittes: 3, vierte: 4, vierten: 4, funfte: 5, funften: 5,
    ein: 1, eins: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, null: 0, kein: 0, keine: 0, keinen: 0,
    premier: 1, premiere: 1, "1er": 1, "1re": 1, deuxieme: 2, seconde: 2, troisieme: 3, quatrieme: 4, cinquieme: 5,
    une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, aucun: 0, aucune: 0,
    primeiro: 1, primeira: 1, terceiro: 3, terceira: 3, quarto: 4, quarta: 4,
    um: 1, uma: 1, dois: 2, duas: 2, quatro: 4, sete: 7, oito: 8, nove: 9, dez: 10, nenhum: 0, nenhuma: 0
};

/**
 * Understands 3, "3", third, tercero, tres, ...
 */
export const parseCount = (text: string): number => {
    const key = foldLabel(text).replace(/^#/, "");
    const number = /^\d+$/.test(key) ? Number(key) : /^\d+(st|nd|rd|th)$/.test(key) ? Number.parseInt(key, 10) : ORDINALS[key];

    if (number === undefined || Number.isNaN(number)) {
        throw new Error(`"${text}" is not a number I understand. Use digits, e.g. 3`);
    }

    return number;
};
