import { existsSync, statSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as path from "node:path";
import { defaultRegistry, defineStep } from "../natural/defaults";
import type { StepDefinition } from "../natural/types";
import type { D365TestConfig } from "./config";

/** Files which were loaded, with the ids of their steps and when they were changed */
const loaded = new Map<string, { changed: number; ids: Array<string> }>();
const load = createRequire(__filename);

/** Projects can be used without npm install, e.g. in the desktop program by somebody without Node.js. They get this package then. */
const resolver = Module as unknown as { _resolveFilename: (request: string, ...rest: Array<unknown>) => string };
const resolveFilename = resolver._resolveFilename;

resolver._resolveFilename = function (request, ...rest) {
    try {
        return resolveFilename.call(this, request, ...rest);
    }
    catch (e) {
        if (!/^d365-ui-testkit(\/|$)/.test(request) || rest[0] === module) {
            throw e;
        }

        return resolveFilename.call(this, request, module);
    }
};

/**
 * Loads the sentences of the project, from the JavaScript files which "steps" of the config names. Each one exports a step, or an array of them.
 * Files which changed are loaded again, those which are not part of the config any more are forgotten.
 */
export const loadCustomSteps = ({ steps = [] }: Pick<D365TestConfig, "steps">): void => {
    const files = steps.map(file => path.resolve(file));

    for (const [file, { changed, ids }] of loaded) {
        if (!files.includes(file) || !existsSync(file) || statSync(file).mtimeMs !== changed) {
            ids.forEach(id => defaultRegistry.unregister(id));
            loaded.delete(file);
            delete load.cache[file];
        }
    }

    for (const file of files.filter(f => !loaded.has(f))) {
        const ids: Array<string> = [];

        try {
            const changed = statSync(file).mtimeMs;
            const exported = load(file) as StepDefinition | Array<StepDefinition>;

            for (const step of [exported].flat()) {
                // Files which call defineStep themselves have added it already, if they use this very package
                if (!defaultRegistry.steps.includes(step)) {
                    defineStep(step);
                }

                ids.push(step.id);
            }

            loaded.set(file, { changed, ids });
        }
        catch (e) {
            ids.forEach(id => defaultRegistry.unregister(id));
            throw new Error(`The sentences of ${path.relative(process.cwd(), file)} can't be used: ${(e as Error).message.split("\n")[0]}`, { cause: e });
        }
    }
};
