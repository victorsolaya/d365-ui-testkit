import { RethrownError } from "../utils/RethrownError";
import { foldText } from "../utils/Text";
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
     * Moves forward or back until a stage is active. The record has to be saved.
     *
     * @param stage Name of the stage, in the language of the user
     */
    moveTo = async (stage: string): Promise<void> => {
        await EnsureXrmGetter(this._page);

        const { names, active } = await this._page.evaluate(() => {
            const process = (window.oss_FindXrm().Page.data as any)?.process;
            const names: Array<string> = [];

            process?.getActivePath()?.forEach((s: any) => names.push(s.getName()));

            return { names, active: process?.getActiveStage()?.getName() as string | undefined };
        });
        const indexOf = (name = "") => names.findIndex(n => foldText(n) === foldText(name));

        if (indexOf(stage) < 0) {
            throw new Error(names.length ? `The process has no stage "${stage}". Stages: ${names.map(n => `"${n}"`).join(", ")}` : "The form has no active business process flow");
        }

        if (indexOf(active) < 0) {
            throw new Error(`The active stage "${active ?? ""}" is not on the path of the process, so the way to "${stage}" is not known`);
        }

        const steps = indexOf(stage) - indexOf(active);

        for (let i = 0; i < Math.abs(steps); i++) {
            await (steps > 0 ? this.moveNext() : this.movePrevious());
        }

        // Processes can branch depending on the values of the record
        const reached = await this.getActiveStage();

        if (foldText(reached ?? "") !== foldText(stage)) {
            throw new Error(`The process went to the stage "${reached ?? ""}" instead of "${stage}". Does it branch depending on a field?`);
        }
    };

    /**
     * Switches to another business process flow
     *
     * @param name Name of the process, in the language of the user
     */
    switchTo = async (name: string): Promise<void> => {
        await EnsureXrmGetter(this._page);

        const processes = await this._page.evaluate(() => new Promise<Record<string, string>>((resolve, reject) => {
            const process = (window.oss_FindXrm().Page.data as any)?.process;

            if (process) {
                process.getEnabledProcesses(resolve);
            }
            else {
                reject(new Error("The form has no business process flow"));
            }
        }));
        const id = Object.keys(processes).find(key => foldText(processes[key]) === foldText(name));

        if (!id) {
            throw new Error(`There is no process "${name}" for this record. Processes: ${Object.values(processes).map(n => `"${n}"`).join(", ") || "none"}`);
        }

        const result = await this._page.evaluate(id => new Promise<string>(resolve => { (window.oss_FindXrm().Page.data as any).process.setActiveProcess(id, resolve); }), id);

        if (result !== "success") {
            throw new Error(`Switching to the process "${name}" failed: ${REASONS[result] ?? result}`);
        }

        await this.xrmUiTest.waitForIdleness();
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
