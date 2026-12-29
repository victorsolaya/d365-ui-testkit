import { describe, expect, test } from "vitest";
import { builtInSteps, compilePattern, defaultRegistry, matchSentence, parseFeature, parseSentence, parseSteps, StepRegistry, validateFeature } from "../../src/natural";
import { argFromText, coerceValue, lookupVariable, parseDate, parseNumber, valueMatches } from "../../src/natural/values";
import { parseCount, resolveField } from "../../src/natural/resolver";
import type { FormAttributeInfo, FormDescription } from "../../src";

const match = (text: string) => {
    const result = defaultRegistry.match(text);

    return result ? { id: result.step.id, args: Object.fromEntries(Object.entries(result.args).map(([name, arg]) => [name, arg.text])) } : undefined;
};

describe("Sentences", () => {
    test("replaces quoted values and variables by tokens", () => {
        const sentence = parseSentence("- Set \"Account Name\" to “Contoso Ltd.” and {{ other }}.");

        expect(sentence.values).toEqual([{ text: "Account Name", source: "\"Account Name\"", isVariable: false }, { text: "Contoso Ltd.", source: "“Contoso Ltd.”", isVariable: false }, { text: "{{other}}", source: "{{ other }}", isVariable: true }]);
        expect(sentence.folded).toBe("set ⟦0⟧ to ⟦1⟧ and ⟦2⟧");
    });

    test("ignores list markers, numbering, gherkin keywords, subjects, case and accents", () => {
        expect(parseSentence("1. Given I open the tab Details").folded).toBe("open the tab details");
        expect(parseSentence("* [x] Y el usuario abre la pestaña Detalles;").folded).toBe("abre la pestana detalles");
        expect(parseSentence("And").folded).toBe("and");
    });

    test("keeps apostrophes inside words", () => {
        expect(parseSentence("Credit Limit isn’t 'visible'").values).toEqual([{ text: "visible", source: "'visible'", isVariable: false }]);
        expect(parseSentence("Credit Limit isn't visible").values).toEqual([]);
    });

    test("does not take the start of a word for a keyword", () => {
        expect(parseSentence("E-mail is empty").tokenized).toBe("E-mail is empty");
        expect(parseSentence("E guardar").tokenized).toBe("guardar");
        expect(defaultRegistry.match("Abrir el formulario de creación de contacto")?.step.id).toBe("navigation.newRecord");
    });

    test("slots return the original text", () => {
        const args = matchSentence(parseSentence("Set Límite de Crédito to \"ÁÉÍ\""), compilePattern("set ~[field ]{field+} to {value*}"));

        expect(args?.field).toMatchObject({ text: "Límite de Crédito", quoted: false });
        expect(args?.value).toMatchObject({ text: "ÁÉÍ", quoted: true });
    });

    test("lists of quoted values become items", () => {
        const args = matchSentence(parseSentence("select \"A\", \"B\" and \"C\" in Tags"), compilePattern("select {value+} in {field+}"));

        expect(args?.value.items).toEqual(["A", "B", "C"]);
        expect(args?.field.text).toBe("Tags");
    });
});

