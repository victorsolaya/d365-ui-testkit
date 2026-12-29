import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { PassThrough } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { main } from "../../src/cli";
import { followCommands } from "../../src/cli/control";
import { changeTitle } from "../../src/cli/files";
import { collectRun, isGreen, StoredRun, toWorkbook } from "../../src/cli/results";
import { readWorkbook } from "../../src/utils/Table";
import { parseEnvironmentUrl, startUi, UiServer } from "../../src/cli/ui";
import { XrmUiTest } from "../../src";

const root = path.resolve(__dirname, "..", "..");
const commands: Array<Array<string>> = [];
const opened: Array<string> = [];
let folder: string;
let ui: UiServer;

beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "d365-ui-"));
    process.chdir(folder);
    ui = await startUi({
        open: target => { opened.push(target); },
        execute: (args, onLine) => {
            commands.push(args);

            // Recording needs somebody who uses the app, see recorder.test.ts
            if (args[0] === "record") {
                return writeFile(args[1], "# Recorded\n\n## Recorded\n- Guardar\n").then(() => 0);
            }

            // Claude is not asked in tests, see generate.test.ts and cases.test.ts
            const option = (name: string) => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? "";

            if (args[0] === "generate") {
                return readFile(option("file"), "utf8").then(text => writeFile(option("out"), `# IA\n\n## ${text}\n- Gardar\n`)).then(() => 1);
            }

            if (args[0] === "import" && args.includes("--list")) {
                return writeFile(option("out"), JSON.stringify([{ id: "CU-1", name: "Crear <b>cuenta</b>", table: "account", description: "x" }, { id: "CU-2", name: "Otro", description: "y" }])).then(() => 0);
            }

            if (args[0] === "import") {
                return writeFile("scenarios/cu-1.d365.md", "# Importada\n\n## Importada\n- Guardar\n").then(() => 0);
            }

            // Signing in needs a person, it writes the session and tells which apps there are
            if (args[0] === "login") {
                onLine(JSON.stringify({ event: "apps", apps: [{ id: "11111111-1111-4111-8111-111111111111", name: "Sales <b>Hub</b>" }, { id: "22222222-2222-4222-8222-222222222222", name: "Service" }] }));
                return writeFile(".auth/fabrikam.crm4.dynamics.com.json", "{}").then(() => 0);
            }

            // The input of this process is not the one of a window, so nobody could pause or stop
            return main(args.filter(a => a !== "--live"), { out: text => text.split("\n").forEach(onLine), err: text => text.split("\n").forEach(onLine) });
        }
    });
});

afterAll(async () => {
    await ui.close();
    process.chdir(root);
    await rm(folder, { recursive: true, force: true });
});

const call = (route: string, { method = "GET", token = new URL(ui.url).hash.slice(1), host = new URL(ui.url).host, body }: { method?: string; token?: string; host?: string; body?: unknown } = {}) => new Promise<{ status?: number; text: string }>((resolve, reject) => {
    const { hostname, port } = new URL(ui.url);

    request({ hostname, port, path: route, method, headers: { host, "x-token": token } }, response => {
        let text = "";

        response.setEncoding("utf8").on("data", chunk => { text += chunk; }).on("end", () => resolve({ status: response.statusCode, text }));
    }).on("error", reject).end(body === undefined ? undefined : JSON.stringify(body));
});

test("understands addresses as they are copied from the browser", () => {
    expect(parseEnvironmentUrl(" https://contoso.crm4.dynamics.com/main.aspx?appid=11111111-2222-3333-4444-555555555555&pagetype=entitylist ")).toEqual({ url: "https://contoso.crm4.dynamics.com", app: "11111111-2222-3333-4444-555555555555" });
    expect(parseEnvironmentUrl("contoso.crm4.dynamics.com")).toEqual({ url: "https://contoso.crm4.dynamics.com", app: undefined });
    expect(() => parseEnvironmentUrl("http://contoso.crm4.dynamics.com")).toThrow("https://");
    expect(() => parseEnvironmentUrl("not an address")).toThrow("is not an address");
});

