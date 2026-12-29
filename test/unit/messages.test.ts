import { expect, test } from "vitest";
import { translateMessage } from "../../src/utils/Messages";

const es = (text: string) => translateMessage(text, "es");

test("shows messages in Spanish, also those which are made of several", () => {
    expect(es("Expected \"Nombre de cuenta\" to be \"Fabrikam\", but it is \"Contoso\"")).toBe("Se esperaba que \"Nombre de cuenta\" fuera \"Fabrikam\", pero es \"Contoso\"");
    expect(es("Expected \"Límite\" to be required, but it is not on the form")).toBe("Se esperaba que \"Límite\" fuera obligatorio, pero es algo que no está en el formulario");
    expect(es("Field \"Se\" was not found on the account form, neither by label nor by logical name. Did you mean: \"Etiquetas\"?")).toBe("El campo \"Se\" no está en el formulario de account, ni por su nombre visible ni por su nombre lógico. Quizá querías decir: \"Etiquetas\"?");
    expect(es("There is no scenario at a.d365.md:7")).toBe("No hay ninguna prueba en a.d365.md:7");
    expect(es("Variable {{x}} is used before it is defined")).toBe("La variable {{x}} se usa antes de recordarla");
    expect(es("The variable {{cliente}} has no value. No variable was remembered yet. Built in: {{today}}")).toBe("La variable {{cliente}} no tiene valor. Todavía no se ha recordado ninguna. Siempre hay: {{today}}");
    expect(es("Error while saving: Falta el nombre (required fields without a value: Nombre)")).toBe("No se ha podido guardar: Falta el nombre (campos obligatorios sin valor: Nombre)");
    expect(es("\"hola\" is not an address. Copy it from the browser, e.g. https://yourorg.crm4.dynamics.com")).toMatch(/^"hola" no es una dirección/);
    expect(es("Expected \"X\" not to be shown on the dialog")).toBe("Se esperaba que \"X\" no se mostrara en el diálogo");
    expect(es("Expected a notification \"Límite\", but found: none (waited 5 seconds)")).toBe("Se esperaba una notificación \"Límite\", pero no hay ninguna (tras esperar 5 segundos)");
    expect(es("Expected the timeline to contain \"A\". Its entries: none")).toBe("Se esperaba que la escala de tiempo tuviera \"A\". Tiene: nada");
    expect(es("Looking at the form of account ...")).toBe("Leyendo el formulario de account ...");
    expect(es("2 of 3 test(s) are ready. Read them before you run them, they create and change records.")).toMatch(/^2 de 3 prueba\(s\) están listas/);
    expect(es("Failed to confirm the dialog, no matching button became available: locator.click: Timeout 60000ms exceeded.\nCall log:\n\u001b[2m  - waiting for locator('[id=x]')\u001b[22m")).toBe("No se ha podido confirmar el diálogo, porque no hay ningún botón para eso: Dynamics 365 no ha respondido en 60 segundos. Lo que había que usar no está en la pantalla, o algo lo tapa. Mira la imagen del fallo.");
});

test("does not take a translated part for another message", () => {
    expect(es("Error when searching the contact record 'Nadie Existe': No contact record named 'Nadie Existe' was found")).toBe("No se ha podido buscar el registro 'Nadie Existe' de contact: No hay ningún registro de contact que se llame 'Nadie Existe'");
    expect(es("\"50.000 €\" can be read in two ways. Write 50000 or 50.0000, depending on which one you mean")).toBe("\"50.000 €\" se puede leer de dos formas. Escribe 50000 o 50.0000, según lo que quieras decir");
});

test("does not translate names and values, and is fast with long texts", () => {
    expect(es("\"list\" is not an option of 'constructor'.")).toBe("\"list\" no es una opción de 'constructor'.");

    const start = Date.now();

    es(`Expected "A" to be "B", but it is "${"x".repeat(19_000)}"`);
    es("y".repeat(200_000));
    expect(Date.now() - start).toBeLessThan(1000);
});

test("leaves everything else as it is", () => {
    expect(es("Límite de crédito superado")).toBe("Límite de crédito superado");
    expect(translateMessage("Expected \"A\" to be \"B\", but it is \"C\"", "en")).toBe("Expected \"A\" to be \"B\", but it is \"C\"");
});