describe("Step catalog", () => {
    test("every example is understood by its own step, in both languages", () => {
        const wrong: Array<string> = [];

        for (const step of builtInSteps) {
            for (const language of ["en", "es"] as const) {
                expect(step.examples[language]?.length, `${step.id} has no ${language} example`).toBeGreaterThan(0);
                expect(step.patterns[language]?.length, `${step.id} has no ${language} pattern`).toBeGreaterThan(0);
                expect(step.description[language], `${step.id} has no ${language} description`).toBeTruthy();

                for (const example of step.examples[language] ?? []) {
                    const found = defaultRegistry.match(example);

                    // A word such as "se" is a part of the sentence, never the name of something
                    const filler = Object.values(found?.args ?? {}).find(arg => !arg.quoted && /^(se|no|the|a|an|el|la|los|las|un|una|if|si)$/i.test(arg.text));

                    if (filler) {
                        wrong.push(`"${example}" takes "${filler.text}" for a name`);
                    }

                    if (found?.step.id !== step.id) {
                        wrong.push(`"${example}" → ${found?.step.id ?? "not understood"} (expected ${step.id})`);
                    }
                }
            }
        }

        expect(wrong).toEqual([]);
    });

    test("step ids are unique", () => {
        expect(new Set(builtInSteps.map(s => s.id)).size).toBe(builtInSteps.length);
    });

    test.each([
        ["Open the app \"Sales Hub\"", "navigation.openApp", { app: "Sales Hub" }],
        ["I open the Sales Hub app", "navigation.openApp", { app: "Sales Hub" }],
        ["Abro la aplicación Centro de ventas", "navigation.openApp", { app: "Centro de ventas" }],
        ["Create a new account", "navigation.newRecord", { entity: "account" }],
        ["When I create an account", "navigation.newRecord", { entity: "account" }],
        ["Crear una nueva cuenta", "navigation.newRecord", { entity: "cuenta" }],
        ["Nuevo contacto", "navigation.newRecord", { entity: "contacto" }],
        ["Open the account \"Contoso\"", "navigation.openRecord", { entity: "account", name: "Contoso" }],
        ["Abrir la cuenta llamada \"Contoso\"", "navigation.openRecord", { entity: "cuenta", name: "Contoso" }],
        ["Open the record {{customer}}", "navigation.openRememberedRecord", { record: "{{customer}}" }],
        ["Go to the list of accounts", "navigation.openList", { entity: "accounts" }],
        ["Ir al listado de cuentas", "navigation.openList", { entity: "cuentas" }],
        ["Open the Details tab", "navigation.openTab", { tab: "Details" }],
        ["Voy a la pestaña \"Detalles\"", "navigation.openTab", { tab: "Detalles" }],
        ["Open record 2 of the subgrid Contacts", "subgrid.openRecord", { position: "2", subgrid: "Contacts" }],
        ["Open the first record", "grid.openRecord", { position: "first" }],
        ["Abrir el primer registro de la subcuadrícula Contactos", "subgrid.openRecord", { position: "primer", subgrid: "Contactos" }],
        ["Set Account Name to Contoso to go", "fields.set", { field: "Account Name", value: "Contoso to go" }],
        ["Set the field \"Ship To\" to \"Madrid\"", "fields.set", { field: "Ship To", value: "Madrid" }],
        ["Type \"Hello\" into Description", "fields.set", { field: "Description", value: "Hello" }],
        ["Escribo \"Hola\" en el campo Descripción", "fields.set", { field: "Descripción", value: "Hola" }],
        ["Selecciona \"Comercio\", \"Finanzas\" en Etiquetas de sector", "fields.set", { field: "Etiquetas de sector", value: "Comercio, Finanzas" }],
        ["Clear the field Main Phone", "fields.clear", { field: "Main Phone" }],
        ["Borrar el campo Teléfono principal", "fields.clear", { field: "Teléfono principal" }],
        ["Borrar el registro", "record.delete", {}],
        ["Delete the record", "record.delete", {}],
        ["Save", "record.save", {}],
        ["Guardo los cambios", "record.save", {}],
        ["Save and ignore duplicates", "record.save", { duplicates: "ignore" }],
        ["Save the record as customer", "variables.rememberRecord", { name: "customer" }],
        ["Guardar el valor del campo Nombre de cuenta como nombre", "variables.rememberValue", { field: "Nombre de cuenta", name: "nombre" }],
        ["Click the Save button", "buttons.click", { button: "Save" }],
        ["Pulsa en \"Comprobar crédito\"", "buttons.click", { button: "Comprobar crédito" }],
        ["Then Account Name should be \"Contoso\"", "checks.value", { field: "Account Name", value: "Contoso" }],
        ["Verify that the value of Credit Limit is equal to 5000", "checks.value", { field: "Credit Limit", value: "5000" }],
        ["Account Name is not \"Contoso\"", "checks.value", { field: "Account Name", value: "Contoso", negate: "true" }],
        ["Entonces el campo Nombre de cuenta debe ser \"Contoso\"", "checks.value", { field: "Nombre de cuenta", value: "Contoso" }],
        ["Credit Limit should not be visible", "checks.fieldState", { field: "Credit Limit", state: "hidden" }],
        ["Credit Limit is not hidden", "checks.fieldState", { field: "Credit Limit", state: "visible" }],
        ["El campo Límite de crédito ya no está bloqueado", "checks.fieldState", { field: "Límite de crédito", state: "editable" }],
        ["Compruebo que Límite de crédito es obligatorio", "checks.fieldState", { field: "Límite de crédito", state: "required" }],
        ["Main Phone has no value", "checks.fieldState", { field: "Main Phone", state: "empty" }],
        ["Credit Limit is at least 1000", "checks.compare", { field: "Credit Limit", value: "1000", mode: "gte" }],
        ["Description does not contain \"error\"", "checks.text", { field: "Description", value: "error", mode: "notContains" }],
        ["The subgrid Contacts has no records", "checks.subgridCount", { subgrid: "Contacts", mode: "exact", count: "0" }],
        ["Contactos tiene como mínimo 2 registros", "checks.subgridCount", { subgrid: "Contactos", mode: "min", count: "2" }],
        ["The list has more than 2 rows", "checks.listCount", { mode: "more", count: "2" }],
        ["The tab Details is expanded", "checks.tabState", { tab: "Details", state: "expanded" }],
        ["La sección Facturación no es visible", "checks.sectionState", { section: "Facturación", state: "hidden" }],
        ["The dialog says \"Sure?\"", "checks.dialog", { mode: "text", text: "Sure?" }],
        ["Confirm the dialog", "dialog.confirm", {}],
        ["Saving fails with \"required\"", "record.saveFails", { message: "required" }],
        ["Wait 500 ms", "wait.time", { amount: "500", unit: "ms" }],
        ["Create a contact via Web API as person", "data.create", { entity: "contact", name: "person" }],
        ["Borrar {{persona}} mediante la API", "data.delete", { record: "{{persona}}" }]
    ])("%s", (sentence, id, args) => {
        expect(match(sentence)).toEqual({ id, args });
    });

    test("unknown sentences are not understood and get suggestions", () => {
        expect(match("Make me a coffee")).toBeUndefined();
        expect(defaultRegistry.suggest("Sav the record")[0]).toBe("Save the record");
        expect(defaultRegistry.suggest("Abrir pestana Detalles")).toContain("Abrir la pestaña Detalles");
    });

    test("custom steps win over built in ones", () => {
        const registry = new StepRegistry(builtInSteps);

        registry.register({
            id: "custom.save",
            category: "other",
            description: { en: "Custom", es: "Personalizado" },
            patterns: { en: ["save"] },
            examples: { en: ["Save"] },
            run: () => Promise.resolve()
        }, "first");

        expect(registry.match("Save")?.step.id).toBe("custom.save");
        expect(registry.match("Guardar")?.step.id).toBe("record.save");
        expect(registry.catalog("es").find(s => s.id === "record.save")?.examples).toContain("Guardar");
    });
});