describe("The page", () => {
    let xrm: XrmUiTest;
    let page: Page;
    const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
    const config = async () => JSON.parse(await readFile("d365-test.config.json", "utf8"));

    beforeAll(async () => {
        xrm = new XrmUiTest();
        [, , page] = await xrm.launch("chromium", { headless: true }, { locale: "es-ES" });
        page.setDefaultTimeout(20_000);
        await page.goto(ui.url);
    });

    afterAll(async () => { await xrm.close(); });

    test("runs a test, and shows its result with pictures", async () => {
        await button("Empezar").click();
        await button("Ejecutar: Crear una cuenta").waitFor();

        // Watching needs a screen, which build servers do not have
        await page.getByLabel("Ver el navegador").uncheck();
        await button("Ejecutar: Crear una cuenta").click();
        await page.getByText("Todas correctas: 1").waitFor();

        expect(commands.at(-1)).toEqual(["run", `${path.join("scenarios", "cuentas.d365.md")}:6`, "--json", "--html", "--artifacts", expect.stringMatching(/reports[\\/]\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d$/), "--live", "--skip-invalid", "--headless", "--slow-mo", "250", "--fake"]);
        await page.locator("#result details details summary").first().click();
        await page.locator("#result img").first().waitFor();

        const folder = commands.at(-1)![5];

        await button("Abrir informe").click();
        await vi.waitFor(() => expect(opened).toEqual([path.resolve(folder, "report.html")]));
        expect(await readFile(opened[0], "utf8")).toContain("data:image/jpeg;base64,");
        expect(await readFile(opened[0], "utf8")).toContain("<h1>1 prueba(s) correctas</h1>");
        expect(Object.values(readWorkbook(await readFile(path.join(folder, "results.xlsx")))[1].cells)).toEqual(expect.arrayContaining(["Crear una cuenta", "Correcta", "Fake User"]));
        expect(await page.locator("#runs li").count()).toBe(1);
    });

    test("shows why a test failed, and corrects a wrong name", async () => {
        await button("Crear pruebas").click();
        await page.getByLabel("Nombre de la prueba:").fill("Límite de crédito");
        await button("Crear").click();
        await button("Texto").click();
        await page.locator("#content").fill("# Límite\n\n## <b>Límite</b>\n- Crear una nueva cuenta\n- Poner Nombre de cuentas a \"X\"\n");
        await button("Guardar y ejecutar").click();
        await page.getByText("Han fallado 1 de 1").waitFor();
        expect(await page.locator("#result b").count()).toBe(0);
        const before = await readFile("scenarios/limite-de-credito.d365.md", "utf8");

        // What is going to change can be seen before, and taken back
        await page.locator("#result .difference ins").getByText("Poner Nombre de cuenta a").waitFor();
        await button(/Cambiar «Nombre de cuentas»/).click();
        await page.getByText("Cambiado.").waitFor();
        expect(await readFile("scenarios/limite-de-credito.d365.md", "utf8")).toContain("- Poner Nombre de cuenta a \"X\"");
        await page.locator("#told").getByRole("button", { name: "Deshacer" }).click();
        await vi.waitFor(async () => expect(await readFile("scenarios/limite-de-credito.d365.md", "utf8")).toBe(before));
    });

    test("does not run a test which is not understood, and deletes it only into another folder", async () => {
        await writeFile("scenarios/mal.d365.md", "# Mal\n\n## <b>Mal</b>\n- Gardar\n");
        await page.reload();
        await button("Pruebas").click();
        await page.locator("#files").getByText("Gardar").waitFor();
        expect(await button("Ejecutar: <b>Mal</b>").isDisabled()).toBe(true);

        // Running all must not look like a success only because this one was left out
        await writeFile("scenarios/peor.d365.md", "# Peor\n\nNada\n");
        await page.reload();
        await page.locator("#find").fill("mal");
        await page.locator("#runAll").click();
        await page.getByText("Han fallado 1 de 1").waitFor();
        await page.locator("#result .error").getByText("No se ha ejecutado, porque hay frases del archivo que corregir").waitFor();
        expect((await call("/api/job", { method: "POST", body: { kind: "run", fake: true, targets: [{ file: path.join("scenarios", "cuentas.d365.md"), line: 6 }, { file: path.join("scenarios", "peor.d365.md") }] } })).text).toContain("no contiene ninguna prueba");

        const history = JSON.parse((await call("/api/state")).text) as { runs: Array<{ passed: number; failed: number; isGreen: boolean }> };

        expect(history.runs[0]).toMatchObject({ passed: 1, failed: 1, isGreen: false });
        await rm("scenarios/peor.d365.md");

        expect((await call(`/api/file?file=${encodeURIComponent(path.join("scenarios", "mal.d365.md"))}`, { method: "DELETE" })).status).toBe(200);
        expect(existsSync("scenarios/mal.d365.md")).toBe(false);
        expect(await readdir(".deleted")).toEqual([expect.stringMatching(/-mal\.d365\.md$/)]);
    });

    test("everything about a test can be edited without its text", async () => {
        const file = "scenarios/editar.d365.md";
        const content = "# Editar\n\n## Alta @rapida\n- Crear una nueva cuenta\n- Poner Nombre de cuenta a \"Contoso\"\n- Guardar\n\n### Ejemplos\n\n| ciudad | pais |\n| --- | --- |\n| Madrid | España |\n\n## Otra\n- Crear una nueva cuenta\n";
        const draft = () => page.locator("#content").inputValue();

        await writeFile(file, content);
        await page.reload();
        await button("Pruebas").click();
        await button("Editar: Editar").click();

        // The table of examples
        await page.getByLabel("ciudad 1").fill("Lima | Perú");
        expect(await draft()).toContain("| Lima \\| Perú | España |");
        await button("+ Fila").click();
        await page.getByLabel("pais 2").fill("Chile");
        expect(await draft()).toContain("|  | Chile |\n\n## Otra");

        // Scenarios
        await button("Duplicar: Alta").click();
        expect(await draft()).toContain("## Alta 2 @rapida\n- Crear una nueva cuenta");
        await button("Eliminar: Alta 2").click();
        await button("Etiquetas: Otra").click();
        await page.locator("#askValue").fill("ventas, @alta");
        await page.locator("#askOk").click();
        await vi.waitFor(async () => expect(await draft()).toContain("## Otra @ventas @alta"));
        expect(await draft()).not.toContain("Alta 2");
        await button("Deshacer").click();
        expect(await draft()).toContain("## Otra\n");

        // Nothing stays in the environment
        await page.locator("#hints").getByText("«Alta» crea registros").waitFor();
        await button("Borrarlos al terminar: Alta").click();
        expect(await draft()).toContain("|  | Chile |\n\n### Limpieza\n- Borrar todos los datos de prueba\n\n## Otra");
        await page.locator("#hints .notice").waitFor({ state: "detached" });

        // Values which look like a part of the sentence are quoted
        await button("Editar el paso: Poner Nombre de cuenta a \"Contoso\"").click();
        await page.locator("#slots input").nth(1).fill("30\" a B");
        await page.locator("#keepStep").click();
        await vi.waitFor(async () => expect(await draft()).toContain("- Poner Nombre de cuenta a “30\" a B”"));

        // It can be changed again, and quotes in the middle are a part of the value as well
        await button("Editar el paso: Poner Nombre de cuenta a “30\" a B”").click();
        expect(await page.locator("#slots input").nth(1).inputValue()).toBe("30\" a B");
        await page.locator("#slots input").nth(1).fill("Tubo \"XL\" rojo");
        await page.locator("#keepStep").click();
        await vi.waitFor(async () => expect(await draft()).toMatch(/- Poner Nombre de cuenta a “?Tubo "XL" rojo”?\n/));
        await button("Insertar un paso debajo: Guardar").click();
        await page.locator("#search").fill("pantallazo");
        await page.locator("#steps button").first().waitFor();
        await page.locator("#search").fill("xyzxyz");
        await page.getByText("Ninguna frase coincide.").waitFor();
        await page.locator("#closePicker").click();
        await page.keyboard.press("Control+s");
        await page.locator("#saved").getByText("Guardado").waitFor();
        expect((await readFile(file, "utf8")).replaceAll("\r\n", "\n")).toBe(await draft());

        // What is written while it is saved stays, and is not taken as saved
        await page.route("**/api/file", async route => {
            await sleep(route.request().method() === "PUT" ? 500 : 0);
            await route.continue();
        });
        await page.getByLabel("pais 2").fill("Uno");
        await page.keyboard.press("Control+s");
        await page.getByLabel("pais 2").fill("Dos");
        await vi.waitFor(async () => expect(await readFile(file, "utf8")).toContain("Uno"));
        await sleep(300);
        expect(await draft()).toContain("| Dos |");
        expect(await page.evaluate("isChanged()")).toBe(true);
        await page.unroute("**/api/file");

        // Undo takes back what was written as text on its own
        const before = await draft();

        await page.evaluate("switchTo(true)");
        await page.locator("#content").fill(`${before}\n## Texto\n- Guardar\n`);
        await page.evaluate("switchTo(false)");
        await button("Deshacer").click();
        expect(await draft()).toBe(before);
        await page.keyboard.press("Control+s");
        await page.locator("#saved").getByText("Guardado").waitFor();
        await button("Cerrar").click();
        await rm(file);
    });

    test("shows notes, and keeps quotes which somebody enters into cells", async () => {
        const file = "scenarios/comillas.d365.md";
        const draft = () => page.locator("#content").inputValue();

        await writeFile(file, "# Comillas\n\n## Alta\n> Se ha omitido: el precio\n\n- Crear una nueva cuenta\n- Rellenar el formulario:\n  - Nombre de cuenta: \"Contoso\"\n- Guardar\n- Eliminar el registro\n\n### Ejemplos\n\n| texto |\n| --- |\n| \"Uno\" |\n");
        await page.reload();
        await button("Pruebas").click();
        await button("Editar: Comillas").click();
        await page.getByText("Se ha omitido: el precio").waitFor();

        const cell = page.getByLabel("texto 1");

        expect(await cell.inputValue()).toBe("Uno");
        await cell.fill("\"Todo\"");
        expect(await draft()).toContain("| “\"Todo\"” |");
        await button("Editar el paso: Rellenar el formulario:").click();

        const value = page.locator("#rows .pair input").nth(1);

        expect(await value.inputValue()).toBe("Contoso");
        await value.fill("“A” y \"B\"");
        await page.getByText("En los campos de opciones, son varios valores: A · B").waitFor();
        await value.fill("\"Todo\"");
        await button("Aplicar").click();
        await vi.waitFor(async () => expect(await draft()).toContain("  - Nombre de cuenta: “\"Todo\"”"));
        await button("Guardar y ejecutar").click();
        await page.getByText("Todas correctas: 1").waitFor();
        await page.locator("#result").getByText("Se ha omitido: el precio").waitFor();
        await rm(file);
    });

    test("tells apart what ran, what did not, and whose result it is", async () => {
        const file = "scenarios/doble.d365.md";

        await writeFile(file, "# Doble\n\n## Alta\n- Crear una nueva cuenta\n\n## Alta\n- Nombre de cuenta es \"X\"\n\n## Con <n> @only\n- Crear una nueva cuenta\n- Poner Límite de crédito a \"<n>\"\n\n### Ejemplos\n\n| n |\n| --- |\n| 50.000 € |\n| 50000 |\n");
        await page.reload();
        await button("Pruebas").click();
        await page.locator("#find").fill("doble");
        expect(await page.locator("#files .scenario").allInnerTexts()).toEqual([expect.stringContaining("Alta"), expect.stringContaining("Alta"), expect.stringContaining("Con <n>")]);
        await page.locator("#runAll").click();
        await page.locator("#result h2").getByText("Han fallado 1 de 2").waitFor();
        await page.getByText("Sin ejecutar: 2").waitFor();
        await page.locator("#result .error").getByText("\"50.000 €\" se puede leer de dos formas. Escribe 50000 o 50.0000").first().waitFor();
        await rm(file);
    });

    test("shows what looks different, and accepts the new look", async () => {
        const file = "scenarios/aspecto.d365.md";
        const picture = path.join("__screenshots__", "alta.png");

        await writeFile(file, "# Aspecto\n\n## Aspecto\n- Crear una nueva cuenta\n- El formulario se ve como \"alta\"\n");
        await page.reload();
        await button("Ejecutar: Aspecto").click();
        await page.locator("#result .error").getByText("Todavía no había ninguna imagen con la que comparar").first().waitFor();
        expect(existsSync(picture)).toBe(true);

        // Another picture stands for a form which looked different
        const folder = path.join("reports", (await readdir("reports")).filter(f => f.includes("_")).sort().at(-1)!);

        await copyFile(path.join(folder, (await readdir(folder)).find(f => f.endsWith(".png"))!), picture);
        await button("Ejecutar otra vez").click();
        await page.locator("#result .error").getByText("El formulario no se ve como en").first().waitFor();
        await page.waitForFunction(() => (document.querySelector("img[alt^='Lo que ha cambiado']") as HTMLImageElement | null)?.naturalWidth);
        await button("Aceptar el nuevo aspecto: Aspecto").click();
        await page.locator("#ask1").getByRole("button", { name: "Aceptar el nuevo aspecto" }).click();
        await page.getByText("Todas correctas: 1").waitFor();
        await button("Ejecutar otra vez").click();
        await page.getByText("Todas correctas: 1").waitFor();
        await rm(file);
    });

    test("records a test, lets the AI write one, and imports use cases", async () => {
        await button("Crear pruebas").click();
        await button("Grabar una prueba nueva").click();
        await page.locator("#askValue").fill("Alta rápida");
        await button("Aplicar").click();
        await page.locator("#editor").waitFor();
        expect(await readFile("scenarios/recorded-1.d365.md", "utf8")).toBe("# Alta rápida\n\n## Alta rápida\n- Guardar\n");

        // The test opens even if a sentence has to be corrected
        await button("Crear pruebas").click();
        await page.locator("#description").fill("--headed Límite de crédito");
        await page.locator("#table").fill("account");
        await button("Escríbeme la prueba").click();
        await page.locator("#editor").getByText("Gardar").first().waitFor();
        expect(commands.at(-1)).toEqual(["generate", expect.stringMatching(/^--file=/), expect.stringMatching(/^--out=scenarios.*headed-limite-de-credito/), "--table=account", "--fake"]);
        expect(existsSync(commands.at(-1)![1].slice(7))).toBe(false);

        // Only the chosen use cases become tests
        await button("Crear pruebas").click();
        await page.locator("#excel").setInputFiles(path.join(root, "test", "fixtures", "use-cases.xlsx"));
        await page.getByRole("heading", { name: "Casos de uso encontrados: 2" }).waitFor();
        await page.getByLabel("CU-2 · Otro").uncheck();
        expect(await page.getByLabel("CU-1 · Crear <b>cuenta</b> (account)").isChecked()).toBe(true);
        await button("Escribir las pruebas").click();
        await vi.waitFor(() => expect(commands.at(-1)).toEqual(["import", `${path.join("use-cases", "use-cases.xlsx")}.json`, "--only=CU-1", "--fake"]));
        expect(await readFile("use-cases/use-cases.xlsx")).toEqual(await readFile(path.join(root, "test", "fixtures", "use-cases.xlsx")));
    });

    test("keeps the settings", async () => {
        // The page changes once the import is over
        await page.getByText("Pruebas escritas: 1").waitFor();
        await button("Ajustes").click();
        await page.locator("#timeout").fill("50");
        await button("Pruebas").click();
        await page.getByText("¿Guardarlos antes de salir de los ajustes?").waitFor();
        await page.keyboard.press("Escape");
        expect(await page.locator("#timeout").inputValue()).toBe("50");
        await button("Pruebas").click();
        await page.getByText("¿Guardarlos antes de salir de los ajustes?").waitFor();
        await page.keyboard.press("Enter");
        await page.locator("#runAll").waitFor();
        expect(await config()).toMatchObject({ timeout: 50_000 });
        await button("Ajustes").click();
        await page.locator("#artifactsDir").fill("mis vídeos");
        await page.locator("#timeout").fill("45");
        await page.locator("#options").getByRole("button", { name: "Guardar" }).click();
        await page.getByText("Guardado.", { exact: true }).waitFor();
        expect(await config()).toMatchObject({ artifactsDir: path.resolve("mis vídeos"), timeout: 45_000 });
    });

    test("loads tests in code from another folder, shows them, and runs them with their pictures", async () => {
        const other = await mkdtemp(path.join(tmpdir(), "d365-code-"));
        const file = path.join(other, "tests", "portal.spec.ts");
        const isShown = (name: string) => page.locator("#files").getByText(name).isVisible();

        try {
            await mkdir(path.dirname(file));
            await writeFile(file, [
                "import { test, expect } from \"@playwright/test\";", "",
                "test(\"greets @web\", async ({ page }) => {",
                "    await test.step(\"Open the page\", () => page.setContent(\"<h1>Hello</h1>\"));",
                "    expect(process.env.D365_UI_TEST_PASSWORD).toBeUndefined();",
                "    await expect(page.locator(\"h1\")).toHaveText(\"Hello\", { timeout: 500 });",
                "});", "",
                "test(\"has another title\", async ({ page }) => {",
                "    await page.setContent(\"<h1>Hello</h1>\");",
                "    await expect(page.locator(\"h1\")).toHaveText(\"Bye\", { timeout: 500 });",
                "});", ""
            ].join("\r\n"));

            await page.locator("nav").getByRole("button", { name: "Pruebas", exact: true }).click();

            // A folder without tests is refused
            await mkdir(path.join(other, "empty"));
            await button("Cargar pruebas de otra carpeta").click();
            await page.locator("#askValue").fill(path.join(other, "empty"));
            await page.locator("#askOk").click();
            await page.getByText("No hay pruebas en").waitFor();

            // Another project has sentences of its own, which this one does not know
            const own = path.join(other, "own");

            await mkdir(path.join(own, "cases"), { recursive: true });
            await writeFile(path.join(own, "d365-test.config.json"), "{}");
            await writeFile(path.join(own, "cases", "x.d365.md"), "# X\n\n## X\n- Guardar\n");
            await button("Cargar pruebas de otra carpeta").click();
            await page.locator("#askValue").fill(path.join(own, "cases"));
            await page.locator("#askOk").click();
            await page.getByText("es un proyecto propio").waitFor();
            expect((await config()).scenarios ?? []).not.toContain(path.join(own, "cases"));
            await rm(own, { recursive: true });

            await button("Cargar pruebas de otra carpeta").click();
            await page.locator("#askValue").fill(other);
            await page.locator("#askOk").click();
            await page.getByText("Pruebas cargadas: 2").waitFor();
            expect((await config()).codeTests).toEqual([".", other]);

            // Shown as code, at the line of the test
            await button("has another title").click();
            await vi.waitFor(async () => expect(await page.locator("#content").inputValue()).toContain("test(\"has another title\""));
            expect(await page.locator("#content").evaluate((area: HTMLTextAreaElement) => area.value.slice(0, area.selectionStart).split("\n").length)).toBe(9);
            expect(await page.locator("#changeTest").isVisible()).toBe(false);
            await page.locator("#content").fill((await page.locator("#content").inputValue()).replace("Bye", "Good bye"));
            // Enter keeps the work
            await button("Cerrar").click();
            await page.getByText("Hay cambios sin guardar").waitFor();
            await page.keyboard.press("Enter");
            await vi.waitFor(() => expect(page.locator("#editor").isVisible()).resolves.toBe(false));
            // Its line endings stay as they were
            expect(await readFile(file, "utf8")).toMatch(/Good bye[^\n]*\r\n/);
            expect(await readFile(file, "utf8")).not.toMatch(/[^\r]\n/);

            process.env.D365_UI_TEST_PASSWORD = "secret-of-the-window";
            process.env.D365_UI_TEST_SAVED_CREDENTIALS = "1";
            await button("Ejecutar el archivo: portal.spec.ts").click();
            await page.getByText("Han fallado 1 de 2").waitFor();
            expect(commands.at(-1)).toContain(file);
            await page.locator("#result").getByText("toHaveText(\"Good bye\"").first().waitFor();
            await page.locator("#result img").first().waitFor();
            await button("Abrir informe de Playwright").click();
            await vi.waitFor(() => expect(opened.at(-1)).toContain(path.join("playwright-report", "index.html")));

            const run = JSON.parse(await readFile(path.join(path.dirname(path.dirname(opened.at(-1)!)), "run.json"), "utf8")) as StoredRun;

            expect(run.scenarios.map(s => [s.name, s.status, s.tags, s.file])).toEqual([["greets @web", "passed", ["@web"], file], ["has another title", "failed", [], file]]);
            expect(run.scenarios[0].steps[0]).toMatchObject({ text: "Open the page", status: "passed" });
            expect(JSON.stringify(run)).not.toContain("secret-of-the-window");

            // The address in a playwright.config can be a part of one only
            const odd = path.join(path.dirname(path.dirname(path.dirname(opened.at(-1)!))), "2020-01-01_00-00-00");

            await mkdir(odd);
            await writeFile(path.join(odd, "run.json"), JSON.stringify({ ...run, id: path.basename(odd), environment: "/app" }));
            await page.reload();
            await button("Resultados").click();
            await page.locator("#runs").getByText("1/2 · /app").waitFor();
            await rm(odd, { recursive: true });

            await page.locator("nav").getByRole("button", { name: "Pruebas", exact: true }).click();
            await page.locator("#files .scenario", { hasText: "has another title" }).getByText("✗").waitFor();
            await button(`Dejar de mostrar: ${other}`).click();
            await vi.waitFor(async () => expect(await isShown("greets @web")).toBe(false));
            expect(existsSync(file)).toBe(true);
        }
        finally {
            delete process.env.D365_UI_TEST_PASSWORD;
            delete process.env.D365_UI_TEST_SAVED_CREDENTIALS;
            await rm(other, { recursive: true, force: true, maxRetries: 5 });
        }
    });

    test("connects to an environment, with a session of its own", async () => {
        await button("Inicio").click();
        await page.locator("#url").fill("https://contoso.crm4.dynamics.com/main.aspx?appid=11111111-2222-3333-4444-555555555555");
        await page.locator("#save").click();
        await page.getByText("Aún no has iniciado sesión.").waitFor();
        expect(await config()).toMatchObject({ url: "https://contoso.crm4.dynamics.com", app: "11111111-2222-3333-4444-555555555555", language: "es" });

        // The session of one environment is not taken for the one of another
        await mkdir(".auth", { recursive: true });
        await writeFile(".auth/contoso.crm4.dynamics.com.json", "{}");
        await page.reload();
        await button("Inicio").click();
        await page.getByText("Sesión iniciada el").waitFor();
        await page.locator("#url").fill("fabrikam.crm4.dynamics.com");
        await page.locator("#save").click();
        await page.getByText("Siguiente: inicia sesión").waitFor();
        await button("Pruebas").click();
        expect(await page.locator("#runAll").isDisabled()).toBe(true);

        await button("Inicio").click();
        await page.locator("#login").click();
        await page.getByText("Siguiente: elige la aplicación").waitFor();
        await page.locator("#app").selectOption({ label: "Sales <b>Hub</b>" });
        await page.getByText("Listo: ejecuta o crea una prueba").waitFor();
        expect(await config()).toMatchObject({ url: "https://fabrikam.crm4.dynamics.com", app: "11111111-1111-4111-8111-111111111111" });

        await page.locator("#language").selectOption("en");
        await page.getByText("Ready: run or create a test").waitFor();
        expect(await config()).toMatchObject({ language: "en" });
    });
});

