import { mkdir, writeFile } from "node:fs/promises";
import * as path from "node:path";
import type { FeatureResult, RunListener, ScenarioResult } from "./runner";

export interface RunSummary {
    passed: number;
    failed: number;
    skipped: number;
    total: number;
    durationMs: number;
}

export const summarize = (features: Array<FeatureResult>): RunSummary => {
    const scenarios = features.flatMap(f => f.scenarios);

    return {
        passed: scenarios.filter(s => s.status === "passed").length,
        failed: scenarios.filter(s => s.status === "failed").length,
        skipped: scenarios.filter(s => s.status === "skipped").length,
        total: scenarios.length,
        durationMs: features.reduce((sum, f) => sum + f.durationMs, 0)
    };
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export interface ConsoleReporterOptions {
    /** [process.stdout.isTTY] Use colors */
    color?: boolean;
    /** [console.log] Where to write to */
    write?: (line: string) => void;
    /** [true] Print every step. Otherwise only scenarios and failures are printed. */
    steps?: boolean;
}

/**
 * Prints the progress of a run in a readable way
 */
export const consoleReporter = (options: ConsoleReporterOptions = {}): RunListener => {
    const color = options.color ?? (!!process.stdout.isTTY && !process.env.NO_COLOR);
    const write = options.write ?? ((line: string) => console.log(line));
    const paint = (code: number, text: string) => color ? `\u001b[${code}m${text}\u001b[0m` : text;
    const green = (text: string) => paint(32, text);
    const red = (text: string) => paint(31, text);
    const gray = (text: string) => paint(90, text);
    const bold = (text: string) => paint(1, text);
    const indent = (text: string, spaces: number) => text.split("\n").map(line => `${" ".repeat(spaces)}${line}`).join("\n");

    return {
        onFeatureStart: feature => {
            write("");
            write(bold(feature.name) + (feature.file ? gray(`  ${feature.file}`) : ""));
        },
        onScenarioStart: scenario => {
            write("");
            write(`  ${bold(scenario.name)}${scenario.tags.length ? gray(`  ${scenario.tags.join(" ")}`) : ""}`);
        },
        onStepEnd: result => {
            if (options.steps === false && result.status !== "failed") {
                return;
            }

            const prefix = result.phase === "cleanup" ? gray("(cleanup) ") : result.phase === "background" ? gray("(background) ") : "";

            if (result.status === "passed") {
                write(`    ${green("✓")} ${prefix}${result.text} ${gray(seconds(result.durationMs))}`);
            }
            else if (result.status === "failed") {
                write(`    ${red("✗")} ${prefix}${result.text}`);
                write(red(indent(result.error?.message ?? "Unknown error", 6)));
            }
            else {
                write(gray(`    - ${prefix}${result.text}`));
            }
        },
        onScenarioEnd: result => {
            if (result.status === "skipped") {
                write("");
                write(gray(`  ${result.name}  (skipped)`));
            }
            else if (result.screenshot) {
                write(gray(`      Screenshot: ${result.screenshot}`));
            }
        }
    };
};

/**
 * Builds the final lines of a run: what failed and the totals
 */
export const formatSummary = (features: Array<FeatureResult>): string => {
    const summary = summarize(features);
    const failed = features.flatMap(f => f.scenarios).filter(s => s.status === "failed");
    const lines: Array<string> = [""];

    if (failed.length) {
        lines.push("Failed scenarios:");

        for (const scenario of failed) {
            lines.push(`  ✗ ${scenario.feature} › ${scenario.name}${scenario.file ? `  (${scenario.file}${scenario.failedStep?.line ? `:${scenario.failedStep.line}` : ""})` : ""}`);
            lines.push(`      ${scenario.failedStep?.text ?? ""}`);
            lines.push(...(scenario.error?.message ?? "").split("\n").map(line => `      ${line}`));
        }

        lines.push("");
    }

    lines.push(`${summary.total} scenario(s): ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped  (${seconds(summary.durationMs)})`);

    return lines.join("\n");
};

const xml = (text: string) => text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Control characters are not allowed in XML
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

const scenarioLog = (scenario: ScenarioResult) => scenario.steps
    .map(step => `${step.status === "passed" ? "✓" : step.status === "failed" ? "✗" : "-"} ${step.phase === "scenario" ? "" : `(${step.phase}) `}${step.text}`)
    .join("\n");

/**
 * Builds a JUnit XML report, which is understood by Azure DevOps, GitHub Actions, GitLab, Jenkins and others
 */
export const toJUnit = (features: Array<FeatureResult>): string => {
    const summary = summarize(features);
    const lines = [
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
        `<testsuites name="d365-test" tests="${summary.total}" failures="${summary.failed}" skipped="${summary.skipped}" time="${(summary.durationMs / 1000).toFixed(3)}">`
    ];

    for (const feature of features) {
        const failures = feature.scenarios.filter(s => s.status === "failed").length;
        const skipped = feature.scenarios.filter(s => s.status === "skipped").length;

        lines.push(`  <testsuite name="${xml(feature.name)}" tests="${feature.scenarios.length}" failures="${failures}" skipped="${skipped}" time="${(feature.durationMs / 1000).toFixed(3)}"${feature.file ? ` file="${xml(feature.file)}"` : ""}>`);

        for (const scenario of feature.scenarios) {
            lines.push(`    <testcase name="${xml(scenario.name)}" classname="${xml(feature.name)}" time="${(scenario.durationMs / 1000).toFixed(3)}"${feature.file ? ` file="${xml(feature.file)}"` : ""}>`);

            // Xray links results by this property, e.g. for the tag @SALES-123
            const testKey = scenario.tags.map(tag => /^@([a-z][a-z0-9_]*-\d+)$/i.exec(tag)?.[1].toUpperCase()).find(key => key && !/^TC-/.test(key));

            if (testKey) {
                lines.push(`      <properties><property name="test_key" value="${testKey}"/></properties>`);
            }

            if (scenario.status === "skipped") {
                lines.push("      <skipped/>");
            }
            else if (scenario.status === "failed") {
                const message = scenario.error?.message ?? "Scenario failed";

                lines.push(`      <failure message="${xml(message.split("\n")[0])}" type="${xml(scenario.error?.name ?? "Error")}">${xml(`Step: ${scenario.failedStep?.text ?? ""}\n${message}`)}</failure>`);
            }

            if (scenario.steps.length) {
                lines.push(`      <system-out>${xml(scenarioLog(scenario))}${scenario.screenshot ? xml(`\n[[ATTACHMENT|${scenario.screenshot}]]`) : ""}</system-out>`);
            }

            lines.push("    </testcase>");
        }

        lines.push("  </testsuite>");
    }

    lines.push("</testsuites>", "");

    return lines.join("\n");
};

export const writeJUnit = async (features: Array<FeatureResult>, file: string): Promise<void> => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, toJUnit(features), "utf8");
};

/**
 * Writes one JSON object per line while scenarios run, for editors and other programs
 */
export const jsonReporter = ({ write = line => console.log(line) }: { write?: (line: string) => void } = {}): RunListener => {
    let current: { file?: string; line?: number; name: string } | undefined;
    const send = (event: string, data: object) => write(JSON.stringify({ event, ...data }));
    const withMessage = <T extends { error?: Error }>({ error, ...rest }: T) => ({ ...rest, ...(error ? { error: error.message } : {}) });

    return {
        onScenarioStart: ({ name, line }, { file }) => {
            current = { file, line, name };
            send("scenarioStart", current);
        },
        onStepStart: ({ text, line }, phase) => send("stepStart", { scenario: current, step: { text, line, phase } }),
        onStepEnd: step => send("step", { scenario: current, step: withMessage(step) }),
        // The steps were sent before
        onScenarioEnd: ({ failedStep, ...result }) => send("scenarioEnd", { ...withMessage(result), steps: undefined, failedLine: failedStep?.line })
    };
};
