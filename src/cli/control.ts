import { ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { STOPPED, StepPhase } from "../natural/runner";

export { STOPPED };

/** Ends a program which we started, with everything it started itself, like browsers. Windows knows no signal which it could react to. */
export const endTree = (child: ChildProcess): void => {
    if (process.platform === "win32" && child.pid && child.exitCode === null) {
        spawn("taskkill", ["/pid", `${child.pid}`, "/t", "/f"], { windowsHide: true, stdio: "ignore" }).once("error", () => child.kill());
    }
    else {
        child.kill("SIGINT");
    }
};

export interface RunControl {
    isStopped: () => boolean;
    /** Waits while the run is paused, and fails once it was stopped. The cleanup of a scenario always runs. */
    beforeStep: (phase: StepPhase) => Promise<void>;
    close: () => void;
}

/**
 * Lets another program pause, continue and stop a run, with one command per line: pause, next (runs one step), continue, stop.
 * The run also stops if that program ends, so that its cleanup is not skipped.
 */
export const followCommands = (input: Readable, onPause: () => void): RunControl => {
    const lines = createInterface({ input });
    let isPaused = false;
    let isStopped = false;
    let steps = 0;
    // With several workers, more than one scenario waits
    const waiting: Array<() => void> = [];
    const wake = () => waiting.splice(0).forEach(go => go());

    lines.on("line", command => {
        isPaused = command === "pause" || (isPaused && command === "next");
        isStopped ||= command === "stop";
        steps = command === "next" ? steps + 1 : 0;
        wake();
    });
    lines.on("close", () => {
        isStopped = true;
        isPaused = false;
        wake();
    });

    return {
        isStopped: () => isStopped,
        beforeStep: async phase => {
            if (phase === "cleanup") {
                return;
            }

            if (isPaused && !steps && !isStopped) {
                onPause();
            }

            while (isPaused && !steps && !isStopped) {
                await new Promise<void>(resolve => { waiting.push(resolve); });
            }

            steps = Math.max(0, steps - 1);

            if (isStopped) {
                throw new Error(STOPPED);
            }
        },
        // An open input would keep the process alive
        close: () => {
            lines.close();
            input.destroy();
        }
    };
};