test("a run can be paused, continued step by step and stopped, but always cleans up", async () => {
    const input = new PassThrough();
    let pauses = 0;
    const control = followCommands(input, () => { pauses++; });
    let done = 0;
    const step = () => control.beforeStep("scenario").then(() => { done++; });
    const tick = () => new Promise(resolve => setTimeout(resolve, 20));

    await step();
    input.write("pause\n");
    await tick();

    const second = step();

    await tick();
    expect([done, pauses]).toEqual([1, 1]);
    input.write("next\n");
    await second;

    const third = step();

    await tick();
    expect([done, pauses]).toEqual([2, 2]);
    input.write("stop\n");
    await expect(third).rejects.toThrow("Stopped by the user");
    await control.beforeStep("cleanup");
    expect(control.isStopped()).toBe(true);
    control.close();
});

test("only a run which did everything and passed counts as a success", async () => {
    const scenario = (status: string) => ({ name: "A", feature: "F", line: 1, tags: [], status, durationMs: 1, steps: [] }) as unknown as StoredRun["scenarios"][number];
    const green = (statuses: Array<string>, end = {}) => isGreen({ id: "x", durationMs: 1, code: 0, ...end, scenarios: statuses.map(scenario) });

    expect(green(["passed", "skipped"])).toBe(true);
    expect([green([]), green(["skipped"]), green(["passed", "stopped"]), green(["passed"], { stopped: true }), green(["passed"], { code: 1 })]).toEqual([false, false, false, false, false]);

    // A line which was cut when the process ended
    const folder = await mkdtemp(path.join(tmpdir(), "d365-run-"));
    const run = collectRun(folder, {});

    run.add("{\"event\":\"scenarioStart\",\"name\":\"A\",\"line\":1}");
    run.add("{\"event\":\"step\",\"st");
    await run.save({ code: 1, stopped: true });
    expect(JSON.parse(await readFile(path.join(folder, "run.json"), "utf8"))).toMatchObject({ code: 1, stopped: true, scenarios: [{ status: "stopped" }] });
});

