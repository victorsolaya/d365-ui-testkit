import { describe, expect, test } from "vitest";
import { defaultRegistry, parseFeature } from "../../src/natural";
import { selectByTables, tableNamesOf } from "../../src/natural/selection";
import { findParentLookup, parseRelated } from "../../src/natural/testData";

describe("Related test data", () => {
    test("reads numbers in all languages", () => {
        expect(parseRelated("3 contacts and an opportunity")).toEqual([{ table: "contacts", count: 3 }, { table: "opportunity", count: 1 }]);
        expect(parseRelated("tres contactos, una oportunidad y 2 casos").map(r => r.count)).toEqual([3, 1, 2]);
        expect(parseRelated("fünf Kontakten und einer Verkaufschance").map(r => r.count)).toEqual([5, 1]);
        expect(parseRelated("deux contacts et une opportunité").map(r => r.table)).toEqual(["contacts", "opportunité"]);
        expect(parseRelated("2 contactos e uma oportunidade").map(r => r.count)).toEqual([2, 1]);
        expect(parseRelated("2 \"Terms and Conditions\", and one task")).toEqual([{ table: "Terms and Conditions", count: 2 }, { table: "task", count: 1 }]);
        expect(() => parseRelated("1000 contacts")).toThrow("from 1 to 50");
        expect(() => parseRelated("0 contacts")).toThrow("from 1 to 50");
    });

    test("does not guess between several lookups", async () => {
        const metadata = (...lookups: Array<string>) => ({ getLookupsTo: () => Promise.resolve(lookups) });

        expect(await findParentLookup(metadata("msa_managingpartnerid", "parentcustomerid"), "contact", "account")).toBe("parentcustomerid");
        expect(await findParentLookup(metadata("new_projectref"), "new_task", "new_project")).toBe("new_projectref");
        await expect(findParentLookup(metadata("new_a", "new_b"), "new_task", "new_project")).rejects.toThrow("new_a, new_b");
        await expect(findParentLookup(metadata(), "new_task", "new_project")).rejects.toThrow("no lookup");
    });

    test("counts as using the related tables", () => {
        const feature = parseFeature("# F\n\n## S\n- Prepare an account with 3 contacts and an opportunity\n");

        expect(tableNamesOf(feature.scenarios[0], feature)).toEqual(["account", "contacts", "opportunity"]);
    });

    test("a number which is not known yet selects the scenario instead of failing", async () => {
        const feature = parseFeature("# F\n\n## S\n- Prepare an account with {{n}} contacts\n");
        const resolveEntity = (name: string) => name === "account" ? Promise.resolve({ logicalName: "account" }) : Promise.reject(new Error("unknown"));

        expect((await selectByTables([feature], ["incident"], { resolveEntity })).size).toBe(1);
    });

    test("other wordings are not taken for setting a field", () => {
        expect(defaultRegistry.match("Set up an account with 2 contacts")?.step.id).toBe("data.prepare");
        expect(defaultRegistry.match("Set up an account with 2 contacts as customer")?.args.name?.text).toBe("customer");
    });
});
