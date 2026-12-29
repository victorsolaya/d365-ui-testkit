import type { Metadata } from "../xrm/Metadata";
import { foldText } from "../utils/Text";

const NUMBERS: Array<Array<string>> = [
    ["a", "an", "one", "un", "una", "uno", "ein", "eine", "einen", "einem", "einer", "une", "um", "uma"],
    ["two", "dos", "zwei", "deux", "dois", "duas"],
    ["three", "tres", "drei", "trois"],
    ["four", "cuatro", "vier", "quatre", "quatro"],
    ["five", "cinco", "funf", "cinq"]
];

const MAX_RECORDS = 50;

/**
 * Reads "3 contacts and an opportunity" as tables with their number of records. Table names in quotes may contain "and" and commas.
 */
export const parseRelated = (text: string): Array<{ table: string; count: number }> => text
    .split(/(?:\s*,\s*(?:(?:and|y|e|und|et)\s+)?|\s+(?:and|y|e|und|et)\s+)(?=(?:[^"]*"[^"]*")*[^"]*$)/i)
    .filter(part => part.trim())
    .map(part => {
        const [, amount, table] = /^(\S+)\s+(.+)$/.exec(part.trim()) ?? [];
        const count = /^\d+$/.test(amount ?? "") ? Number(amount) : NUMBERS.findIndex(words => words.includes(foldText(amount ?? ""))) + 1;

        if (!table || count < 1 || count > MAX_RECORDS) {
            throw new Error(`"${part.trim()}" needs a number from 1 to ${MAX_RECORDS} in front of the table, e.g. "3 contacts"`);
        }

        return { table: table.trim().replace(/^"(.*)"$/, "$1"), count };
    });

/** Lookups which are the usual relation between two tables, although there can be others */
const usualLookups = (parent: string) => ["parentcustomerid", "customerid", "regardingobjectid", `parent${parent}id`, `${parent}id`];

/**
 * Finds the lookup column which makes a record of one table belong to a record of another one
 */
export const findParentLookup = async (metadata: Pick<Metadata, "getLookupsTo">, child: string, parent: string, advice = "Create these records one by one with \"Create ... via API\", which names the column."): Promise<string> => {
    const lookups = await metadata.getLookupsTo(child, parent);
    const usual = usualLookups(parent).find(name => lookups.includes(name));

    if (usual) {
        return usual;
    }

    // Guessing would create records which look right but are related in the wrong way
    if (lookups.length !== 1) {
        throw new Error(lookups.length
            ? `${child} has several lookups to ${parent}: ${lookups.join(", ")}. ${advice}`
            : `${child} has no lookup to ${parent}. For many-to-many relationships, create the records with "Create ... via API" and link them with "Link ... with ... through ...".`);
    }

    return lookups[0];
};
