import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { FeatureResult, NaturalRunner, parseFeature, StepFailedError, toJUnit, UnknownStepError } from "../../src/natural";
import { startSession, TestSession } from "../helpers";

const failures = (result: FeatureResult) => result.scenarios
    .filter(s => s.status !== "passed")
    .map(s => `${s.name}: ${s.failedStep?.text}\n${s.error?.message}`);

const run = async (session: TestSession, markdown: string, options: ConstructorParameters<typeof NaturalRunner>[1] = {}) => {
    const runner = new NaturalRunner(session.xrmTest, { assertTimeout: 1500, ...options });

    return runner.runFeature(parseFeature(markdown, "test.d365.md", runner.isTableStep));
};

describe("Natural language steps in English", () => {
    let session: TestSession;

    beforeAll(async () => { session = await startSession(); });
    afterAll(async () => { await session?.close(); });

    test("runs scenarios covering all kinds of steps", async () => {
        const result = await run(session, `
---
app: Sales Hub
---
# Accounts

## Background
- Create a new account

## Create an account with all field types @smoke
- Fill in the form:
  - Account Name: Contoso {{random}}
  - Main Phone: "555 0100"
  - Relationship Type: Customer
  - Primary Contact: Jane Doe
- Open the Details tab
- Set Credit Limit to 50000.5
- Set Number of Employees to 42
- Select "DHL" in Shipping Method
- Select "Retail", "Public Sector" in Industry Tags
- Set Last On Hold Time to today
- Enter "Line one" in Description
- Save
- The record is saved
- Remember the record as customer
- Remember the value of Account Name as company
- Account Name is "Contoso {{random}}"
- Account Name is {{company}}
- Relationship Type is "Customer"
- Relationship Type is not "Partner"
- Primary Contact is "Jane Doe"
- Credit Limit is 50000.5
- Credit Limit is greater than 1000
- Credit Limit is at most 50000.5
- Number of Employees should be 42
- Shipping Method is "DHL"
- Industry Tags is "Retail", "Public Sector"
- Last On Hold Time is today
- Last On Hold Time is before tomorrow
- Description contains "LINE"
- Description starts with "Line"
- Main Phone is not empty
- Clear Main Phone
- Main Phone is empty
- The form has unsaved changes
- Save
- Open the list of accounts
- Open the record {{customer}}
- Account Name is {{company}}
- Main Phone has no value

### Cleanup
- Delete {{customer}} via API

## Business rules react to changes
- Open the tab Details
- Credit Limit is editable
- Set Credit Hold to Yes
- Credit Limit is locked
- Set Credit Hold to No
- Check that Credit Limit is not locked
- Credit Limit is optional
- The section "Partner Details" is hidden
- Go to the Summary tab
- Set Relationship Type to "Preferred Customer"
- Credit Limit is required
- Select "Partner" in Relationship Type
- The section "Partner Details" of tab Details is visible
- The tab Administration is hidden
- The Details tab is visible
- Shipping Method has the options "DHL", "FedEx"
- Shipping Method does not have the option "UPS"
- Saving fails with "Account Name"

## Buttons, dialogs and record state
- Set Account Name to "Buttons {{random}}"
- Save
- Remember the record as customer
- Click the button "Check Credit"
- Description is "Credit checked"
- Click on refresh
- The button "Deactivate" is visible
- The button "Activate" is not visible
- Deactivate the record
- The button "Activate" is visible
- Activate the record
- The button "Deactivate" is visible
- No dialog is open
- Delete the record

### Cleanup
- Delete {{customer}} via API

## Duplicates
- Set Account Name to "Duplicate Corp"
- Save and ignore duplicates
- The record is saved
- Remember the record as duplicate

### Cleanup
- Delete {{duplicate}} via API

## Existing records, lists and subgrids
- Open the account "Contoso"
- The subgrid Contacts has 2 records
- Contacts has at least 1 record
- The subgrid Opportunities is empty
- Open record 1 of the subgrid Contacts
- Last Name is not empty
- Company Name is "Contoso"
- Show all accounts
- The list shows at least 3 records
- Open the first record
- Account Name is not empty

## Test data via API
- Define variable company as "API {{random}}"
- Create an account via API as customer

  | Column | Value |
  | --- | --- |
  | name | {{company}} |
  | creditlimit | 1234 |
  | telephone1 | 0987654321 |

- Open the record {{customer}}
- Main Phone is "0987654321"
- Account Name is {{company}}
- Credit Limit is 1234
- Set Primary Contact to "John Smith"
- Save
- Primary Contact is "John Smith"
- Add a new record in the subgrid Contacts
- Set Last Name to "Subgrid {{random}}"
- Company Name is {{customer}}
- Save
- Remember the record as person
- Open the record {{customer}}
- The subgrid Contacts has 1 record

### Cleanup
- Delete {{person}} via API
- Delete {{customer}} via API
`);

        expect(failures(result)).toEqual([]);
        expect(result.scenarios.map(s => s.status)).toEqual(["passed", "passed", "passed", "passed", "passed", "passed"]);
    });

    test("reports failures, skips the remaining steps, still cleans up and takes a screenshot", async () => {
        const artifactsDir = await mkdtemp(path.join(tmpdir(), "d365-test-"));

        try {
            const result = await run(session, `
# Failures

## Wrong expectation @broken
- Create a new account
- Set Account Name to "Fails"
- Account Name is "Something else"
- Save

### Cleanup
- Wait 10 ms

## Skipped scenario @skip
- Save

## Typo in a field
- Create a new account
- Set Acount Name to "Typo"

## Typo in an option
- Create a new account
- Set Relationship Type to "Custmer"

## Locked field
- Create a new account
- Set Credit Hold to Yes
- Set Credit Limit to 5

## Unknown sentence
- Make me a coffee
`, { artifactsDir });

            const [wrong, skipped, typo, option, locked, unknown] = result.scenarios;

            expect(wrong.status).toBe("failed");
            expect(wrong.error?.message).toBe("Expected \"Account Name\" to be \"Something else\", but it is \"Fails\"");
            expect(wrong.steps.map(s => s.status)).toEqual(["passed", "passed", "failed", "skipped", "passed"]);
            expect(wrong.failedStep?.line).toBe(7);
            expect(wrong.screenshot && existsSync(wrong.screenshot)).toBe(true);

            expect(skipped.status).toBe("skipped");
            expect(typo.error?.message).toContain("Field \"Acount Name\" was not found on the account form");
            expect(typo.error?.message).toContain("Did you mean: \"Account Name\"");
            expect(option.error?.message).toContain("\"Custmer\" is not an option of 'customertypecode'. Did you mean: \"Customer\"");
            expect(locked.error?.message).toContain("users can't set a value like that");
            expect(unknown.error).toBeInstanceOf(UnknownStepError);

            const junit = toJUnit([result]);

            expect(junit).toContain("<testsuite name=\"Failures\" tests=\"6\" failures=\"5\" skipped=\"1\"");
            expect(junit).toContain("<failure message=\"Expected &quot;Account Name&quot; to be &quot;Something else&quot;, but it is &quot;Fails&quot;\"");
            expect(junit).toContain("<skipped/>");
        }
        finally {
            await rm(artifactsDir, { recursive: true, force: true });
        }
    });

    test("filters scenarios by tag and name", async () => {
        const feature = parseFeature("# Tags\n## One @smoke\n- Wait 1 ms\n## Two @slow\n- Wait 1 ms\n## Three\n- Wait 1 ms\n");
        const runner = new NaturalRunner(session.xrmTest);

        expect((await runner.runFeature(feature, { tags: ["smoke"] })).scenarios.map(s => s.name)).toEqual(["One"]);
        expect((await runner.runFeature(feature, { excludeTags: ["@slow"] })).scenarios.map(s => s.name)).toEqual(["One", "Three"]);
        expect((await runner.runFeature(feature, { name: "thr" })).scenarios.map(s => s.name)).toEqual(["Three"]);
    });

    test("returns to the app of the feature after a scenario switched to another one", async () => {
        const result = await run(session, `
---
app: Sales Hub
---
# Apps
## Switches
- Open the app "Customer Service Hub"
## Stays
- Wait 1 ms
`);

        expect(failures(result)).toEqual([]);
        expect(await session.xrmTest.page.locator("#app-name").textContent()).toBe("Sales Hub");
    });

    test("only closes the overflow menu if it was opened for looking up a button", async () => {
        const { page } = session.xrmTest;

        await session.xrmTest.Navigation.openRecordByName("account", "Contoso");
        await page.evaluate(() => {
            (window as any).escapes = 0;
            document.addEventListener("keydown", e => { (window as any).escapes += e.key === "Escape" ? 1 : 0; });
        });

        await session.xrmTest.runSteps("The button \"Deactivate\" is visible");
        expect(await page.evaluate(() => (window as any).escapes as number)).toBe(0);

        await session.xrmTest.runSteps("The button \"Assign\" is visible");
        expect(await page.locator("#__flyoutRootNode").isVisible()).toBe(false);
    });

    test("runs steps straight from code", async () => {
        await session.xrmTest.runSteps(`
            Create a new contact
            First Name is recommended
            Last Name is not recommended
            Fill in the form:
                First Name: Ada
                Last Name: Lovelace
            Full Name is "Ada Lovelace"
            Full Name is locked
        `);

        await session.xrmTest.runSteps(["Set Email to \"ada@example.com\"", "Email is \"ada@example.com\""]);

        const error = await session.xrmTest.runSteps("Full Name is \"Somebody else\"").catch((e: unknown) => e);

        expect(error).toBeInstanceOf(StepFailedError);
        expect((error as Error).message).toBe("Step failed: Full Name is \"Somebody else\"\nExpected \"Full Name\" to be \"Somebody else\", but it is \"Ada Lovelace\"");

        await session.xrmTest.Form.noSubmit();
    });

    test("understands labels of the other languages of the organization", async () => {
        // The user has D365 in English
        const result = await run(session, `
# Cuentas

## Etiquetas en español
- Crear una nueva cuenta
- Guardar falla con "Nombre de cuenta"
- Rellenar el formulario:
  - Nombre de cuenta: Contoso {{aleatorio}}
  - Tipo de relación: Cliente
  - Etiquetas de sector: Comercio, Finanzas
- Método de envío tiene las opciones "Aéreo", "DHL"
- Método de envío no tiene la opción "Socio"
- Pulsar el botón "Guardar"
- El registro está guardado
- Tipo de relación es "Cliente"
- Etiquetas de sector es "Finanzas", "Comercio"
- El subgrid Oportunidades tiene 0 registros
- El botón "Desactivar" es visible
- El botón "Eliminar" es visible
- Abrir la pestaña DETAILS_TAB

## La etiqueta del usuario gana
- Create a new account
- Set Relationship Type to Customer
- Relationship Type is "Cliente"

## Tab
- Create a new account
- Open the tab Resumen
`);

        expect(failures(result)).toEqual([expect.stringContaining("Available tabs: \"Summary\" (SUMMARY_TAB)")]);
    });

    test("tells that no form is open when a step needs one", async () => {
        await session.xrmTest.runSteps("Open the list of accounts");

        await expect(session.xrmTest.runSteps("Set Account Name to \"Contoso\"")).rejects.toThrow(/No form is open\. Open a record or the form for a new one first/);
        await expect(session.xrmTest.Form.describe()).rejects.toThrow(/No form is open/);
    });
});

