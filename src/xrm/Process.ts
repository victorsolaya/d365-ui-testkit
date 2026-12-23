import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/** What D365 answers if a stage can't be left */
const REASONS: Record<string, string> = {
    crossEntity: "the next stage belongs to a record of another table, which has to be created or chosen first",
    end: "the active stage is already the last one",
    beginning: "the active stage is already the first one",
    invalid: "the stage is not the active one, or required steps have no value",
    unreachable: "the stage is on another path",
    dirtyForm: "the form has unsaved changes. Save first",
    preventDefault: "a script of the form prevented it",
    stageGate: "required steps of the stage have no value"
};

/**
 * Module for business process flows
 */
export class Process extends XrmModule {
    private run = async (action: "moveNext" | "movePrevious" | "finish"): Promise<void> => {
        await EnsureXrmGetter(this._page);

        const result = await this._page.evaluate((action) => new Promise<string>((resolve, reject) => {
            const process = (window.oss_FindXrm().Page.data as any)?.process;

            if (!process?.getActiveProcess()) {
                reject(new Error("The form has no active business process flow"));
            }
            else if (action === "finish") {
                process.setStatus("finished", (status: string) => resolve(status === "finished" ? "success" : status));
            }
            else {
                process[action](resolve);
            }
        }), action);

        if (result !== "success") {
            throw new Error(REASONS[result] ?? result);
        }

        await this.xrmUiTest.waitForIdleness();
    };

    /**
     * Gets the name of the active stage, in the language of the user
     *
     * @returns undefined if the form has no active business process flow
     */
    getActiveStage = async (): Promise<string | undefined> => {
        await EnsureXrmGetter(this._page);

        return this._page.evaluate(() => (window.oss_FindXrm().Page.data as any)?.process?.getActiveStage()?.getName() as string | undefined);
    };

    /**
     * Moves to the next stage. The record has to be saved.
     */
    moveNext = async (): Promise<void> => {
        try {
            await this.run("moveNext");
        }
        catch (e) {
            throw new RethrownError("Error when moving to the next stage", e);
        }
    };

    /**
     * Moves back to the previous stage
     */
    movePrevious = async (): Promise<void> => {
        try {
            await this.run("movePrevious");
        }
        catch (e) {
            throw new RethrownError("Error when moving to the previous stage", e);
        }
    };

    /**
     * Finishes the business process flow
     */
    finish = async (): Promise<void> => {
        try {
            await this.run("finish");
        }
        catch (e) {
            throw new RethrownError("Error when finishing the process", e);
        }
    };
}
