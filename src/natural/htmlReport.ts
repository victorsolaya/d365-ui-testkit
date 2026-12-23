import { mkdir, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { summarize } from "./reporters";
import type { FeatureResult, RunStatus } from "./runner";

const html = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const SIGNS: Record<RunStatus, string> = { passed: "✓", failed: "✗", skipped: "–" };

const STYLE = `
:root { color-scheme: light dark; --line: #8884; --good: light-dark(#107c10, #6ccb5f); --bad: light-dark(#b10e1c, #ff99a4); --soft: light-dark(#616161, #adadad) }
body { font: 15px/1.5 "Segoe UI", system-ui, sans-serif; max-width: 60rem; margin: 2rem auto; padding: 0 1rem }
h1 { font-size: 1.5rem; margin: 0 } h2 { font-size: 1.1rem; margin: 2rem 0 .5rem } small, .skipped { color: var(--soft) }
.passed > .sign { color: var(--good) } .failed > .sign { color: var(--bad) } .sign { display: inline-block; width: 1.4em; font-weight: 600 }
details { border-top: 1px solid var(--line) } details details { border: 0 } summary { cursor: pointer; padding: .4rem 0 }
ol { list-style: none; margin: 0 0 1rem; padding-left: 1.5rem } pre { white-space: pre-wrap; border-left: 3px solid var(--bad); margin: .3rem 0 .6rem 1.4em; padding-left: .8rem }
img { max-width: 100%; border: 1px solid var(--line) }`;

/** Pictures become part of the file, so that it can be sent to somebody as it is */
const image = async (file: string | undefined, alt: string): Promise<string> => {
    const data = file ? await readFile(file).catch(() => undefined) : undefined;

    return data ? `<img loading="lazy" alt="${html(alt)}" src="data:image/${file!.endsWith(".png") ? "png" : "jpeg"};base64,${data.toString("base64")}">` : "";
};

/**
 * Builds a report for people who don't open a pipeline. It is a single file without scripts.
 *
 * @param folder Folder of the report, links to traces are relative to it
 */
export const toHtml = async (features: Array<FeatureResult>, folder = "."): Promise<string> => {
    const { passed, failed, skipped, total, durationMs } = summarize(features);
    const parts: Array<string> = [];

    for (const feature of features.filter(f => f.scenarios.length)) {
        parts.push(`<h2>${html(feature.name)}${feature.file ? ` <small>${html(feature.file)}</small>` : ""}</h2>`);

        for (const scenario of feature.scenarios) {
            parts.push(`<details${scenario.status === "failed" ? " open" : ""}><summary class="${scenario.status}"><span class="sign">${SIGNS[scenario.status]}</span>${html(scenario.name)} <small>${[...scenario.tags.map(html), seconds(scenario.durationMs)].join(" · ")}</small></summary><ol>`);

            for (const step of scenario.steps) {
                const label = `<span class="sign">${SIGNS[step.status]}</span>${step.phase === "scenario" ? "" : `<small>${step.phase}</small> `}${html(step.text)} <small>${seconds(step.durationMs)}</small>`;
                const picture = await image(step.screenshot, step.text);

                parts.push(`<li class="${step.status}">${picture ? `<details><summary class="${step.status}">${label}</summary>${picture}</details>` : label}${step.error ? `<pre>${html(step.error.message)}</pre>` : ""}</li>`);
            }

            parts.push("</ol>", await image(scenario.screenshot, `${scenario.name}, when it failed`));

            if (scenario.trace) {
                parts.push(`<p><a href="${html(encodeURI(path.relative(folder, scenario.trace).replace(/\\/g, "/")))}">Trace</a> <small>open with: npx playwright show-trace</small></p>`);
            }

            parts.push("</details>");
        }
    }

    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${failed ? `${failed} failed` : "All passed"} · d365-test</title><style>${STYLE}</style></head>
<body><h1>${failed ? `${failed} of ${total} scenarios failed` : `${passed} scenario(s) passed`}</h1><p><small>${passed} passed · ${failed} failed · ${skipped} skipped · ${seconds(durationMs)} · ${html(new Date().toLocaleString())}</small></p>
${parts.filter(Boolean).join("\n")}
</body></html>
`;
};

export const writeHtml = async (features: Array<FeatureResult>, file: string): Promise<void> => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, await toHtml(features, path.dirname(file)), "utf8");
};