describe("Natural language steps in Spanish", () => {
    let session: TestSession;

    beforeAll(async () => { session = await startSession({ language: "es" }); });
    afterAll(async () => { await session?.close(); });

    test("ejecuta escenarios escritos en español", async () => {
        const result = await run(session, `
---
app: Centro de ventas
---
# Cuentas

## Antecedentes
- Crear una nueva cuenta

## Crear una cuenta con todos los tipos de campo @smoke
- Rellenar el formulario:
  - Nombre de cuenta: Contoso {{aleatorio}}
  - Tipo de relación: Cliente
  - Contacto principal: Jane Doe
- Abrir la pestaña Detalles
- Poner Límite de crédito a 50000,5
- Escribir "42" en Número de empleados
- Poner "DHL" en Método de envío
- Seleccionar "Comercio", "Sector público" en Etiquetas de sector
- Establecer Última suspensión a mañana
- Guardar
- El registro está guardado
- Recordar el registro como cliente
- Nombre de cuenta es "Contoso {{aleatorio}}"
- Tipo de relación es "Cliente"
- El campo Contacto principal debe ser "Jane Doe"
- Límite de crédito es 50000,5
- Límite de crédito es mayor que 1000
- Número de empleados es 42
- Método de envío es "DHL"
- Etiquetas de sector es "Comercio", "Sector público"
- Última suspensión es mañana
- Última suspensión es posterior a hoy
- Teléfono principal está vacío
- Vaciar Número de empleados
- Número de empleados no tiene valor

### Limpieza
- Eliminar {{cliente}} por API

## Las reglas de negocio reaccionan a los cambios
- Abrir la pestaña Detalles
- Límite de crédito es editable
- Establecer Suspensión de crédito a Sí
- Límite de crédito está bloqueado
- Establecer Suspensión de crédito a No
- Comprobar que Límite de crédito ya no está bloqueado
- La sección "Detalles de socio" está oculta
- Seleccionar "Cliente preferido" en Tipo de relación
- Límite de crédito es obligatorio
- Seleccionar "Socio" en Tipo de relación
- La sección "Detalles de socio" de la pestaña Detalles es visible
- La pestaña Administración está oculta
- Método de envío tiene las opciones "DHL", "FedEx"
- Método de envío no tiene la opción "UPS"
- Guardar falla con "Nombre de cuenta"

## Botones, listas y subcuadrículas
- Abrir la cuenta "Contoso"
- Contactos tiene al menos 1 registro
- La subcuadrícula Oportunidades está vacía
- Pulsar el botón "Comprobar crédito"
- Descripción es "Crédito comprobado"
- El botón "Desactivar" es visible
- El botón "Activar" no es visible
- Abrir el primer registro de la subcuadrícula Contactos
- Apellidos no está vacío
- Mostrar todas las cuentas
- La lista muestra al menos 3 registros
- Abrir el registro 1 de la lista
- Nombre de cuenta no está vacío

## Datos de prueba por API
- Crear una cuenta por API como cliente
  | Columna | Valor |
  | --- | --- |
  | name | API {{aleatorio}} |
- Abrir el registro {{cliente}}
- Nombre de cuenta es "API {{aleatorio}}"
- Añadir un nuevo registro en la subcuadrícula Contactos
- Establecer Apellidos a "García"
- Guardar
- Recordar el registro como persona
- Abrir el registro {{cliente}}
- La subcuadrícula Contactos tiene 1 registro

### Limpieza
- Eliminar {{persona}} por API
- Eliminar {{cliente}} por API
`);

        expect(failures(result)).toEqual([]);
        expect(result.scenarios).toHaveLength(4);
    });
});
