import type { Metadata } from "../xrm/Metadata";
import { defaultRegistry } from "./defaults";
import { parseRelated } from "./testData";
import type { StepRegistry } from "./registry";
import type { Feature, Scenario } from "./scenario";

const relatedTablesOf = (text: string): Array<string> => {
    try {
        return parseRelated(text).map(r => r.table);
    }
    catch {
        // Variables have no value yet. As a name which is not known, it makes the scenario run.
        return [text];
    }
};

/**
 * Collects the tables which the steps of a scenario name, as they are written
 */
export const tableNamesOf = (scenario: Scenario, feature: Feature, registry: StepRegistry = defaultRegistry): Array<string> => [...new Set(
    [...feature.background, ...scenario.steps, ...scenario.cleanup, ...feature.cleanup].flatMap(step => {
        const match = registry.match(step.text, feature.meta.language);

        return [...(match?.args.entity ? [match.args.entity.text] : []), ...(match?.step.id === "data.prepare" ? relatedTablesOf(match.args.related.text) : [])];
    })
)];

/**
 * Finds the scenarios which use one of the tables. Scenarios which don't name a table, or one which is not known, are always part of the result: running too much is better than missing something.
 *
 * @param tables Logical names of tables
 */
export const selectByTables = async (features: Array<Feature>, tables: Array<string>, metadata: Pick<Metadata, "resolveEntity">, registry?: StepRegistry): Promise<Set<Scenario>> => {
    const selected = new Set<Scenario>();

    for (const feature of features) {
        for (const scenario of feature.scenarios) {
            const names = tableNamesOf(scenario, feature, registry);
            const used = await Promise.all(names.map(name => metadata.resolveEntity(name).then(e => e.logicalName, () => undefined)));

            if (!used.length || used.some(name => !name || tables.includes(name))) {
                selected.add(scenario);
            }
        }
    }

    return selected;
};