describe("Values", () => {
    const attribute = (type: string, extra: Partial<FormAttributeInfo> = {}): FormAttributeInfo => ({ name: "field", type, requiredLevel: "none", value: null, isDirty: false, controls: [], ...extra });
    const arg = (text: string, quoted = false) => argFromText(quoted ? `"${text}"` : text, new Map());
    const options = [{ text: "Cliente preferido", value: 10 }, { text: "Socio", value: 8 }, { text: "A, B", value: 1 }];

    test("numbers", () => {
        expect(parseNumber("1500")).toBe(1500);
        expect(parseNumber("1500.75")).toBe(1500.75);
        expect(parseNumber("1500,75")).toBe(1500.75);
        expect(parseNumber("1.500,75 €")).toBe(1500.75);
        expect(parseNumber("1,500.75")).toBe(1500.75);
        expect(parseNumber("-3")).toBe(-3);
        expect(parseNumber("abc")).toBeUndefined();
        expect(parseNumber("1.234.567")).toBe(1_234_567);
        expect(parseNumber("0.125")).toBe(0.125);
        expect(parseNumber("1.2340")).toBe(1.234);
        // Nobody knows whether this is fifty or fifty thousand
        expect(parseNumber("50.000 €")).toBeUndefined();
        expect(parseNumber("1,500")).toBeUndefined();
    });

    test("quotes inside of a value are a part of it", () => {
        const valueOf = (sentence: string) => defaultRegistry.match(sentence)!.args.value;

        expect(valueOf("Poner Nombre a \"Tubo \"XL\" rojo\"").text).toBe("Tubo \"XL\" rojo");
        expect(valueOf("Poner Nombre a Tubo \"XL\"").text).toBe("Tubo \"XL\"");
        expect(valueOf("Poner Categorías a \"A\", \"B\" y \"C\"").items).toEqual(["A", "B", "C"]);
        expect(argFromText("5\" x 3\" y \"L\"", new Map())).toMatchObject({ text: "5\" x 3\" y \"L\"", items: ["5\" x 3\" y \"L\""] });
        expect(argFromText("\"A\" y \"B\"", new Map()).items).toEqual(["A", "B"]);

        const { scenarios: [scenario] } = parseFeature("# F\n\n## S\n- Set Name to \"<n>\"\n\n### Examples\n\n| n |\n| --- |\n| Uno \"XL\" |\n");

        expect(scenario).toMatchObject({ outline: "S", steps: [{ text: "Set Name to “Uno \"XL\"”" }] });
    });

    test("dates which do not exist are no dates", () => {
        for (const text of ["12/31/2026", "30/02/2026", "2026-02-30", "2026-02-30 10:00", "31/12/2026 25:00"]) {
            expect(parseDate(text)).toBeUndefined();
        }

        expect(parseDate("29/02/2028")).toBeDefined();
        expect(coerceValue(arg("50000"), attribute("money"))).toEqual({ kind: "value", value: 50000 });
        expect(() => coerceValue(arg("1.5"), attribute("integer"))).toThrow("whole number");
        expect(() => coerceValue(arg("many"), attribute("money"))).toThrow("is not a number");
    });

    test("dates", () => {
        const today = new Date();

        expect(parseDate("2026-12-31")).toEqual({ date: new Date(2026, 11, 31), hasTime: false });
        expect(parseDate("31/12/2026")).toEqual({ date: new Date(2026, 11, 31), hasTime: false });
        expect(parseDate("31.12.2026 14:30")).toEqual({ date: new Date(2026, 11, 31, 14, 30), hasTime: true });
        expect(parseDate("hoy")?.date).toEqual(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
        expect(parseDate("today + 7 days")?.date).toEqual(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7));
        expect(parseDate("mañana")?.date).toEqual(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
        expect(parseDate("someday")).toBeUndefined();
        expect(valueMatches(new Date(2026, 11, 31, 9, 15).toISOString(), arg("31/12/2026"), attribute("datetime"))).toBe(true);
        expect(valueMatches(new Date(2026, 11, 30, 9, 15).toISOString(), arg("31/12/2026"), attribute("datetime"))).toBe(false);
    });

    test("options, booleans and empty values", () => {
        expect(coerceValue(arg("cliente PREFERIDO"), attribute("optionset", { options }))).toEqual({ kind: "value", value: 10 });
        expect(coerceValue(arg("8"), attribute("optionset", { options }))).toEqual({ kind: "value", value: 8 });
        expect(() => coerceValue(arg("Socios"), attribute("optionset", { options }))).toThrow("Did you mean: \"Socio\"");
        expect(coerceValue(arg("Socio, Cliente preferido"), attribute("multiselectoptionset", { options }))).toEqual({ kind: "value", value: [8, 10] });
        expect(coerceValue(arg("A, B", true), attribute("multiselectoptionset", { options }))).toEqual({ kind: "value", value: [1] });
        expect(coerceValue(arg("sí"), attribute("boolean"))).toEqual({ kind: "value", value: true });
        expect(coerceValue(arg("No"), attribute("boolean"))).toEqual({ kind: "value", value: false });
        expect(coerceValue(arg("vacío"), attribute("string"))).toEqual({ kind: "value", value: null });
        expect(coerceValue(arg("empty", true), attribute("string"))).toEqual({ kind: "value", value: "empty" });
    });

    test("lookups", () => {
        const lookup = attribute("lookup", { lookupTypes: ["contact"] });
        const reference = { id: "c0000000-0000-4000-8000-000000000001", entityType: "contact", name: "Jane Doe" };

        expect(coerceValue(arg("Jane Doe", true), lookup)).toEqual({ kind: "lookupByName", name: "Jane Doe" });
        expect(coerceValue(arg("{C0000000-0000-4000-8000-000000000001}"), lookup)).toEqual({ kind: "value", value: [{ id: reference.id, entityType: "contact" }] });
        expect(coerceValue(argFromText("{{person}}", new Map([["person", reference]])), lookup)).toEqual({ kind: "value", value: [reference] });
        expect(valueMatches([reference], arg("Jane Doe", true), lookup)).toBe(true);
        expect(valueMatches([reference], arg("John", true), lookup)).toBe(false);
        expect(valueMatches(null, arg("empty"), lookup)).toBe(true);
    });

    test("variables", () => {
        const variables = new Map<string, unknown>([["person", { id: "1", entityType: "contact", name: "Jane" }], ["count", 3]]);

        expect(argFromText("Hello {{person}} #{{count}} ({{person.id}})", variables).text).toBe("Hello Jane #3 (1)");
        expect(lookupVariable("random", variables)).toBe(lookupVariable("random", variables));
        expect(argFromText("{{today}}", variables).text).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(() => lookupVariable("missing", variables)).toThrow("has no value");
    });

    test("counts", () => {
        expect(parseCount("3")).toBe(3);
        expect(parseCount("first")).toBe(1);
        expect(parseCount("Tercero")).toBe(3);
        expect(parseCount("2nd")).toBe(2);
        expect(() => parseCount("many")).toThrow("not a number");
    });
});

describe("Scenario files", () => {
    const markdown = [
        "---",
        "app: Sales Hub",
        "tags: regression",
        "---",
        "# Feature: Accounts @accounts",
        "",
        "Accounts are the heart of the app.",
        "",
        "## Background",
        "- Create a new account",
        "",
        "## Scenario: Create an account @smoke",
        "Some free text which is ignored.",
        "- Fill in the form:",
        "  - Account Name: Contoso",
        "  - Credit Limit = 5000",
        "- Set the following fields",
        "",
        "  | Field | Value |",
        "  | --- | --- |",
        "  | Main Phone | 555 \\| 123 |",
        "1. Save",
        "- [ ] Remember the record as customer",
        "Then Account Name is \"Contoso\"",
        "```",
        "- This is code, not a step",
        "```",
        "<!-- - Neither is this -->",
        "### Cleanup",
        "- Delete {{customer}} via API",
        "",
        "## Segundo escenario @skip",
        "- Guardar",
        "",
        "## Limpieza",
        "- Wait 1 second"
    ].join("\n");

    const feature = parseFeature(markdown, "accounts.d365.md", text => !!defaultRegistry.match(text)?.step.needsTable);

    test("parses front matter, title, tags and description", () => {
        expect(feature.name).toBe("Accounts");
        expect(feature.meta).toEqual({ app: "Sales Hub", tags: "regression" });
        expect(feature.tags).toEqual(["@regression", "@accounts"]);
        expect(feature.description).toBe("Accounts are the heart of the app.");
    });

    test("parses background, scenarios and cleanup", () => {
        expect(feature.background.map(s => s.text)).toEqual(["Create a new account"]);
        expect(feature.cleanup.map(s => s.text)).toEqual(["Wait 1 second"]);
        expect(feature.scenarios.map(s => [s.name, s.tags])).toEqual([["Create an account", ["@smoke"]], ["Segundo escenario", ["@skip"]]]);
        expect(feature.scenarios[0].steps.map(s => s.text)).toEqual(["Fill in the form:", "Set the following fields", "Save", "Remember the record as customer", "Then Account Name is \"Contoso\""]);
        expect(feature.scenarios[0].cleanup.map(s => s.text)).toEqual(["Delete {{customer}} via API"]);
        expect(feature.scenarios[0].steps[2].line).toBe(22);
    });

    test("takes quotes around names and values of fields as in sentences", () => {
        const { scenarios: [scenario] } = parseFeature("# F\n\n## S\n- Fill in the form:\n  - \"First Name\": Ana\n  - “Ratio: a/b”: \"x: y\"\n  - Size: 5\" pipe\n  - Notes: \"\"\n- Fill in the form:\n\n| Field | Value |\n| --- | --- |\n| \"Last Name\" | \"Test\" |\n");

        expect(scenario.steps.map(s => s.table?.rows)).toEqual([[["First Name", "Ana"], ["Ratio: a/b", "\"x: y\""], ["Size", "5\" pipe"], ["Notes", "\"\""]], [["Last Name", "\"Test\""]]]);
        // Values keep them until they are used, so that "123" is a text and others can stand around quotes which belong to it
        expect(argFromText("«\"Test\"»", new Map()).text).toBe("\"Test\"");
        expect(argFromText("\"Pipe 5\" x 3\"\"", new Map()).text).toBe("Pipe 5\" x 3\"");
        expect(argFromText("\"{{who}}\"", new Map([["who", { id: "1", entityType: "account" }]])).variable).toMatchObject({ id: "1" });
    });

    test("keeps the quotes of examples, and block quotes as notes", () => {
        const { scenarios } = parseFeature("# F\n\n## S\n> Left out: the price\n\n- Set Name to \"<n>\"\n- Search for \"Jane\" in <n> and select \"Jane Doe\"\n\n### Examples\n\n| n |\n| --- |\n| “a” and \"b\" |\n| «\"All\"» |\n");

        expect(scenarios.map(s => s.steps[0].text)).toEqual(["Set Name to «“a” and \"b\"»", "Set Name to “\"All\"”"]);
        expect(scenarios[0].steps[1].text).toBe("Search for \"Jane\" in “a” and \"b\" and select \"Jane Doe\"");
        expect(scenarios[0].notes).toEqual(["Left out: the price"]);
        expect(parseFeature("# F\n> For all\n\n## A\n> Only A\n- Save\n\n## B\n- Save\n").scenarios.map(s => s.notes)).toEqual([["For all", "Only A"], ["For all"]]);
    });

    test("secrets of the testkit are no variables, and a backslash makes a normal text", () => {
        expect(() => argFromText("{{env.D365_UI_TEST_PASSWORD}}", new Map())).toThrow("is a secret of the testkit");
        expect(() => argFromText("x {{ env.D365_UI_TEST_SALES_MFA_SECRET }}", new Map())).toThrow("is a secret of the testkit");
        expect(argFromText("\"https://a.b/\\{{env.PATH}}\"", new Map()).text).toBe("https://a.b/{{env.PATH}}");
        expect(() => argFromText("{{énv.D365_UI_TEST_PASSWORD}}", new Map())).toThrow("is a secret of the testkit");
        expect(argFromText("\"\\{{name}}\"", new Map()).text).toBe("{{name}}");
        expect(argFromText("\"\\{{first name}} \\{{#if x}} \\{{{raw}}}\"", new Map()).text).toBe("{{first name}} {{#if x}} {{{raw}}}");
        expect(validateFeature(parseFeature("# F\n\n## S\n- Set Website to \"\\{{{raw}}}\"\n"), defaultRegistry)).toEqual([]);
        expect(validateFeature(parseFeature("# F\n\n## S\n- Set Website to \"\\{{name}}\"\n"), defaultRegistry)).toEqual([]);
    });

    test("several quoted words are one value in a text field, and a list in a field for choices", () => {
        const arg = argFromText("“tipo” y \"recto\"", new Map());
        const options = [{ text: "tipo", value: 1 }, { text: "recto", value: 2 }];

        expect(coerceValue(arg, { name: "name", type: "string" } as FormAttributeInfo)).toEqual({ kind: "value", value: "“tipo” y \"recto\"" });
        expect(valueMatches("“tipo” y \"recto\"", arg, { name: "name", type: "string" } as FormAttributeInfo)).toBe(true);
        expect(valueMatches("tipo, recto", arg, { name: "name", type: "string" } as FormAttributeInfo)).toBe(false);
        expect(coerceValue(arg, { name: "types", type: "multiselectoptionset", options } as FormAttributeInfo)).toEqual({ kind: "value", value: [1, 2] });
    });

    test("parses tables and nested lists", () => {
        expect(feature.scenarios[0].steps[0].table).toEqual({ rows: [["Account Name", "Contoso"], ["Credit Limit", "5000"]] });
        expect(feature.scenarios[0].steps[1].table).toEqual({ header: ["Field", "Value"], rows: [["Main Phone", "555 | 123"]] });
    });

    test("validates without running", () => {
        expect(validateFeature(feature, defaultRegistry)).toEqual([]);

        const broken = parseFeature("# Broken\n## One\n- Fill in the form\n- Sav the record\n- Open the record {{nobody}}\n## Two\n");
        const problems = validateFeature(broken, defaultRegistry);

        expect(problems.map(p => [p.line, p.message])).toEqual([
            [3, "Step needs a table below it: | Field | Value |"],
            [4, "Step is not understood"],
            [5, "Variable {{nobody}} is used before it is defined"],
            [6, "Scenario \"Two\" has no steps. Steps are list items, e.g. \"- Save\""]
        ]);
        expect(problems[1].suggestions).toContain("Save the record");
    });

    test("parses plain text steps", () => {
        const steps = parseSteps("\n  Create a new account\n  Fill in the form:\n    Account Name: Contoso\n  # a comment\n  Save\n  | ignored | row |\n");

        expect(steps).toEqual([
            { text: "Create a new account", line: 2 },
            { text: "Fill in the form:", line: 3, table: { rows: [["Account Name", "Contoso"]] } },
            { text: "Save", line: 6, table: { rows: [["ignored", "row"]] } }
        ]);
    });
});

describe("Scenario outlines", () => {
    const outline = `
# Accounts

## Scenario Outline: Credit for <Type>
- Create a new account
- Set Relationship Type to "<Type>"
- Fill in the form:
  - Credit Limit: <limit>
- Account Name is empty

### Cleanup
- Delete {{<type>}} via API

### Examples
| Type | Limit |
| --- | --- |
| Customer | 100 |
| Partner | 200 |

## Another one
- Save
`;

    test("one scenario per row of the examples", () => {
        const { scenarios } = parseFeature(outline, "x.d365.md", text => !!defaultRegistry.match(text)?.step.needsTable);

        expect(scenarios.map(s => s.name)).toEqual(["Credit for Customer", "Credit for Partner", "Another one"]);
        expect(scenarios[1].steps.map(s => s.text)).toEqual(["Create a new account", "Set Relationship Type to \"Partner\"", "Fill in the form:", "Account Name is empty"]);
        expect(scenarios[1].steps[2].table?.rows).toEqual([["Credit Limit", "200"]]);
        expect(scenarios[1].cleanup[0].text).toBe("Delete {{Partner}} via API");
        expect(scenarios[2].example).toBeUndefined();
    });

    test("names stay unique, Spanish headings work", () => {
        const { scenarios } = parseFeature("## Esquema del escenario: Guardar\n- Establecer Nombre a <nombre>\n### Ejemplos\n| nombre |\n| --- |\n| A |\n| A |\n");

        expect(scenarios.map(s => s.name)).toEqual(["Guardar (A)", "Guardar (A) #2"]);
    });

    test("missing examples and unknown columns are reported", () => {
        const messages = (markdown: string) => validateFeature(parseFeature(markdown), defaultRegistry).map(p => p.message);

        expect(messages("## Scenario Outline: A\n- Save")).toEqual([expect.stringContaining("has no examples")]);
        expect(messages("## A\n- Set Name to \"<nam>\"\n### Examples\n| name |\n| --- |\n| x |")).toEqual(["<nam> is not a column of the examples"]);
        expect(messages("## A\n- Set Name to \"<b>\"")).toEqual([]);
    });
});

describe("Waiting for checks", () => {
    test.each([
        ["Wait until Status is \"Approved\" (up to 2 minutes)", { condition: "Status is \"Approved\"", amount: "2", unit: "min" }],
        ["Wait until the timeline contains {{note}} within 30 seconds", { condition: "the timeline contains {{note}}", amount: "30", unit: "s" }],
        ["Esperar hasta que Estado sea \"Aprobado\" como máximo 5 minutos", { condition: "Estado sea \"Aprobado\"", amount: "5", unit: "min" }],
        ["Wait until Status is Approved", { condition: "Status is Approved", unit: "" }]
    ])("%s", (sentence, args) => {
        const found = defaultRegistry.match(sentence);

        expect(found?.step.id).toBe("wait.until");
        expect(Object.fromEntries(Object.entries(found!.args).map(([k, v]) => [k, v.source]))).toEqual(args);
    });

    test("only checks can be waited for", () => {
        const messages = (step: string) => validateFeature(parseFeature(`## A\n- ${step}`), defaultRegistry).map(p => p.message);

        expect(messages("Wait until Status is \"Approved\"")).toEqual([]);
        expect(messages("Wait until save")).toEqual([expect.stringContaining("is not a check")]);
        expect(messages("Wait until saving fails")).toEqual([expect.stringContaining("is not a check")]);
    });
});

describe("Fields with the same label", () => {
    const form = (open: string) => ({
        entityName: "account",
        tabs: ["summary", "details"].map(name => ({ name, label: name, visible: true, expanded: name === open, sections: [] })),
        attributes: [{ name: "telephone1" }, { name: "donotphone" }],
        controls: [["telephone1", "summary"], ["donotphone", "details"]].map(([attribute, tab]) => ({ name: attribute, label: "Teléfono", type: "standard", attribute, visible: true, disabled: false, tab, tabLabel: tab }))
    }) as unknown as FormDescription;

    test("means the one on the open tab, or says where they are", () => {
        expect(resolveField(form("summary"), "Teléfono").attribute.name).toBe("telephone1");
        expect(resolveField(form("details"), "telefono").attribute.name).toBe("donotphone");
        expect(() => resolveField(form("other"), "Teléfono")).toThrow("telephone1 (summary), donotphone (details)");
    });
});