test("a broken config file is a message and not the end", async () => {
    const before = await readFile("d365-test.config.json", "utf8").catch(() => undefined);

    await writeFile("d365-test.config.json", "{ \"language\": \"es\", }");
    expect((await call("/api/state")).text).toContain("d365-test.config.json");
    await (before === undefined ? rm("d365-test.config.json") : writeFile("d365-test.config.json", before));
    expect((await call("/api/state")).status).toBe(200);
});

test("does not overwrite what another program changed", async () => {
    const file = path.join("scenarios", "outside.d365.md");
    const put = (before?: string) => call("/api/file", { method: "PUT", body: { file, content: "# Mine\n\n## A\n- Save\n", before } });

    await writeFile(file, "# Theirs\r\n\r\n## A\r\n- Save\r\n");
    expect((await put("# Before\n")).status).toBe(409);
    expect(await readFile(file, "utf8")).toContain("Theirs");
    expect((await put("# Theirs\n\n## A\n- Save\n")).status).toBe(200);
    await rm(file);
});

test("a new title leaves comments of the front matter alone", () => {
    expect(changeTitle("---\r\n# note\r\napp: x\r\n---\r\n# Old\r\n", () => "# New")).toBe("---\r\n# note\r\napp: x\r\n---\r\n# New\r\n");
    expect(changeTitle("---\n---\n# Old", () => "# New")).toBe("---\n---\n# New");
});

