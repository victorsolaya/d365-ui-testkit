import { StepRegistry } from "./registry";
import { builtInSteps } from "./steps";
import type { StepDefinition } from "./types";

/**
 * The registry which is used when you don't pass your own: all built in steps plus what you added with defineStep
 */
export const defaultRegistry = new StepRegistry(builtInSteps);

/**
 * Adds your own sentence to the default registry. Custom steps are tried before the built in ones, so they can override them.
 *
 * @example
 * defineStep({
 *     id: "custom.approve",
 *     category: "other",
 *     description: { en: "Approves the open quote", es: "Aprueba la oferta abierta" },
 *     patterns: { en: ["approve ~quote"], es: ["aprobar ~oferta"] },
 *     examples: { en: ["Approve the quote"], es: ["Aprobar la oferta"] },
 *     run: async ({ xrm }) => {
 *         await xrm.Button.click({ byLabel: "Approve" });
 *         await xrm.Dialog.confirm();
 *     }
 * });
 */
export const defineStep = (step: StepDefinition): void => {
    defaultRegistry.register(step, "first");
};
