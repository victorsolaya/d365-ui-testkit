import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, test } from "vitest";
import { splitUseCases } from "../../src/ai/cases";
import type { ScenarioClient } from "../../src/ai/generate";
import { readCsv, readWorkbook } from "../../src/utils/Table";

// Saved by Excel, with merged cells, a cell with two formats and a hidden sheet
const workbook = readFileSync(path.resolve(__dirname, "..", "fixtures", "use-cases.xlsx"));
const sheet = "Casos & pruebas";

const answering = (text: string, requests: Array<unknown> = []) => ({
    beta: { messages: { create: (request: unknown) => {
        requests.push(request);
        return Promise.resolve({ stop_reason: "end_turn", content: [{ type: "text", text }] });
    } } }
}) as unknown as ScenarioClient;

describe("spreadsheets", () => {
    test("reads what Excel saves", () => {
        const rows = readWorkbook(workbook);

        expect(rows.map(r => [r.sheet, r.number])).toEqual([1, 3, 4, 5, 6].map(number => [sheet, number]));
        expect(rows[1].cells).toEqual({ A: "ID", B: "Caso de uso", C: "Paso", D: "Resultado esperado" });
        expect(rows[2].cells.C).toBe("Crear una cuenta con el nombre Contoso");
        expect(rows[3].cells).toEqual({ C: "Poner la retención de crédito a Sí", D: "El límite de crédito se bloquea", F: "2026-12-31 18:00" });
        expect(rows[2].cells.F).toBe("2026-12-31");
        expect(rows[4].cells).toMatchObject({ D: "Aparece un error <en el campo>\nNombre de cuenta", E: "12.5", F: "1500" });
    });

    test("tells what to do with files which can't be read", () => {
        expect(() => readWorkbook(Buffer.from("no zip"))).toThrow("save it as .xlsx");
        expect(() => readWorkbook(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).toThrow("password");
        expect(() => readWorkbook(workbook.subarray(0, 3000))).toThrow("no valid Excel workbook");
    });

    test("reads CSV files of any country", () => {
        expect(readCsv(Buffer.from("\ufeffid;name\r\n1;\"a; \"\"b\"\"\nc\"\r\n\r\n2;d, e\r\n"))).toEqual([
            { sheet: "", number: 1, cells: { A: "id", B: "name" } },
            { sheet: "", number: 2, cells: { A: "1", B: "a; \"b\"\nc" } },
            { sheet: "", number: 4, cells: { A: "2", B: "d, e" } }
        ]);
        expect(readCsv(Buffer.from("id,acción\n1,x", "latin1"))[0].cells.B).toBe("acción");
    });
});

describe("splitUseCases", () => {
    test("takes the text from the rows, and makes ids unique and safe", async () => {
        const requests: Array<unknown> = [];
        const cases = await splitUseCases(readWorkbook(workbook), { client: answering(`\`\`\`json\n${JSON.stringify([
            { id: "CU 1", name: "Crear una cuenta", table: "account", sheet, header: 3, from: 4, to: 5 },
            { id: "CU/1", name: "Nombre obligatorio", table: null, sheet, header: 3, from: 6, to: 6 },
            { id: null, name: "Invented", sheet, header: 3, from: 90, to: 91 }
        ])}\n\`\`\``, requests) });

        expect(cases).toEqual([
            { id: "CU-1", name: "Crear una cuenta", table: "account", description: "ID: CU 1\nCaso de uso: Crear una cuenta\nPaso: Crear una cuenta con el nombre Contoso\nResultado esperado: La cuenta se guarda\nF: 2026-12-31\n\nPaso: Poner la retención de crédito a Sí\nResultado esperado: El límite de crédito se bloquea\nF: 2026-12-31 18:00" },
            { id: "CU-1-2", name: "Nombre obligatorio", description: expect.stringContaining("Guardar una cuenta sin nombre") }
        ]);
        expect(JSON.stringify(requests)).not.toContain("secreto");
    });

    test("fails clearly if there is nothing to test", async () => {
        await expect(splitUseCases([], { client: answering("[]") })).rejects.toThrow("no text");
        await expect(splitUseCases(readWorkbook(workbook), { client: answering("[]") })).rejects.toThrow("No use case was found");
        await expect(splitUseCases(readWorkbook(workbook), { client: answering("Sorry") })).rejects.toThrow("Try again");
    });
});