test("the results are a workbook with texts, numbers and accents", () => {
    const workbook = toWorkbook({ id: "x", durationMs: 0, scenarios: [{ name: "=cmd|' /C calc'!A0", feature: "Límite <\"q\"> & más", line: 1, tags: ["@a"], status: "failed", error: "Unknown error", durationMs: 1500, steps: [] }] }, "es");
    const [titles, row] = readWorkbook(workbook).map(r => r.cells);

    expect(titles).toMatchObject({ A: "Etiquetas", B: "Prueba", E: "Resultado", F: "Segundos", H: "Error" });
    expect(row).toMatchObject({ A: "a", B: "=cmd|' /C calc'!A0", C: "Límite <\"q\"> & más", E: "Ha fallado", F: "1.5", H: "Error desconocido" });
    expect(workbook.toString("utf8")).not.toContain("<f>");
});

test("only answers its own page, and only gives access to scenarios", async () => {
    expect((await call("/api/state", { token: "wrong" })).status).toBe(403);
    expect((await call("/api/job", { method: "POST", token: "", body: { kind: "run" } })).status).toBe(403);
    expect((await call("/api/state", { host: "evil.example" })).status).toBe(403);
    expect((await call("/api/state")).status).toBe(200);

    await writeFile("secret.json", "{}");

    for (const file of ["secret.json", "../secret.json", path.resolve("secret.json"), "--config"]) {
        expect((await call(`/api/file?file=${encodeURIComponent(file)}`)).status).toBe(404);
        expect((await call("/api/file", { method: "PUT", body: { file, content: "x" } })).status).toBe(404);
        expect((await call("/api/job", { method: "POST", body: { kind: "run", file } })).status).toBe(404);
    }

    expect(await readFile("secret.json", "utf8")).toBe("{}");
    expect((await call("/api/upload?name=..%2F..%2Fevil.js", { method: "POST", body: {} })).status).toBe(400);
    expect((await call("/api/cases?file=..%2Fsecret.json")).status).toBe(404);
    expect((await call("/api/report", { method: "POST", body: { id: ".." } })).status).toBe(404);
    // A job which was refused does not block the next one
    expect((await call("/api/job", { method: "POST", body: { kind: "nonsense" } })).status).toBe(400);
});
