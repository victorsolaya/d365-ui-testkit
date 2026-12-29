import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { runRepl } from "../../src/cli/repl";
import { formatFixes, loadFeature, NaturalRunner, parseFeature, proposeFixes } from "../../src/natural";
import { startSession, TestSession } from "../helpers";

describe("Other languages, fix proposals and the interactive mode", () => {
    let session: TestSession;
    let folder: string;

    beforeAll(async () => {
        session = await startSession();
        folder = await mkdtemp(path.join(tmpdir(), "d365-tools-"));
    });

    afterAll(async () => {
        await session?.close();
        await rm(folder, { recursive: true, force: true });
    });

    test.each([
        ["de", `
## Hintergrund
- Öffne die Liste der accounts

## Firma anlegen
- Erstelle einen neuen account
- Setze "Account Name" auf "Müller GmbH"
- Speichern
- "Account Name" ist "Müller GmbH"
- "Account Name" ist nicht leer
- "Credit Limit" ist sichtbar
`],
        ["fr", `
## Contexte
- Ouvrir la liste des accounts

## Créer un compte
- Créer un nouveau account
- Définir "Account Name" à "Dupont SA"
- Enregistrer
- "Account Name" est "Dupont SA"
- "Account Name" n'est pas vide
- "Credit Limit" est visible
`],
        ["pt", `
## Contexto
- Abrir a lista de accounts

## Criar uma conta
- Criar um novo account
- Definir "Account Name" como "Silva Lda"
- Guardar
- "Account Name" é "Silva Lda"
- "Account Name" não está vazio
- "Credit Limit" está visível
`]
    ])("a scenario in %s runs", async (language, body) => {
        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 1500 });
        const feature = parseFeature(`---\nlanguage: ${language}\n---\n# Test\n${body}`, undefined, runner.isTableStep);

        expect(feature.background).toHaveLength(1);

        const result = await runner.runFeature(feature);

        expect(result.scenarios.map(s => s.error?.message ?? s.status)).toEqual(["passed"]);
    });

    test("proposes a patch for names which were renamed, and changes nothing", async () => {
        const file = path.join(folder, "renamed.d365.md");
        const content = "# Renamed\n\nThe Acount Name matters.\n\n## A\n- Create a new account\n- Set Acount Name to \"X\"\n- Acount Name is \"Acount Name\"\n\n## B\n- Create a new account\n- Set \"Relationship Type\" to \"Custommer\"\n";

        await writeFile(file, content);

        const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 300 });
        const proposals = await proposeFixes([await runner.runFeature(await loadFeature(file, runner.isTableStep))]);
        const patch = formatFixes(proposals);

        expect(proposals.map(p => [p.wanted, p.suggestion, p.lines.map(l => l.line)])).toEqual([["Acount Name", "Account Name", [7, 8]], ["Custommer", "Customer", [12]]]);
        expect(patch).toContain("@@ -7 +7 @@\n-- Set Acount Name to \"X\"\n+- Set Account Name to \"X\"");
        expect(await readFile(file, "utf8")).toBe(content);
    });

    test("changes only what the message is about", async () => {
        const file = path.join(folder, "kinds.d365.md");
        const propose = async (content: string, message: string) => {
            await writeFile(file, `# F\n\n## S\n${content}`);

            // Only what is read from a result
            const results = [{ file, scenarios: [{ failedStep: { line: 4, error: new Error(message) } }] }] as unknown as Parameters<typeof proposeFixes>[0];
            const [proposal] = await proposeFixes(results);

            return proposal?.lines.map(l => l.after) ?? [];
        };

        expect(await propose("- Set Categories to \"Inactive\", \"Active\"\n", "\"Active\" is not an option of \"Categories\". Did you mean: \"Enabled\"?")).toEqual(["- Set Categories to \"Inactive\", \"Enabled\""]);

        const same = "- Open the tab \"Phone\"\n- Click the button \"Phone\"\n- Set Phone to \"1\"\n\n### Examples\n\n| a |\n| --- |\n| Phone |\n";

        expect(await propose(same, "Field \"Phone\" was not found on this form. Did you mean: \"Main Phone\"?")).toEqual(["- Set Main Phone to \"1\""]);
        // What the test itself calls that way stays, or its cleanup would not know the record any more
        expect(await propose("- Open the account \"Phone\"\n- Remember the record as phone\n- Set Phone to \"1\"\n- Delete {{phone}} via API\n", "Field \"Phone\" was not found on this form. Did you mean: \"Main Phone\"?")).toEqual(["- Set Main Phone to \"1\""]);
        expect(await propose(same, "Tab \"Phone\" was not found. Did you mean: \"Phones\"?")).toEqual(["- Open the tab \"Phones\""]);
    });

    test("the interactive mode runs sentences, explains mistakes and saves what worked", async () => {
        const out: Array<string> = [];
        const file = path.join(folder, "repl.d365.md");

        await runRepl(session.xrmTest, new NaturalRunner(session.xrmTest, { assertTimeout: 300 }), {
            input: Readable.from([["Create a new account", "Set Nonsense to \"X\"", "Set Account Name to \"Repl Corp\"", ".describe", `.save ${file}`, ".exit", "Save"].join("\n")]),
            write: text => out.push(text),
            language: "en"
        });

        expect(out.join("\n")).toContain("✗ Field \"Nonsense\" was not found");
        expect(out.join("\n")).toContain("\"Repl Corp\"");
        expect(await readFile(file, "utf8")).toBe("# Scenarios\n\n## Scenario\n- Create a new account\n- Set Account Name to \"Repl Corp\"\n");
    });
});
