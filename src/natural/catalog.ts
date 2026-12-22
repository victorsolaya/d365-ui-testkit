import { foldText } from "../utils/Text";
import type { StepRegistry } from "./registry";
import type { StepCategory, StepLanguage } from "./types";
import { BUILT_IN_VARIABLES } from "./values";

const CATEGORY_TITLES: Record<StepCategory, Record<StepLanguage, string>> = {
    navigation: { en: "Navigation", es: "Navegación" },
    fields: { en: "Fields", es: "Campos" },
    record: { en: "Record", es: "Registro" },
    buttons: { en: "Buttons and dialogs", es: "Botones y diálogos" },
    subgrids: { en: "Subgrids", es: "Subcuadrículas" },
    checks: { en: "Checks", es: "Comprobaciones" },
    data: { en: "Test data", es: "Datos de prueba" },
    other: { en: "Variables, waiting and screenshots", es: "Variables, esperas y capturas" }
};

const CATEGORY_ORDER: Array<StepCategory> = ["navigation", "fields", "record", "buttons", "subgrids", "checks", "data", "other"];

/**
 * The step catalog as plain text, the way it is shown in the terminal and handed to AI agents
 */
export const catalogAsText = (registry: StepRegistry, language: StepLanguage, search?: string): string => {
    const wanted = search ? foldText(search) : undefined;
    const steps = registry.catalog(language).filter(s => !wanted || foldText(`${s.id} ${s.description} ${s.examples.join(" ")}`).includes(wanted));
    const lines: Array<string> = [];

    for (const category of CATEGORY_ORDER) {
        const inCategory = steps.filter(s => s.category === category);

        if (!inCategory.length) {
            continue;
        }

        lines.push("", CATEGORY_TITLES[category][language].toUpperCase());

        for (const step of inCategory) {
            lines.push(`  ${step.examples.join("\n  ")}${step.needsTable ? (language === "es" ? "   (+ tabla o lista anidada)" : "   (+ table or nested list)") : ""}`);
            lines.push(`      ${step.description}`);
        }
    }

    if (!lines.length) {
        return language === "es" ? `Ningún paso coincide con "${search}".` : `No step matches "${search}".`;
    }

    lines.push("", language === "es"
        ? `Variables disponibles siempre: ${BUILT_IN_VARIABLES.map(v => `{{${v}}}`).join(", ")}`
        : `Variables which are always available: ${BUILT_IN_VARIABLES.map(v => `{{${v}}}`).join(", ")}`);
    lines.push(language === "es"
        ? "Los nombres de campos, pestañas, botones y los valores pueden ir entre comillas. Es obligatorio si contienen palabras como \"a\", \"en\" o \"es\"."
        : "Names of fields, tabs, buttons and values may be quoted. Quotes are needed if they contain words like \"to\", \"in\" or \"is\".");

    return lines.join("\n").trim();
};

/**
 * The step catalog as Markdown in both languages, for the documentation
 */
export const catalogAsMarkdown = (registry: StepRegistry): string => {
    const english = registry.catalog("en");
    const spanish = new Map(registry.catalog("es").map(s => [s.id, s]));
    const lines = [
        "# Step catalog",
        "",
        "<!-- Generated with \"npm run docs:steps\". Do not edit by hand. -->",
        "",
        "All sentences which are understood out of the box, in English and Spanish. Case and accents do not matter, articles (the, a, el, la, un, una) are optional and so are",
        "the Gherkin keywords (Given, When, Then, And, Dado, Cuando, Entonces, Y) and the subject (I, the user, el usuario) in front of a sentence.",
        "Most sentences accept several wordings, the examples show the most common ones. Run `npx d365-test steps` for seeing this list in the terminal.",
        ""
    ];

    for (const category of CATEGORY_ORDER) {
        const inCategory = english.filter(s => s.category === category);

        if (!inCategory.length) {
            continue;
        }

        lines.push(`## ${CATEGORY_TITLES[category].en} / ${CATEGORY_TITLES[category].es}`, "");

        for (const step of inCategory) {
            const translated = spanish.get(step.id);

            lines.push(`### ${step.id}`, "", step.description, "", `*${translated?.description ?? ""}*`, "");
            lines.push("| English | Español |", "| --- | --- |");

            const count = Math.max(step.examples.length, translated?.examples.length ?? 0);

            for (let i = 0; i < count; i++) {
                const cell = (text?: string) => text ? `\`${text.replace(/\|/g, "\\|")}\`` : "";

                lines.push(`| ${cell(step.examples[i])} | ${cell(translated?.examples[i])} |`);
            }

            if (step.needsTable) {
                lines.push("", "Needs a table or a nested list below it. / Necesita una tabla o una lista anidada debajo.");
            }

            lines.push("");
        }
    }

    lines.push("## Variables", "", `Always available / Siempre disponibles: ${BUILT_IN_VARIABLES.map(v => `\`{{${v}}}\``).join(", ")}`, "");

    return lines.join("\n");
};
