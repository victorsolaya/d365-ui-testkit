import { mkdir, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { summarize } from "./reporters";
import { translateMessage } from "../utils/Messages";
import { FeatureResult, RunStatus, ScenarioResult, STOPPED } from "./runner";
import type { StepLanguage } from "./types";

const html = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const SIGNS: Record<RunStatus | "stopped", string> = { passed: "✓", failed: "✗", skipped: "–", stopped: "■" };

/** Where and as whom the scenarios ran, so that the report can be handed over */
export interface ReportInfo {
    language?: StepLanguage;
    /** Address of the environment, "" for the simulated one */
    environment?: string;
    app?: string;
    user?: string;
}

const TEXTS = {
    en: { failed: (n: number, total: number) => `${n} of ${total} scenarios failed`, passed: (n: number) => `${n} scenario(s) passed`, stopped: (n: number) => `Stopped, ${n} scenario(s) passed`, nothing: "No scenario was run", counts: ["passed", "failed", "stopped", "skipped"], environment: "Environment", simulated: "Simulated, not a real Dynamics 365", app: "App", user: "User", date: "Date", duration: "Duration", cleanup: "cleanup", background: "background", whenFailed: "when it failed", left: "Stays in Dynamics 365", trace: "open with: npx playwright show-trace" },
    es: { failed: (n: number, total: number) => `Han fallado ${n} de ${total} pruebas`, passed: (n: number) => `${n} prueba(s) correctas`, stopped: (n: number) => `Detenida, ${n} prueba(s) correctas`, nothing: "No se ha ejecutado ninguna prueba", counts: ["correctas", "con fallos", "detenidas", "sin ejecutar"], environment: "Entorno", simulated: "Simulado, no es un Dynamics 365 real", app: "Aplicación", user: "Usuario", date: "Fecha", duration: "Duración", cleanup: "limpieza", background: "antes", whenFailed: "cuando falló", left: "Se queda en Dynamics 365", trace: "se abre con: npx playwright show-trace" }
};

const statusOf = ({ status, error }: ScenarioResult) => status === "failed" && error?.message === STOPPED ? "stopped" : status;

const STYLE = `
:root { color-scheme: light dark; --line: #8884; --good: light-dark(#107c10, #6ccb5f); --bad: light-dark(#b10e1c, #ff99a4); --soft: light-dark(#616161, #adadad) }
body { font: 15px/1.5 "Segoe UI", system-ui, sans-serif; max-width: 60rem; margin: 2rem auto; padding: 0 1rem }
h1 { font-size: 1.5rem; margin: 0 } h2 { font-size: 1.1rem; margin: 2rem 0 .5rem } small, .skipped { color: var(--soft) }
.passed > .sign { color: var(--good) } .failed > .sign { color: var(--bad) } .sign { display: inline-block; width: 1.4em; font-weight: 600 }
details { border-top: 1px solid var(--line) } details details { border: 0 } summary { cursor: pointer; padding: .4rem 0 }
ol { list-style: none; margin: 0 0 1rem; padding-left: 1.5rem } pre { white-space: pre-wrap; border-left: 3px solid var(--bad); margin: .3rem 0 .6rem 1.4em; padding-left: .8rem }
dl { display: grid; grid-template-columns: max-content 1fr; gap: .1rem 1rem } dt { color: var(--soft) } dd { margin: 0; overflow-wrap: anywhere }
img, video { max-width: 100%; border: 1px solid var(--line) }`;

/** Pictures become part of the file, so that it can be sent to somebody as it is */
const image = async (file: string | undefined, alt: string): Promise<string> => {
    const data = file ? await readFile(file).catch(() => undefined) : undefined;

    return data ? `<img loading="lazy" alt="${html(alt)}" src="data:image/${file!.endsWith(".png") ? "png" : "jpeg"};base64,${data.toString("base64")}">` : "";
};

/**
 * Builds a report for people who don't open a pipeline. It is a single file without scripts, only videos and traces are files of their own.
 *
 * @param folder Folder of the report, links to traces are relative to it
 */
export const toHtml = async (features: Array<FeatureResult>, folder = ".", { language, environment, app, user }: ReportInfo = {}): Promise<string> => {
    const { passed, skipped, total, durationMs } = summarize(features);
    const texts = language === "es" ? TEXTS.es : TEXTS.en;
    const stopped = features.flatMap(f => f.scenarios).filter(s => statusOf(s) === "stopped").length;
    const failed = total - passed - skipped - stopped;
    const title = failed ? texts.failed(failed, total - skipped) : stopped ? texts.stopped(passed) : passed ? texts.passed(passed) : texts.nothing;
    const facts = [[texts.environment, environment === "" ? texts.simulated : environment], [texts.app, app], [texts.user, user], [texts.date, new Date().toLocaleString(language)], [texts.duration, seconds(durationMs)]].filter(([, value]) => value);
    const parts: Array<string> = [];

    for (const feature of features.filter(f => f.scenarios.length)) {
        parts.push(`<h2>${html(feature.name)}${feature.file ? ` <small>${html(feature.file)}</small>` : ""}</h2>`);

        for (const scenario of feature.scenarios) {
            const status = statusOf(scenario);

            parts.push(`<details${status === "failed" ? " open" : ""}><summary class="${status}"><span class="sign">${SIGNS[status]}</span>${html(scenario.name)} <small>${[...scenario.tags.filter(tag => !scenario.name.includes(tag)).map(html), seconds(scenario.durationMs)].join(" · ")}</small></summary>${scenario.notes ? `<p><em>${html(scenario.notes.map(note => translateMessage(note, language)).join("\n"))}</em></p>` : ""}<ol>`);

            for (const step of scenario.steps) {
                const label = `<span class="sign">${SIGNS[step.status]}</span>${step.phase === "scenario" ? "" : `<small>${texts[step.phase]}</small> `}${html(step.text)} <small>${seconds(step.durationMs)}</small>`;
                const picture = await image(step.screenshot, step.text);

                parts.push(`<li class="${step.status}">${picture ? `<details><summary class="${step.status}">${label}</summary>${picture}</details>` : label}${step.error ? `<pre>${html(translateMessage(step.error.message, language))}</pre>` : ""}</li>`);
            }

            // Without a step which failed, e.g. if the file could not be run at all
            if (scenario.error && !scenario.steps.some(s => s.error)) {
                parts.push(`<li><pre>${html(translateMessage(scenario.error.message, language))}</pre></li>`);
            }

            parts.push("</ol>", await image(scenario.screenshot, `${scenario.name}, ${texts.whenFailed}`));

            if (scenario.left) {
                parts.push(`<p class="skipped">${texts.left}: ${scenario.left.map(r => html(`${r.name ?? ""} (${r.entityType} ${r.id})`.trim())).join(", ")}</p>`);
            }

            if (scenario.video) {
                parts.push(`<video controls preload="metadata" src="${html(encodeURI(path.relative(folder, scenario.video).replace(/\\/g, "/")))}"></video>`);
            }

            if (scenario.trace) {
                parts.push(`<p><a href="${html(encodeURI(path.relative(folder, scenario.trace).replace(/\\/g, "/")))}">Trace</a> <small>${texts.trace}</small></p>`);
            }

            parts.push("</details>");
        }
    }

    return `<!DOCTYPE html>
<html lang="${language ?? "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title} · d365-test</title><style>${STYLE}</style></head>
<body><h1>${title}</h1><p>${[passed, failed, stopped, skipped].map((n, i) => `${n} ${texts.counts[i]}`).join(" · ")}</p>
<dl>${facts.map(([name, value]) => `<dt>${name}</dt><dd>${html(value!)}</dd>`).join("")}</dl>
${parts.filter(Boolean).join("\n")}
</body></html>
`;
};

export const writeHtml = async (features: Array<FeatureResult>, file: string, info?: ReportInfo): Promise<void> => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, await toHtml(features, path.dirname(file), info), "utf8");
};
