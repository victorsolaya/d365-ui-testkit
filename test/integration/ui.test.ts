import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { main } from "../../src/cli";
import { parseEnvironmentUrl, startUi, UiServer } from "../../src/cli/ui";
import { XrmUiTest } from "../../src";

const root = path.resolve(__dirname, "..", "..");
const commands: Array<Array<string>> = [];
let folder: string;
let ui: UiServer;

beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "d365-ui-"));
    process.chdir(folder);
    ui = await startUi({
        execute: (args, onLine) => {
            commands.push(args);

            // Recording needs somebody who uses the app, see recorder.test.ts
            if (args[0] === "record") {
                return writeFile(args[1], "# Recorded\n\n## Recorded\n- Guardar\n").then(() => 0);
            }

            return main(args, { out: text => text.split("\n").forEach(onLine), err: text => text.split("\n").forEach(onLine) });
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

test("connects, runs and edits a scenario in the page", async () => {
    const xrm = new XrmUiTest();
    const [, , page] = await xrm.launch("chromium", { headless: true }, { locale: "es-ES" });

    try {
        await page.goto(ui.url);
        await page.getByRole("button", { name: "Empezar" }).click();
        await page.getByRole("button", { name: "Ejecutar: Crear una cuenta" }).waitFor();

        // Watching needs a screen, which build servers do not have
        await page.getByLabel("Ver el navegador").uncheck();
        await page.getByRole("button", { name: "Ejecutar: Crear una cuenta" }).click();
        await page.getByText("Todas correctas: 1").waitFor();

        expect(commands.at(-1)).toEqual(["run", `${path.join("scenarios", "cuentas.d365.md")}:6`, "--json", "--html", "--headless", "--fake"]);
        expect(await page.getByText("✓ Guardar").count()).toBe(1);

        // The report opens in a window of its own, with its pictures
        const [report] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Abrir informe" }).click()]);

        await report.locator("details").first().waitFor();
        await report.evaluate(() => document.querySelectorAll("details").forEach(d => { d.open = true; }));
        await report.waitForFunction(() => document.images.length > 0 && document.images[0].naturalWidth > 0);
        await report.close();

        await page.getByRole("button", { name: "Cuentas", exact: true }).click();
        await page.locator("#content").fill("# Cuentas\n\n## <b>Mal</b>\n- Gardar\n");
        await page.getByRole("button", { name: "Guardar", exact: true }).click();
        await page.locator("#problems").getByText("Gardar").waitFor();
        expect(await page.getByRole("button", { name: "Ejecutar: <b>Mal</b>" }).isDisabled()).toBe(true);
        expect(await readFile("scenarios/cuentas.d365.md", "utf8")).toContain("- Gardar");
        await page.getByRole("button", { name: "Cerrar" }).click();

        await page.getByRole("button", { name: "Grabar una prueba nueva" }).click();
        await page.getByRole("heading", { name: "recorded-1.d365.md" }).waitFor();
        expect(await page.locator("#content").inputValue()).toContain("- Guardar");
        await page.getByRole("button", { name: "Cerrar" }).click();

        await page.locator("#url").fill("https://contoso.crm4.dynamics.com/main.aspx?appid=11111111-2222-3333-4444-555555555555");
        await page.getByRole("button", { name: "Guardar dirección" }).click();
        await page.getByText("Aún no has iniciado sesión.").waitFor();
        expect(JSON.parse(await readFile("d365-test.config.json", "utf8"))).toMatchObject({ url: "https://contoso.crm4.dynamics.com", app: "11111111-2222-3333-4444-555555555555", language: "es" });

        // The session of one environment is not taken for the one of another
        await mkdir(".auth");
        await writeFile(".auth/contoso.crm4.dynamics.com.json", "{}");
        await page.reload();
        await page.getByText("Sesión iniciada el").waitFor();
        await page.locator("#url").fill("fabrikam.crm4.dynamics.com");
        await page.getByRole("button", { name: "Guardar dirección" }).click();
        await page.getByText("Aún no has iniciado sesión.").waitFor();
        expect(await page.getByRole("button", { name: "Ejecutar todas" }).isDisabled()).toBe(true);
    }
    finally {
        await xrm.close();
    }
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
    // A job which was refused does not block the next one
    expect((await call("/api/job", { method: "POST", body: { kind: "nonsense" } })).status).toBe(400);
});
