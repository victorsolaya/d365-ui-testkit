import type { FormDescription } from "../xrm/Form";
import { displayValue } from "../natural/values";

export interface PageDescription {
    form: FormDescription;
    buttons: Array<{ label: string; dataId: string }>;
}

const FORM_TYPES: Record<number, string> = { 0: "undefined", 1: "create", 2: "update", 3: "read only", 4: "disabled", 6: "bulk edit" };

/**
 * Describes the open form the way a tester needs it: how fields, tabs, sections, subgrids and buttons are called and in which state they are
 */
export const formatDescription = ({ form, buttons }: PageDescription): string => {
    const lines: Array<string> = [];

    if (!form.entityName) {
        lines.push("No form is open.");
    }
    else {
        lines.push(`Form: ${form.entityName}${form.formLabel ? ` · "${form.formLabel}"` : ""} · ${FORM_TYPES[form.formType] ?? form.formType}${form.id ? ` · id ${form.id.replace(/[{}]/g, "").toLowerCase()}` : ""}${form.isDirty ? " · unsaved changes" : ""}`);
        lines.push("", "Fields (label · logical name · type · state · value):");

        for (const attribute of form.attributes) {
            const controls = form.controls.filter(c => c.attribute === attribute.name);
            const visible = controls.filter(c => c.visible);
            const control = visible[0] ?? controls[0];
            const state = [
                !controls.length ? "not on form" : !visible.length ? "hidden" : visible.every(c => c.disabled) ? "locked" : "editable",
                attribute.requiredLevel !== "none" ? attribute.requiredLevel : undefined
            ].filter(Boolean).join(", ");
            const where = control?.tabLabel ? `  [${control.tabLabel}${control.sectionLabel ? ` › ${control.sectionLabel}` : ""}]` : "";

            lines.push(`  - "${control?.label || attribute.name}" · ${attribute.name} · ${attribute.type} · ${state} · ${displayValue(attribute.value, attribute)}${where}`);

            if (attribute.options?.length && attribute.type !== "boolean") {
                lines.push(`      options: ${attribute.options.map(o => `"${o.text}"`).join(", ")}`);
            }

            if (attribute.lookupTypes?.length) {
                lines.push(`      lookup to: ${attribute.lookupTypes.join(", ")}`);
            }
        }

        lines.push("", "Tabs and sections:");

        for (const tab of form.tabs) {
            lines.push(`  - "${tab.label}" · ${tab.name}${tab.visible ? "" : " · hidden"}${tab.visible && tab.expanded ? " · open" : ""}`);

            for (const section of tab.sections) {
                lines.push(`      - "${section.label}" · ${section.name}${section.visible ? "" : " · hidden"}`);
            }
        }

        const subgrids = form.controls.filter(c => c.type === "subgrid");

        if (subgrids.length) {
            lines.push("", "Subgrids:");
            subgrids.forEach(s => lines.push(`  - "${s.label || s.name}" · ${s.name}${s.entityName ? ` · ${s.entityName}` : ""}${s.visible ? "" : " · hidden"}`));
        }
    }

    if (buttons.length) {
        lines.push("", "Buttons:");
        [...new Set(buttons.map(b => b.label).filter(Boolean))].forEach(label => lines.push(`  - "${label}"`));
    }

    return lines.join("\n");
};
