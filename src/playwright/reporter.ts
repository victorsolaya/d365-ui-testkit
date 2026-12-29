import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import type { FullConfig, Reporter, Suite, TestCase, TestError, TestResult, TestStep } from "@playwright/test/reporter";
import { nameInProject } from "../cli/codeTests";

const SHOWN = ["test.step", "expect", "pw:api"];
const PICTURES: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg" };

/** What is typed can be a password which the code reads from somewhere. Playwright puts it into titles and messages. */
const withoutTyped = (text: string) => text
    .replace(/^(Fill|Type|Insert) ".*"/s, "$1")
    // Older versions, without quotes
    .replace(/^(\S*keyboard\.(?:type|insertText))\(.*\)$/s, "$1(…)")
    // The log of calls does not escape what is in the value
    .replace(/\b(fill|type|pressSequentially|insertText)\("[\s\S]*?"\)(?=\s*(?:\n|$))/g, "$1(\"…\")")
    .replace(/(<input\b[^>]*?\bvalue=)"[^"]*"/g, "$1\"…\"");

const messageOf = (error?: TestError) => {
    // eslint-disable-next-line no-control-regex
    const said = (error?.message ?? error?.value)?.replace(/\u001b\[[0-9;]*m/g, "");
    const text = said && withoutTyped(said);

    return text && error?.location && !text.includes(path.basename(error.location.file)) ? `${text}\n(${path.basename(error.location.file)}:${error.location.line})` : text;
};

/**
 * Tells the window what Playwright Test does, in the format of jsonReporter. Pictures and videos are copied into the folder of the run,
 * as Playwright deletes its own ones when it runs the next time.
 */
export default class WindowReporter implements Reporter {
    private readonly _folder = process.env.D365_UI_TEST_ARTIFACTS ?? "reports";
    private _current?: object;
    private _suite?: Suite;
    private _hasProjects = false;
    private _files = 0;
    private _isLineOpen = false;
    private readonly _sources = new Map<string, Array<string>>();

    /** What a test writes itself can end without a line break, and must not pass as an event of ours */
    private pass = (chunk: string | Buffer) => {
        const text = `${chunk}`.replace(/^(?=\{"event":)/gm, "> ");

        process.stdout.write(text);
        this._isLineOpen = !text.endsWith("\n");
    };

    private send = (event: string, data: object) => {
        process.stdout.write(`${this._isLineOpen ? "\n" : ""}${JSON.stringify({ event, ...data })}\n`);
        this._isLineOpen = false;
    };

    /** Several runs of Playwright can write into the same folder, one per project */
    private idOf = (test: TestCase) => `${process.pid}-${test.id}`;

    printsToStdio = () => true;

    /** What the window needs for finding a test, and for telling where it ran. Tests can come from a function in another file. */
    private identify = (test: TestCase) => {
        let suite: Suite | undefined = test.parent;

        while (suite && suite.type !== "file") {
            suite = suite.parent;
        }

        const file = suite?.location?.file ?? test.location.file;
        const environment = test.parent.project()?.use.baseURL ?? "";

        return {
            file: nameInProject(file, process.env.D365_UI_TEST_PROJECT),
            line: file === test.location.file ? test.location.line : 1,
            name: test.title,
            id: this.idOf(test),
            isCode: true,
            // The simulated environment has no name
            environment: environment === process.env.D365_UI_TEST_SIMULATED ? undefined : environment
        };
    };

    private featureOf = (test: TestCase): string => {
        // Titles are: "", project, file, describe blocks, test
        const [, project, , ...titles] = test.titlePath();

        return [...(this._hasProjects ? [project] : []), ...titles.slice(0, -1)].join(" › ");
    };

    onBegin = (_config: FullConfig, suite: Suite) => {
        this._suite = suite;
        this._hasProjects = new Set(suite.allTests().map(t => t.parent.project()?.name)).size > 1;
    };

    onTestBegin = (test: TestCase) => {
        if (test.expectedStatus !== "skipped") {
            this._current = this.identify(test);
            this.send("scenarioStart", this._current);
        }
    };

    onStepBegin = (_test: TestCase, _result: TestResult, step: TestStep) => {
        if (this.isShown(step)) {
            this.send("stepStart", { scenario: this._current, step: this.describe(step) });
        }
    };

    onStepEnd = (_test: TestCase, _result: TestResult, step: TestStep) => {
        if (this.isShown(step)) {
            this.send("step", { scenario: this._current, step: { ...this.describe(step), status: step.error ? "failed" : "passed", durationMs: Math.max(0, step.duration), error: messageOf(step.error) } });
        }
    };

    onTestEnd = (test: TestCase, result: TestResult) => {
        const outcome = test.outcome();

        // It is tried again
        if (outcome === "unexpected" && result.status !== "interrupted" && result.retry < test.retries) {
            return;
        }

        const files = result.attachments.flatMap(({ name, contentType, path: file, body }) => {
            const extension = PICTURES[contentType] ?? (contentType === "video/webm" ? ".webm" : name === "trace" ? ".zip" : undefined);

            if (!extension || !file && !body) {
                return [];
            }

            const target = path.join(this._folder, `code-${process.pid}-${++this._files}-${name.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 60)}${extension}`);

            try {
                mkdirSync(this._folder, { recursive: true });

                if (file) {
                    copyFileSync(file, target);
                }
                else {
                    writeFileSync(target, body!);
                }

                return [{ name, target, extension }];
            }
            catch {
                // A test can attach what it deletes again
                return [];
            }
        });
        const isPicture = ({ extension }: { extension: string }) => Object.values(PICTURES).includes(extension);
        const isPassed = outcome === "expected" || outcome === "flaky";
        const last = isPassed ? undefined : files.findLast(f => isPicture(f) && f.name === "screenshot") ?? files.findLast(isPicture);

        for (const { name, target } of files.filter(f => isPicture(f) && f !== last)) {
            this.send("step", { scenario: this._current, step: { text: name, phase: "scenario", status: "passed", durationMs: 0, screenshot: target } });
        }

        this.send("scenarioEnd", {
            ...this.identify(test),
            feature: this.featureOf(test),
            tags: test.tags,
            status: outcome === "skipped" && result.status !== "interrupted" ? "skipped" : isPassed ? "passed" : result.status === "interrupted" ? "stopped" : "failed",
            durationMs: test.results.reduce((sum, r) => sum + r.duration, 0),
            error: isPassed ? undefined : messageOf(result.error),
            failedLine: isPassed || result.error?.location?.file !== test.location.file ? undefined : result.error.location.line,
            screenshot: last?.target,
            video: files.find(f => f.extension === ".webm")?.target,
            trace: files.find(f => f.extension === ".zip")?.target,
            notes: outcome === "flaky" ? [`Passed only when it was tried again (${result.retry + 1} times)`] : undefined
        });
    };

    /** Tests which had no turn any more, e.g. after the globalTimeout */
    onEnd = () => {
        for (const test of this._suite?.allTests().filter(t => !t.results.length) ?? []) {
            this.send("scenarioEnd", { ...this.identify(test), feature: this.featureOf(test), tags: test.tags, status: "skipped", durationMs: 0 });
        }
    };

    onError = (error: TestError) => { this.pass(`${messageOf(error) ?? "Playwright Test ended with an error"}\n`); };

    onStdOut = (chunk: string | Buffer) => { this.pass(chunk); };

    onStdErr = (chunk: string | Buffer) => { this.pass(chunk); };

    /** The outermost steps which a reader understands. Starting a browser, and what the testkit evaluates in the page, is only shown if it fails. */
    private isShown = ({ category, title, parent, error }: TestStep): boolean => {
        for (let outer = parent; outer; outer = outer.parent) {
            if (SHOWN.includes(outer.category)) {
                return false;
            }

            if (category === "pw:api" && ["hook", "fixture"].includes(outer.category) && !error) {
                return false;
            }
        }

        return SHOWN.includes(category) && (category !== "pw:api" || !!error || !/^(evaluate|wait for (function|timeout|load state)|add init script|expose )/i.test(title));
    };

    private describe = ({ title, category, location }: TestStep) => ({ text: category === "test.step" ? title : location ? `${withoutTyped(title)}: ${this.sourceOf(location)}` : withoutTyped(title), line: location?.line, phase: "scenario" });

    /** "Click" alone does not tell on what */
    private sourceOf = ({ file, line }: { file: string; line: number }): string => {
        if (!this._sources.has(file)) {
            try {
                this._sources.set(file, readFileSync(file, "utf8").split(/\r?\n/));
            }
            catch {
                this._sources.set(file, []);
            }
        }

        const source = this._sources.get(file)![line - 1] ?? "";

        // A name tells what is typed, a value could be a password
        return source.replace(/(\.(?:fill|type|pressSequentially|insertText)\()(?=.*["'`]).*$/, "$1…)").trim().replace(/^(?:(?:const|let) .*?= )?await /, "").replace(/;$/, "").slice(0, 160);
    };
}
