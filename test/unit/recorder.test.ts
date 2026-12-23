import { expect, test } from "vitest";
import { describeChanges, PageSnapshot } from "../../src/natural";

const form = (id: string, isDirty: boolean, name: string | null, locked = false): PageSnapshot => ({
    form: {
        entityName: "account", id, formType: id ? 2 : 1, isDirty, tabs: [],
        attributes: [
            { name: "name", type: "string", requiredLevel: "none", value: name, isDirty, controls: ["name"] },
            { name: "city", type: "string", requiredLevel: "none", value: null, isDirty: false, controls: ["city"] }
        ],
        controls: [
            { name: "name", label: "Account Name", type: "standard", attribute: "name", visible: true, disabled: false },
            { name: "city", label: "City", type: "standard", attribute: "city", visible: true, disabled: locked }
        ]
    }
});

const touched = new Set(["name"]);

test("a new record is saved once, although D365 cleans the form before it sets the id", () => {
    expect(describeChanges(form("", true, "A"), form("", false, "A"), { touched })).toEqual(["Save"]);
    expect(describeChanges(form("", false, "A"), form("1", false, "A"), { touched })).toEqual([]);
    expect(describeChanges(form("", true, "A"), form("1", false, "A"), { touched })).toEqual(["Save"]);
});

test("a control may have another name than its column", () => {
    const renamed = (value: string | null) => {
        const page = form("1", !!value, value);

        page.form!.attributes[0].controls = ["ct_name", "name"];
        return page;
    };

    expect(describeChanges(renamed(null), renamed("A"), { touched: new Set(["ct_name"]) })).toEqual(["Set \"Account Name\" to \"A\""]);
});

test("effects only count after the user did something", () => {
    expect(describeChanges(form("", false, null), form("", false, null, true))).toEqual([]);
    expect(describeChanges(form("", false, null), form("", true, "A", true), { touched })).toEqual(["Set \"Account Name\" to \"A\"", "\"City\" is locked"]);
});

test("pages which a button opened are its effect", () => {
    expect(describeChanges({ list: "account" }, form("1", false, "A"))).toEqual(["Open the account \"A\""]);
    expect(describeChanges({ list: "account" }, form("1", false, "A"), { afterButton: true })).toEqual([]);
    expect(describeChanges(form("1", false, "A"), { list: "account" }, { language: "es", tableName: () => "cuentas" })).toEqual(["Abrir la lista de cuentas"]);
});
