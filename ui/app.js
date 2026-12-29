"use strict";

const $ = id => document.getElementById(id);
const token = location.hash.slice(1);
const VIEWS = ["home", "tests", "editor", "create", "run", "results", "settings"];

let state, texts, steps, cases, job, live, open;
let forms = {};
let view = "home";
// Files and lines of the scenarios which are ticked
const selected = new Set();

const t = (key, ...values) => values.reduce((text, value, i) => text.replace(`{${i}}`, () => value), texts[key] ?? key);
const fold = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const locale = () => document.documentElement.lang;

// ------------------------------------------------------------------------------------------------ helpers

/** Names and messages come from files and from Dynamics 365, so they are only ever set as text */
const element = (tag, text = "", className = "", properties = {}) => Object.assign(document.createElement(tag), { textContent: text, className, ...properties });
const group = (tag, className, ...children) => {
    const parent = element(tag, "", className);

    parent.append(...children.filter(Boolean));
    return parent;
};

const icon = name => {
    const result = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");

    use.setAttribute("href", `#i-${name}`);
    result.setAttribute("class", "i");
    result.setAttribute("aria-hidden", "true");
    result.append(use);
    return result;
};

/** Sets the text of an element, and keeps the icon which it has in the page */
const putText = (target, text) => {
    target.textContent = text;

    if (target.dataset.i) {
        target.prepend(icon(target.dataset.i));
    }
};

const button = (text, action, className = "", label = "") => {
    const result = element("button", text, className, { type: "button", onclick: guarded(action) });

    if (label) {
        result.setAttribute("aria-label", label);
        result.title = label;
    }

    return result;
};

const call = async (path, options = {}) => {
    const response = await fetch(path, { ...options, headers: { "x-token": token, "x-language": state ? locale() : "" } });

    if (!response.ok) {
        throw Object.assign(new Error((await response.json()).error), { status: response.status });
    }

    return response;
};

/** A button which shows an icon. Its label tells everybody else what it does. */
const iconButton = (name, action, label, className = "") => {
    const result = button("", action, `only ${className}`, label);

    result.append(icon(name));
    return result;
};

const withIcon = (name, target) => {
    target.prepend(icon(name));
    return target;
};

const get = path => call(path).then(r => r.json());
const send = (method, path, body) => call(path, { method, body: JSON.stringify(body) }).then(r => r.json());

const tell = (text = "") => {
    $("told").textContent = text;
    $("told").hidden = !text;
};

const complain = (text = "") => {
    $("message").textContent = text;
    $("message").hidden = !text;

    if (text) {
        $("message").scrollIntoView({ block: "nearest" });
    }
};

/** Shows what went wrong instead of failing silently */
const guarded = (action, keepsMessage) => async event => {
    event?.preventDefault?.();
    keepsMessage || complain();

    try {
        await action(event);
    }
    catch (e) {
        // A dialog would cover the message
        document.querySelectorAll("dialog[open]").forEach(d => d.close());
        complain(e.message);
    }
};

/** Asks for a confirmation, or for a text if there is a value. Resolves with nothing if it was cancelled, and with "other" for the second choice. */
const ask = ({ title, text = "", value, ok, other, isOptional = false, maxLength = 100 }) => new Promise(resolve => {
    const dialog = $("ask1");

    $("askTitle").textContent = title;
    $("askText").textContent = text;
    $("askLabel").hidden = value === undefined;
    $("askValue").required = value !== undefined && !isOptional;
    $("askValue").maxLength = maxLength;
    $("askValue").value = value ?? "";
    $("askValue").setAttribute("aria-label", title);
    $("askOk").textContent = ok;
    $("askOther").textContent = other ?? "";
    $("askOther").hidden = !other;
    dialog.returnValue = "";
    dialog.onclose = () => resolve(dialog.returnValue === "other" ? "other" : dialog.returnValue === "ok" ? $("askValue").value.trim() || (value === undefined || isOptional ? true : undefined) : undefined);
    dialog.showModal();
    $("askValue").select();
});

const describeProblem = p => `${t("line", p.line)}${p.message}${p.step ? `: ${p.step}` : ""}${p.suggestions.length ? `\n${t("mean")}${p.suggestions.join(" / ")}` : ""}`;
const showProblems = (target, problems) => target.replaceChildren(...problems.map(p => element("div", describeProblem(p), "bad")));

const MARKS = { passed: "✓", failed: "✗", stopped: "■", running: "…" };
const COLORS = { passed: "good", failed: "bad" };
const mark = status => element("span", `${MARKS[status] ?? "–"} `, `mark ${COLORS[status] ?? "soft"}`);
const formatRun = id => {
    const [day, time] = id.split("_");

    return new Date(`${day}T${time.slice(0, 8).replace(/-/g, ":")}`).toLocaleString(locale());
};

const isFake = () => $("fake").checked;
/** Tests in code sign in themselves, or use the session if there is one */
const isCodeOnly = targets => targets.length > 0 && targets.every(({ file }) => state.files.find(f => f.file === file)?.isCode);
const canRun = targets => !job && targets.length > 0 && (isReady() || state.initialized && isCodeOnly(targets));
const isReady = () => state.initialized && (isFake() || !!state.url && (!!state.signedIn || state.hasPassword));

// ------------------------------------------------------------------------------------------------ views

const isChanged = () => !!open && currentContent() !== open.content;

/** Leaves the editor, unless there are changes which the user wants to keep */
const leaveEditor = async () => {
    if (isChanged()) {
        const answer = await ask({ title: t("unsaved"), text: t("unsavedText"), ok: t("saveFile"), other: t("discardChanges") });

        if (answer && answer !== "other") {
            await saveFile();
        }

        if (!answer || answer !== "other" && isChanged()) {
            return false;
        }
    }

    open = undefined;
    return true;
};

const show = async next => {
    if (view === "editor" && next !== "editor" && !await leaveEditor()) {
        return false;
    }

    if (view === "settings" && next !== "settings" && JSON.stringify(readSettings()) !== settled) {
        const answer = await ask({ title: t("unsaved"), text: t("unsavedSettings"), ok: t("saveFile"), other: t("discardChanges") });

        if (!answer || answer !== "other" && !$("options").reportValidity()) {
            return false;
        }

        if (answer !== "other") {
            await saveSettings();
        }
    }

    tell();
    view = next;
    render();
    window.scrollTo(0, 0);
    return true;
};

/** Tests in code can have no address at all */
const placeOf = environment => environment ? URL.canParse(environment) && new URL(environment).hostname || environment : t(environment === "" ? "code" : "simulated");

/** Whether a result belongs to a test in code. Its line changes when the file is edited, and a title can be put together when it runs. */
const isSame = (test, { line, name }) => test.line === line && (test.name === name || test.name.includes("${"));

const outcomeOf = (file, scenario) => {
    if (state.files.find(f => f.file === file)?.isCode) {
        const outcome = state.outcomes.code?.[`${file}:${scenario.line}`];

        return outcome && isSame(scenario, { line: scenario.line, name: outcome.name }) ? outcome.status : undefined;
    }

    const outcomes = state.outcomes[isFake() ? "" : state.url] ?? {};
    // Results are found by name, so nobody knows whose result it is if there are two
    if (state.files.find(f => f.file === file)?.scenarios.some(s => s !== scenario && s.names.some(name => scenario.names.includes(name)))) {
        return undefined;
    }

    const found = scenario.names.map(name => outcomes[`${file}:${name}`]?.status);

    // One failed row of the examples is enough
    return found.includes("failed") ? "failed" : found.find(Boolean);
};

const render = () => {
    const language = state.language ?? $("language").value;

    texts = TEXTS[language] ?? TEXTS.en;
    document.documentElement.lang = texts === TEXTS.es ? "es" : "en";
    document.querySelectorAll("[data-t]").forEach(e => putText(e, t(e.dataset.t)));
    VIEWS.forEach(v => { $(v).hidden = v !== view; });
    document.querySelectorAll("nav button").forEach(b => {
        const current = b.dataset.view === (view === "editor" ? "tests" : view);

        b.toggleAttribute("aria-current", current);
        b.disabled = !state.initialized && b.dataset.view !== "home";
    });
    $("runTab").hidden = !live;
    $("environmentName").textContent = isFake() ? t("simulated") : state.url ? new URL(state.url).hostname : t("noEnvironment");
    $("environmentName").classList.toggle("ready", !!isReady());
    $("version").textContent = state.version;
    renderHome(language);
    renderTests();
    renderCreate();
    renderRun();
    renderRuns();
    renderSettings();
    $("saveRun").disabled = open?.isCode ? !canRun([{ file: open.file }]) : !isReady() || !!job;
    $("changeButton").disabled = !!job;
    $("readForm").disabled = !isReady() || !!job;

    if (state.stepsProblem) {
        complain(state.stepsProblem);
    }
};

const refresh = async () => {
    state = await get("/api/state");
    render();
};

const renderHome = language => {
    const ready = isReady();
    const next = ready && !isFake() && !state.app && state.apps.length ? "nextApp" : ready ? "next3" : state.initialized && state.url ? "next2" : "next1";

    $("title").textContent = t(next);
    $("hint").textContent = t(`${next}Hint`);
    // Nothing has to be connected there
    $("progress").hidden = isFake();
    $("progress").replaceChildren(...["stepAddress", "stepSignIn", "stepTest"].map((name, i) => {
        const at = !ready && !(state.initialized && state.url) ? 0 : ready ? 2 : 1;

        return group("li", i < at ? "done" : i === at ? "now" : "", element("b", i + 1), element("span", t(name)));
    }));
    $("language").value = language;
    $("environments").replaceChildren(...state.environments.map(value => element("option", "", "", { value })));
    $("appLabel").hidden = !state.url || isFake() || !state.apps.length;
    $("app").replaceChildren(...[...(state.app && state.apps.some(a => a.id === state.app) ? [] : [{ id: "", name: state.app || t("choose") }]), ...state.apps].map(({ id, name }) => element("option", name, "", { value: id })));
    $("app").value = state.apps.some(a => a.id === state.app) ? state.app : "";
    $("app").disabled = $("language").disabled = $("save").disabled = $("login").disabled = !!job;
    $("save").textContent = t(state.initialized ? "update" : "start");
    putText($("login"), t(state.signedIn ? "loginAgain" : "login"));
    $("login").hidden = !state.url;
    $("session").textContent = !state.url ? "" : state.signedIn ? t("session", new Date(state.signedIn).toLocaleString(locale())) : t(state.hasPassword ? "password" : "noSession");
    $("noApp").hidden = !state.url || !!state.app || isFake() || !!state.apps.length;
    // The button which comes next stands out
    $("save").classList.toggle("main", next === "next1");
    $("login").classList.toggle("main", next === "next2");
    $("users").hidden = $("credentials").hidden = !state.url || isFake();
    $("keepCredentials").hidden = !state.canSaveCredentials;
    $("savedUser").className = state.passwordRefused ? "bad" : "good";
    $("savedUser").textContent = state.passwordRefused ? t("passwordRefused", state.savedUser) : state.savedUser ? t("savedUser", state.savedUser) : state.canSaveCredentials ? "" : t("onlyWindows");
    $("forget").hidden = !state.savedUser;
    $("userName").placeholder = t("userName");
    $("userName").setAttribute("aria-label", t("userName"));
    $("userList").replaceChildren(...state.users.map(name => group("li", "row", element("span", name), button(t("loginAgain"), () => signIn(name), "small", `${t("loginAgain")}: ${name}`))));
    $("addUser").querySelector("button").disabled = !!job;
};

// ------------------------------------------------------------------------------------------------ tests

const keyOf = (file, line) => `${file}:${line}`;

/** The tests which fit the search, with only the scenarios which do */
const shownFiles = () => {
    const wanted = fold($("find").value.trim());

    return state.files.map(entry => ({
        ...entry,
        scenarios: entry.scenarios.filter(s => fold(`${s.name} ${entry.name} ${entry.file}`).includes(wanted)
            && (!$("tag").value || s.tags.includes($("tag").value))
            && (!$("status").value || (outcomeOf(entry.file, s) ?? "none") === $("status").value))
    })).filter(entry => entry.scenarios.length || !entry.scenarios.length && !$("tag").value && !$("status").value && fold(`${entry.name} ${entry.file}`).includes(wanted));
};

/** Files with sentences to correct are included. They can't run, but the result has to say so. */
const targetsOf = files => files.flatMap(({ file, scenarios }) => scenarios.length ? scenarios.map(({ line }) => ({ file, line })) : [{ file }]);
const withScenarios = isWanted => state.files.map(f => ({ ...f, scenarios: f.scenarios.filter(s => isWanted(f.file, s)) })).filter(f => f.scenarios.length);

const renderTests = () => {
    const tags = [...new Set(state.files.flatMap(f => f.scenarios.flatMap(s => s.tags)))].sort();
    const tag = $("tag").value;

    $("tag").replaceChildren(element("option", t("allTags"), "", { value: "" }), ...tags.map(value => element("option", value, "", { value })));
    $("tag").value = tags.includes(tag) ? tag : "";
    $("tag").hidden = !tags.length;
    $("tag").setAttribute("aria-label", t("allTags"));
    $("status").setAttribute("aria-label", t("statusAll"));
    $("find").placeholder = t("find");
    $("find").setAttribute("aria-label", t("find"));

    const files = shownFiles();
    const isFiltered = !!($("find").value.trim() || $("tag").value || $("status").value);
    const known = new Set(state.files.flatMap(f => f.scenarios.map(s => keyOf(f.file, s.line))));

    selected.forEach(key => known.has(key) || selected.delete(key));
    putText($("runAll"), selected.size ? t("runSelected", selected.size) : isFiltered ? t("runShown", targetsOf(files).length) : t("runAll"));
    $("runAll").disabled = !canRun(targetsOf(selected.size ? withScenarios((file, s) => selected.has(keyOf(file, s.line))) : files));
    $("runFailed").disabled = !canRun(targetsOf(withScenarios((file, s) => outcomeOf(file, s) === "failed")));
    $("runFailed").hidden = !state.files.some(f => f.scenarios.some(s => outcomeOf(f.file, s) === "failed"));
    $("needSession").hidden = isReady();
    $("loaded").replaceChildren(...state.loaded.map(folder => group("div", "row", element("span", folder, "grow"), button(t("unload"), async () => {
        state = await (await call(`/api/tests?folder=${encodeURIComponent(folder)}`, { method: "DELETE" })).json();
        render();
    }, "small", `${t("unload")}: ${folder}`))));
    $("files").replaceChildren(...files.map(entry => {
        const { file, name, scenarios, problems, isCode } = entry;
        const box = group("section", "",
            group("div", "file",
                icon(isCode ? "code-bracket" : "document-text"),
                group("div", "", button(name || file, () => openFile(file), "link"), isCode && element("span", t("code"), "tag code"), element("div", file, "soft")),
                group("div", "tools",
                    isCode && Object.assign(withIcon("play", button(t("runFile"), () => run([{ file }]), "small", `${t("runFile")}: ${name}`)), { disabled: !canRun([{ file }]) }),
                    withIcon(isCode ? "eye" : "pencil-square", button(t(isCode ? "viewCode" : "edit"), () => openFile(file), "small", `${t(isCode ? "viewCode" : "edit")}: ${name}`)),
                    !isCode && iconButton("document-duplicate", () => renameFile(entry, true), `${t("duplicate")}: ${name}`),
                    !isCode && iconButton("pencil", () => renameFile(entry), `${t("rename")}: ${name}`),
                    !isCode && iconButton("trash", () => removeFile(entry), `${t("remove")}: ${name}`, "danger"))));

        for (const scenario of scenarios) {
            const key = keyOf(file, scenario.line);
            const outcome = outcomeOf(file, scenario);
            const text = element("span");
            const tick = element("input", "", "", { type: "checkbox", checked: selected.has(key), disabled: !!problems.length });
            const start = withIcon("play", button(t("run"), () => run([{ file, line: scenario.line }]), "small", `${t("run")}: ${scenario.name}`));

            tick.setAttribute("aria-label", `${t("select")}: ${scenario.name}`);
            tick.onchange = () => {
                selected[tick.checked ? "add" : "delete"](key);
                renderTests();
            };
            start.disabled = !canRun([{ file }]) || !!problems.length;
            text.append(...(outcome ? [mark(outcome)] : []), isCode ? button(scenario.name, () => openFile(file, scenario.line), "link") : scenario.name,
                // Tests in different groups can have the same title
                ...(isCode && scenarios.filter(s => s.name === scenario.name).length > 1 ? [element("span", ` ${t("line", scenario.line).replace(/:\s*$/, "")}`, "soft")] : []), ...scenario.tags.filter(x => !scenario.name.includes(x)).map(x => element("span", x, "tag")));
            box.append(group("div", "scenario", tick, text, start));
        }

        const list = element("div");

        showProblems(list, problems);
        box.append(list);
        return box;
    }));

    if (!files.length) {
        $("files").append(element("p", t(state.files.length ? "nothingFound" : "empty"), "empty"));
    }
};

const renameFile = async ({ file, name }, isCopy = false) => {
    const wanted = await ask({ title: t(isCopy ? "duplicateTitle" : "renameTitle"), value: isCopy ? `${name} 2` : name, ok: t(isCopy ? "duplicate" : "rename") });

    if (wanted) {
        await send("POST", `/api/file/${isCopy ? "copy" : "rename"}`, { file, name: wanted });
        await refresh();
    }
};

const removeFile = async ({ file, name }) => {
    if (await ask({ title: t("removeTitle", name), text: t("removeText"), ok: t("remove") })) {
        await call(`/api/file?file=${encodeURIComponent(file)}`, { method: "DELETE" });
        await refresh();
    }
};

// ------------------------------------------------------------------------------------------------ editor

const STEP = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*$/;
const EXAMPLES = /^(ejemplos?|examples?)[:.]?$/i;
// Headings of the second level which are no scenarios
const CLEANUP = /^(clean ?up|limpieza|tear ?down|after each( scenario)?|despues de cada escenario|aufraumen|nach jedem szenario|nettoyage|apres chaque scenario|limpeza|depois de cada cenario)[:.]?$/;
const SHARED = /^(background|antecedentes|contexto|preparacion|set ?up|before each.*|antes de cada escenario|precondiciones|preconditions|clean ?up|limpieza|tear ?down|after each.*|despues de cada escenario)[:.]?$/;
const TAGS = /\s@[\p{L}\p{N}_-]+/gu;

/**
 * Finds the headings and steps of a file with the lines they take. Everything else stays in the text as it is.
 */
const parse = content => {
    const lines = content.split("\n");
    const blocks = [];
    let isInside = false;
    let fence, step, start = 0;

    if (lines.find(l => l.trim())?.trim() === "---") {
        const first = lines.findIndex(l => l.trim());
        const end = lines.findIndex((l, i) => i > first && l.trim() === "---");

        start = end > 0 ? end + 1 : 0;
    }

    for (let i = start; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (fence) {
            fence = trimmed.includes(fence) ? undefined : fence;
            continue;
        }

        if (/^(```|~~~|<!--)/.test(trimmed)) {
            fence = trimmed.startsWith("<!--") ? "-->" : trimmed.slice(0, 3);
            fence = fence === "-->" && trimmed.includes("-->") ? undefined : fence;
            step = undefined;
            continue;
        }

        const heading = HEADING.exec(trimmed);

        if (heading) {
            step = undefined;
            isInside = heading[1].length > 1 && (isInside || heading[1].length === 2);
            blocks.push({ kind: "heading", level: heading[1].length, text: heading[2], start: i, end: i + 1 });
            continue;
        }

        const item = STEP.exec(line);
        const indent = item ? item[1].replace(/\t/g, "    ").length : 0;

        if (item && step && indent > step.indent) {
            const pair = /^([^:]+):\s*(.*)$/.exec(item[2]);

            if (pair) {
                step.rows.push([pair[1].trim(), pair[2].trim()]);
                step.end = i + 1;
                continue;
            }
        }

        if (item && isInside) {
            step = { kind: "step", text: item[2].trim(), indent, rows: [], start: i, end: i + 1 };
            blocks.push(step);
        }
        else if (trimmed.startsWith("|") && (step || EXAMPLES.test(blocks.at(-1)?.text ?? ""))) {
            if (!step) {
                step = { kind: "table", rows: [], start: i };
                blocks.push(step);
            }

            const cells = trimmed.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => c.trim());

            if (cells.every(c => /^:?-+:?$/.test(c))) {
                step.header = step.rows.splice(0);
            }
            else {
                step.rows.push(cells);
            }

            step.isTable = true;
            step.end = i + 1;
        }
        else if (trimmed) {
            step = undefined;
        }
    }

    return { lines, blocks };
};

const formatRow = cells => `| ${cells.map(c => c.replace(/(?<!\\)\|/g, "\\|")).join(" | ")} |`;

/** Lines of a step, with its fields and values below it */
const format = ({ text, indent = 0, rows = [], header, isTable }) => {
    const pad = " ".repeat(indent);

    return [
        `${pad}- ${text}`,
        ...(!rows.length ? [] : isTable
            ? ["", ...(header?.length ? [...header, header[0].map(() => "---")] : []), ...rows].map((cells, i) => i ? `${pad}  ${formatRow(cells)}` : "")
            : rows.map(([field, value]) => `${pad}  - ${field}: ${value}`))
    ];
};

const currentContent = () => $("text").hidden ? open.draft : $("content").value;

/** What was written as text can be undone as one change */
const remember = () => {
    const content = currentContent();

    if (content !== open.draft) {
        open.history.push(open.draft);
        open.draft = content;
    }
};

/** @param isUndo Goes back to an earlier content instead of making a new one */
const setContent = (content, isUndo = false) => {
    if (!isUndo) {
        remember();

        if (content !== open.draft) {
            open.history.push(open.draft);
        }
    }

    open.draft = content;
    $("content").value = content;
    $("saved").textContent = "";
    renderEditor();
    void check();
};

/** Tells while editing which sentences are not understood */
const check = guarded(async () => {
    // Only Playwright knows what is wrong with code
    if (!open || open.isCode) {
        return;
    }

    const content = currentContent();
    const { problems, hints } = await send("POST", "/api/check", { content });

    if (open && content === currentContent()) {
        Object.assign(open, { problems, hints });
        renderEditor();
    }
    // It runs by itself, so what was said before stays
}, true);

let checking;
const checkSoon = () => {
    clearTimeout(checking);
    checking = setTimeout(check, 500);
};

/** Where a scenario ends: at the next heading of its level */
const endOf = (blocks, block, lines) => blocks.find(b => b.kind === "heading" && b.level <= 2 && b.start > block.start)?.start ?? lines.length;
const insertAt = (lines, end, added) => {
    const at = lines.slice(0, end).findLastIndex(l => l.trim()) + 1;

    return [...lines.slice(0, at), ...added, ...(end < lines.length ? [""] : []), ...lines.slice(end)].join("\n");
};

/** Deletes what a scenario creates once it is over */
const addDeletion = line => {
    const { lines, blocks } = parse(currentContent());
    const index = blocks.findIndex(b => b.kind === "heading" && b.start === line - 1);
    const end = endOf(blocks, blocks[index], lines);
    const cleanup = blocks.find(b => b.kind === "heading" && b.level > 2 && b.start > line - 1 && b.start < end && CLEANUP.test(fold(b.text)));
    const next = cleanup && blocks.find(b => b.kind === "heading" && b.start > cleanup.start && b.start < end);

    setContent(insertAt(lines, next?.start ?? end, [...(cleanup ? [] : ["", `### ${t("cleanup")}`]), `- ${t("deleteAll")}`]));
};

const renderEditor = () => {
    if (open.isCode) {
        return;
    }

    const isText = !$("text").hidden;
    // What is written or clicked next must not get lost when everything is drawn again
    const { activeElement: focused } = document;
    const wasIn = $("builder").contains(focused) ? { label: focused.getAttribute("aria-label"), start: focused.selectionStart, end: focused.selectionEnd, index: [...$("builder").querySelectorAll("button, input")].indexOf(focused) } : undefined;

    $("asText").setAttribute("aria-pressed", isText);
    $("asSteps").setAttribute("aria-pressed", !isText);
    $("asText").disabled = isText;
    $("asSteps").disabled = !isText;
    $("builder").hidden = isText;
    $("undo").hidden = isText;
    $("undo").disabled = !open.history.length;
    $("hints").replaceChildren(...(open.hints ?? []).map(({ kind, line }) => [kind, line, currentContent().split("\n")[line - 1]?.replace(/^\s*#+\s*/, "").replace(TAGS, "").trim()]).map(([kind, line, name]) => group("div", "notice", element("span", `${t(kind, name)} `), kind === "keepsRecords" && button(t("deleteAtEnd"), () => addDeletion(line), "small", `${t("deleteAtEnd")}: ${name}`))));
    showProblems($("problems"), isText ? open.problems : open.problems.filter(p => !parse(open.draft).blocks.some(b => b.kind === "step" && p.line > b.start && p.line <= b.end)));

    if (isText) {
        return;
    }

    const { lines, blocks } = parse(open.draft);
    const parts = [];
    const replace = (from, to, content) => setContent([...lines.slice(0, from), ...content, ...lines.slice(to)].join("\n"));

    blocks.forEach((block, i) => {
        const next = blocks[i + 1];
        const notes = lines.slice(block.end, next?.start).filter(l => l.trim().startsWith(">")).map(l => l.trim().replace(/^>\s*/, ""));

        if (block.kind === "heading") {
            if (block.level === 2 && !SHARED.test(fold(block.text))) {
                parts.push(scenarioTitle(block, { lines, blocks, replace }));
            }
            else if (block.level > 1) {
                parts.push(element(block.level === 2 ? "h2" : "h3", block.text));
            }
        }
        else if (block.kind === "table") {
            parts.push(examplesTable(block, lines, replace));
        }
        else {
            const wrong = open.problems.filter(p => p.line > block.start && p.line <= block.end);
            const body = group("div", "", element("span", block.text));
            const swap = (a, b) => replace(a.start, b.end, [...lines.slice(b.start, b.end), ...lines.slice(a.end, b.start), ...lines.slice(a.start, a.end)]);
            const before = blocks[i - 1]?.kind === "step" ? blocks[i - 1] : undefined;
            const after = next?.kind === "step" ? next : undefined;

            if (block.rows.length) {
                body.append(group("table", "", ...block.rows.map(cells => group("tr", "", ...cells.map(c => element("td", c))))));
            }

            wrong.forEach(p => body.append(element("div", describeProblem(p), "bad")));

            const up = iconButton("arrow-up", () => swap(before, block), `${t("up")}: ${block.text}`);
            const down = iconButton("arrow-down", () => swap(block, after), `${t("down")}: ${block.text}`);

            up.disabled = !before;
            down.disabled = !after;
            parts.push(group("div", `step${wrong.length ? " wrong" : ""}`, body, group("div", "tools",
                up,
                down,
                iconButton("pencil", () => editStep(block, changed => replace(block.start, block.end, format(changed))), `${t("editStep")}: ${block.text}`),
                iconButton("plus", () => pickStep(added => replace(block.end, block.end, format({ ...added, indent: block.indent }))), `${t("insertStep")}: ${block.text}`),
                iconButton("trash", () => replace(block.start, block.end, []), `${t("removeStep")}: ${block.text}`, "danger"))));
        }

        if (notes.length) {
            parts.push(element("div", notes.join("\n"), "notice"));
        }

        if (block.level !== 1 && block.kind !== "table" && !EXAMPLES.test(block.kind === "heading" ? block.text : "") && next?.kind !== "step") {
            const indent = block.indent ?? 0;

            parts.push(group("p", "", button(`+ ${t("addStep")}`, () => pickStep(added => replace(block.end, block.end, format({ ...added, indent }))), "small", `${t("addStep")}: ${blocks.slice(0, i + 1).findLast(b => b.kind === "heading")?.text}`)));
        }
    });

    const append = (...added) => setContent(`${open.draft.trimEnd()}\n\n${added.join("\n")}\n`);
    const last = blocks.findLast(b => b.kind === "heading");

    parts.push(group("div", "row bar",
        button(`+ ${t("addScenario")}`, async () => {
            const name = await ask({ title: t("scenarioName"), value: "", ok: t("keepNew") });

            if (name) {
                append(`## ${name}`);
            }
        }),
        last?.level === 2 && !SHARED.test(fold(last.text)) && button(`+ ${t("addCleanup")}`, () => append(`### ${t("cleanup")}`))));
    $("builder").replaceChildren(...parts);

    if (wasIn) {
        const items = [...$("builder").querySelectorAll("button, input")];
        const item = items[wasIn.index]?.getAttribute("aria-label") === wasIn.label ? items[wasIn.index] : items.find(b => wasIn.label && b.getAttribute("aria-label") === wasIn.label && !b.disabled) ?? items[Math.min(wasIn.index, items.length - 1)];

        item?.focus({ preventScroll: true });

        if (item?.matches("input") && wasIn.start !== undefined) {
            item.setSelectionRange(wasIn.start, wasIn.end);
        }
    }
};

/** Name and tags of a scenario, and what can be done with it */
const scenarioTitle = (block, { lines, blocks, replace }) => {
    const tags = [...block.text.matchAll(TAGS)].map(m => m[0].trim());
    const name = block.text.replace(TAGS, "").trim();
    const end = endOf(blocks, block, lines);
    const write = (title, all) => replace(block.start, block.end, [`## ${[title, ...all].join(" ")}`]);
    const hasExamples = blocks.some(b => b.kind === "heading" && b.start > block.start && b.start < end && EXAMPLES.test(b.text));

    return group("div", "row title",
        group("h2", "grow", element("span", name), ...tags.map(x => element("span", x, "tag"))),
        button(t("rename"), async () => {
            const wanted = await ask({ title: t("scenarioName"), value: name, ok: t("rename") });

            if (wanted) {
                write(wanted, tags);
            }
        }, "small", `${t("rename")}: ${name}`),
        button(t("tags"), async () => {
            const wanted = await ask({ title: t("tagsTitle"), text: t("tagsAbout"), value: tags.join(" "), ok: t("keep"), isOptional: true });

            if (wanted !== undefined) {
                write(name, wanted === true ? [] : wanted.split(/[\s,]+/).filter(Boolean).map(x => `@${x.replace(/^@/, "").replace(/[^\p{L}\p{N}_-]/gu, "-")}`));
            }
        }, "small", `${t("tags")}: ${name}`),
        !hasExamples && button(t("examples"), async () => {
            const column = await ask({ title: t("columnTitle"), text: t("examplesAbout"), value: "", ok: t("keepNew") });

            if (column) {
                setContent(insertAt(lines, end, ["", `### ${t("examples")}`, "", formatRow([column]), "| --- |", formatRow([""])]));
            }
        }, "small", `${t("examples")}: ${name}`),
        button(t("duplicate"), () => replace(end, end, [...(lines[end - 1]?.trim() ? [""] : []), `## ${[`${name} 2`, ...tags].join(" ")}`, ...lines.slice(block.end, end)]), "small", `${t("duplicate")}: ${name}`),
        button(t("remove"), () => replace(block.start, end, []), "small danger", `${t("remove")}: ${name}`));
};

/** The rows of examples, each of which is one run of the scenario */
const examplesTable = (block, lines, replace) => {
    const [header = [""], ...rows] = [...block.header ?? [], ...block.rows].map(cells => cells.map(c => c.replace(/\\\|/g, "|")));
    const written = () => [header, header.map(() => "---"), ...rows].map(formatRow);
    const apply = () => replace(block.start, block.end, written());
    let isKept = false;
    const cell = (cells, i, label) => {
        const source = cells[i] ?? "";
        const input = element("input", "", "", { type: "text", autocomplete: "off", value: shownCell(source) });

        input.setAttribute("aria-label", label);
        input.oninput = () => {
            cells[i] = cellOf(input.value, source);

            const now = written();

            // Drawing everything again while somebody writes would be in the way
            if (now.length !== block.end - block.start) {
                apply();
                return;
            }

            if (!isKept) {
                open.history.push(open.draft);
                isKept = true;
                $("undo").disabled = false;
            }

            lines.splice(block.start, now.length, ...now);
            $("content").value = open.draft = lines.join("\n");
            $("saved").textContent = "";
            checkSoon();
        };
        return input;
    };

    return group("div", "examples",
        element("p", t("examplesAbout"), "soft"),
        group("table", "",
            group("tr", "", ...header.map((_, i) => group("th", "", cell(header, i, `${t("column")} ${i + 1}`))), element("th")),
            ...rows.map((cells, r) => group("tr", "", ...header.map((name, i) => group("td", "", cell(cells, i, `${name} ${r + 1}`))), group("td", "", button("✕", () => {
                rows.splice(r, 1);
                apply();
            }, "small", `${t("removeRow")} ${r + 1}`))))),
        group("div", "row",
            button(`+ ${t("addExample")}`, () => {
                rows.push(header.map(() => ""));
                apply();
            }, "small"),
            button(`+ ${t("column")}`, async () => {
                const name = await ask({ title: t("columnTitle"), value: "", ok: t("keepNew") });

                if (name) {
                    rows.forEach(cells => { cells.length = header.length; });
                    header.push(name);
                    rows.forEach(cells => cells.push(""));
                    apply();
                }
            }, "small"),
            header.length > 1 && button(t("removeColumn"), () => {
                rows.forEach(cells => { cells.length = header.length - 1; });
                header.pop();
                apply();
            }, "small")));
};

const openFile = async (file, line) => {
    if (open && !await leaveEditor()) {
        return;
    }

    const { content } = await get(`/api/file?file=${encodeURIComponent(file)}`);

    $("content").value = content;
    // Reading it back gives the line endings of the page, for noticing changes
    open = { file, content: $("content").value, draft: $("content").value, problems: state.files.find(f => f.file === file)?.problems ?? [], history: [] };
    open.isCode = state.files.find(f => f.file === file)?.isCode;
    // They can come from anywhere
    $("editing").textContent = open.isCode ? file.split(/[\\/]/).pop() : file;
    $("editing").title = file;
    $("wish").value = "";
    $("saved").textContent = "";
    $("text").hidden = !open.isCode;
    $("content").wrap = open.isCode ? "off" : "soft";
    view = "editor";
    tell();
    render();
    $("builder").hidden = open.isCode;
    $("asSteps").hidden = $("asText").hidden = $("insert").hidden = $("changeTest").hidden = $("undo").hidden = !!open.isCode;
    $("problems").replaceChildren();
    $("hints").replaceChildren();
    window.scrollTo(0, 0);

    if (open.isCode) {
        const at = open.draft.split("\n").slice(0, (line ?? 1) - 1).join("\n").length + (line > 1 ? 1 : 0);

        $("content").focus();
        $("content").setSelectionRange(at, at);
        // Lines do not wrap in code, so all have the same height
        $("content").scrollTop = Math.max(0, (line ?? 1) - 4) * parseFloat(getComputedStyle($("content")).lineHeight);
        return;
    }

    renderEditor();
    void check();

    if (line) {
        const index = parse(open.draft).blocks.filter(b => b.kind === "step").findIndex(b => line > b.start && line <= b.end);

        $("builder").querySelectorAll(".step")[index]?.scrollIntoView({ block: "center" });
    }
};

const saveFile = async () => {
    const content = currentContent();

    const saving = open;
    const { file, content: before } = saving;

    try {
        state = await send("PUT", "/api/file", { file, content, before });
    }
    catch (e) {
        if (e.status !== 409 || !await ask({ title: t("changedOutside"), text: t("changedOutsideText"), ok: t("overwrite") })) {
            throw e.status === 409 ? new Error(t("notSaved")) : e;
        }

        state = await send("PUT", "/api/file", { file, content });
    }

    // It can be edited, or closed, while it is saved
    saving.content = content;
    saving.problems = state.files.find(f => f.file === file)?.problems ?? [];
    render();

    if (open !== saving) {
        return;
    }

    renderEditor();

    if (currentContent() !== content) {
        void check();
        return;
    }

    $("saved").textContent = t(open.problems.length ? "savedProblems" : "saved");
};

const switchTo = isText => {
    remember();
    $("content").value = open.draft;
    $("text").hidden = !isText;
    renderEditor();
    void check();
};

/** Lines which were added and removed. Files of tests are short, so the simple way is fast enough. */
const compare = (before, after) => {
    const a = before.split("\n");
    const b = after.split("\n");
    const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));

    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
            common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
        }
    }

    const result = [];

    for (let i = 0, j = 0; i < a.length || j < b.length;) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            result.push(element("span", `${a[i++]}\n`));
            j++;
        }
        else if (j >= b.length || i < a.length && common[i + 1][j] >= common[i][j + 1]) {
            result.push(element("del", `- ${a[i++]}`));
        }
        else {
            result.push(element("ins", `+ ${b[j++]}`));
        }
    }

    return result;
};

const proposeChange = async () => {
    const editing = open;
    const content = currentContent();
    let proposal;

    await start({ kind: "change", content, description: $("wish").value }, t("changing"), t("generatingHint"), event => { proposal = event.event === "proposal" ? event.content : proposal; });

    // Another test was opened in the meantime, the proposal is not for that one
    if (open !== editing) {
        complain(t("proposalLost", editing.file));
        return;
    }

    // The editor stays as it was, with changes which are not saved
    view = "editor";
    render();
    renderEditor();

    if (proposal === undefined) {
        complain(live.stopped ? "" : [t("noProposal"), ...live.log].join("\n"));
        return;
    }

    $("difference").replaceChildren(...compare(content, proposal.replace(/\r\n/g, "\n")));
    $("accept").onclick = () => {
        $("proposal").close();
        $("wish").value = "";
        setContent(proposal.replace(/\r\n/g, "\n"));
    };
    $("discard").onclick = () => $("proposal").close();
    $("proposal").showModal();
};

// ------------------------------------------------------------------------------------------------ choosing a sentence

// What happens with the sentence, and the step which is edited
let keepStep, edited;
// Ends once the sentence fits what was entered
let composed;

// People search with their own words
const SYNONYMS = [["pulsar", "clic", "boton", "apretar"], ["escribir", "rellenar", "poner", "establecer", "introducir"], ["comprobar", "verificar", "validar", "revisar", "comprueba"], ["igual", "valor", "coincide"], ["borrar", "eliminar", "quitar"], ["dialogo", "ventana", "popup", "aviso", "mensaje"], ["crear", "nuevo", "nueva", "alta"], ["buscar", "encontrar", "filtrar"], ["captura", "imagen", "foto", "pantallazo"], ["desplegable", "opcion", "seleccionar", "elegir"], ["campo", "columna"],
    ["press", "click", "button", "push"], ["type", "fill", "enter", "set"], ["check", "verify", "validate", "assert"], ["equal", "equals", "value", "matches"], ["delete", "remove"], ["dialog", "window", "popup", "message"], ["create", "new", "add"], ["search", "find", "filter"], ["screenshot", "picture", "image"], ["dropdown", "option", "select", "choose"]];

const showSteps = async () => {
    const wanted = fold($("search").value).split(/\s+/).filter(Boolean).map(w => [w, ...(w.length > 2 ? SYNONYMS.filter(s => s.some(x => x.startsWith(w))).flat() : [])]);

    steps ??= await get("/api/steps");

    let category;

    $("steps").replaceChildren(...steps.flatMap(step => {
        const found = step.examples.filter(e => wanted.every(words => words.some(w => fold(`${e} ${step.description} ${step.category}`).includes(w))));
        const title = found.length && step.category !== category ? [element("h3", step.category)] : [];

        category = found.length ? step.category : category;
        return [...title, ...found.map(example => Object.assign(button(example, () => fillStep({ text: example, rows: [] }), "link"), { title: step.description }))];
    }));

    if (!$("steps").children.length) {
        $("steps").append(element("p", t("noSentence"), "soft"));
    }
};

const openPicker = title => {
    $("pickerTitle").textContent = title;
    $("choose").hidden = false;
    $("fill").hidden = true;
    $("search").placeholder = t("searchStep");
    $("search").setAttribute("aria-label", t("searchStep"));
    $("search").value = "";

    if (!$("picker").open) {
        $("picker").showModal();
    }
};

const pickStep = async keep => {
    keepStep = keep;
    edited = undefined;
    openPicker(t("addTitle"));
    await showSteps();
    $("search").focus();
};

const editStep = async (block, keep) => {
    keepStep = keep;
    edited = block;
    openPicker(t("editTitle"));
    await fillStep(block);
};

const isQuoted = source => /^(?:"[^"]*"|'[^']*'|“[^”]*”|«[^»]*»)$/.test(source);
const unquote = source => isQuoted(source) ? source.slice(1, -1) : source;
const quote = value => {
    const [open, close] = ["\"\"", "“”", "«»"].find(([a, b]) => !value.includes(a) && !value.includes(b)) ?? "“”";

    return `${open}${value}${close}`;
};
// In cells, quotes around the whole value are no part of it. So whoever enters some needs others around them.
const cellOf = (value, source) => value === unquote(source) ? source : value && isQuoted(source) || isQuoted(value) && !value.startsWith("'") ? quote(value) : value;
const shownCell = source => source.startsWith("'") ? source : unquote(source);
/** Several texts in quotes are several values, which nobody sees before the test ran */
const adviseList = input => {
    const about = element("span", "", "soft");
    const update = () => {
        const parts = [...input.value.matchAll(/"([^"]*)"|“([^”]*)”|«([^»]*)»/g)];
        const isList = parts.length > 1 && /^(?:and|or|y|e|o|und|oder|et|ou|[\s,;])*$/i.test(input.value.replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, " "));

        about.textContent = isList ? t("severalValues", parts.map(p => p[1] ?? p[2] ?? p[3]).join(" · ")) : "";
        about.hidden = !isList;
    };

    input.addEventListener("input", update);
    update();
    return about;
};

const renderForms = async () => {
    forms = await get(`/api/forms?fake=${isFake()}`);

    const chosen = $("formTable").value;

    $("formTable").replaceChildren(...(Object.keys(forms).length ? Object.keys(forms).map(name => element("option", name, "", { value: name })) : [element("option", t("noForm"), "", { value: "" })]));
    $("formTable").value = forms[chosen] ? chosen : Object.keys(forms).at(-1) ?? "";
};

/** Names of the form which fit, e.g. the options of the field which was chosen */
const suggest = (name, field) => {
    const form = forms[$("formTable").value];
    const attribute = form?.fields.find(f => fold(f.label) === fold(field ?? ""));
    const yesNo = locale() === "es" ? ["Sí", "No"] : ["Yes", "No"];

    return {
        field: form?.fields.map(f => f.label), column: form?.fields.map(f => f.label), target: form?.fields.map(f => f.label),
        value: attribute?.type === "boolean" && !attribute.options.length ? yesNo : attribute?.options, values: attribute?.options, options: attribute?.options, record: attribute?.options,
        entity: Object.keys(forms), tab: form?.tabs, section: form?.sections, subgrid: form?.subgrids, button: form?.buttons, user: state.users
    }[name] ?? [];
};

const offer = (input, name, field) => {
    input.setAttribute("list", "names");
    input.onfocus = () => $("names").replaceChildren(...suggest(name, field?.()).map(value => element("option", "", "", { value })));
};

const readRows = () => [...$("rows").querySelectorAll(".pair")].map(pair => [...pair.querySelectorAll("input")].map(i => cellOf(i.value.trim(), i.dataset.source ?? ""))).filter(cells => cells.some(Boolean));

/** Shows the parts of a sentence as fields */
const fillStep = async step => {
    const { id, slots = [], needsTable } = await send("POST", "/api/match", { text: step.text });
    const description = steps?.find(s => s.id === id)?.description;

    await renderForms();
    $("choose").hidden = true;
    $("fill").hidden = false;
    $("fillAbout").textContent = description ?? "";
    $("keepStep").textContent = t(edited ? "keep" : "keepNew");
    $("sentence").value = step.text;
    $("notUnderstood").hidden = !!id;

    // Parts are replaced from the end, so that the others stay where they are
    let from = 0;
    const parts = slots.map(({ name, source }) => {
        const at = step.text.indexOf(source, from);

        from = at < 0 ? from : at + source.length;
        return { name, source, at, input: element("input", "", "", { type: "text", autocomplete: "off", required: true, value: unquote(source) }) };
    }).filter(p => p.at >= 0);
    const fieldOf = () => parts.find(p => p.name === "field" || p.name === "column")?.input.value;
    const compose = needsQuotes => parts.toReversed().reduce((text, { source, at, input }) => {
        const value = input.value.trim();
        const written = value === unquote(source) ? source : /^\{\{[^{}]*\}\}$/.test(value) ? value : isQuoted(source) || needsQuotes ? quote(value) : value;

        return text.slice(0, at) + written + text.slice(at + source.length);
    }, step.text);
    let composing = 0;

    composed = undefined;
    const update = guarded(async () => {
        const turn = ++composing;

        $("sentence").value = compose(false);

        // Some names are only understood in quotes
        // The same sentence is not enough, as a part of a name can be taken for something else
        const isFine = async text => {
            const found = await send("POST", "/api/match", { text });

            return found.id === id && parts.every(({ name, input }) => found.slots.some(s => s.name === name && [s.text, unquote(s.source)].includes(input.value.trim())));
        };
        const plain = await isFine(compose(false));
        const quoted = plain ? false : await isFine(compose(true));

        if (turn === composing) {
            $("sentence").value = compose(quoted);
            $("notUnderstood").hidden = plain || quoted;
        }
    });

    $("slots").replaceChildren(...parts.map(({ name, input }) => {
        input.oninput = () => { composed = update(); };
        offer(input, name, fieldOf);
        return group("label", "", element("span", t(texts[`slot_${name}`] ? `slot_${name}` : "slot_value")), input);
    }));

    const rows = step.rows.length ? step.rows : needsTable ? [["", ""]] : [];
    const addRow = cells => {
        const inputs = cells.map((value, i) => {
            const input = element("input", "", "", { type: "text", autocomplete: "off", value: shownCell(value), placeholder: t(i ? "fieldValue" : "fieldName") });

            input.dataset.source = value;

            input.setAttribute("aria-label", t(i ? "fieldValue" : "fieldName"));
            return input;
        });

        offer(inputs[0], "field");
        inputs.slice(1).forEach(input => offer(input, "value", () => inputs[0].value));

        const pair = group("div", "pair", ...inputs, iconButton("x-mark", () => { pair.remove(); advice.remove(); }, t("remove")));
        const advice = group("div", "advice", ...inputs.slice(1).map(adviseList));

        $("rows").insertBefore(pair, $("rows").lastElementChild);
        $("rows").insertBefore(advice, $("rows").lastElementChild);
    };

    $("rows").replaceChildren();

    if (rows.length) {
        $("rows").append(group("p", "", button(t("addRow"), () => addRow(rows[0].map(() => "")), "small")));
        rows.forEach(addRow);
    }

    $("sentence").oninput = guarded(async () => {
        const text = $("sentence").value;
        const match = await send("POST", "/api/match", { text });

        if (text === $("sentence").value) {
            $("notUnderstood").hidden = !!match.id;
        }
    });
    ($("slots").querySelector("input") ?? $("rows").querySelector("input") ?? $("sentence")).focus();
};

/** Follows the output of a job line by line */
const stream = async (body, signal, onEvent) => {
    const response = await call("/api/job", { method: "POST", body: JSON.stringify({ ...body, fake: isFake() }), signal });
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    let code = 1;

    for (let part = await reader.read(); !part.done; part = await reader.read()) {
        const lines = (rest + part.value).split("\n");

        rest = lines.pop();

        for (const event of lines.map(line => JSON.parse(line))) {
            if (event.event === "end") {
                code = event.code;
            }
            else {
                const number = /^Approve the sign in .*number (\S+)\.$/.exec(event.text)?.[1];

                if (number) {
                    event.text = t("approve", number);
                    tell(event.text);
                }

                onEvent(event);
            }
        }
    }

    tell();
    return code;
};

// ------------------------------------------------------------------------------------------------ running

const renderRun = () => {
    const isRun = live?.kind === "run";

    $("stop").hidden = !job;
    putText($("stop"), t(live?.stopping ? "stopNow" : "stop"));
    $("pause").hidden = !job || !isRun || live.isCode || live.paused || live.stopping;
    $("next").hidden = $("continue").hidden = !job || !isRun || !live.paused || live.stopping;
    $("runTitle").textContent = live?.title ?? "";
    $("run").classList.toggle("busy", !!job && !live?.paused);
    $("runHint").textContent = live?.hint ?? "";
};

/** Starts a job, shows it, and resolves with whether it worked */
const start = async (body, title, hint, onEvent) => {
    if (job) {
        throw new Error(t("busy"));
    }

    const controller = job = new AbortController();

    live = { kind: body.kind, title, hint, log: [], isCode: isCodeOnly(body.targets ?? []) };
    view = "run";
    $("log").replaceChildren();
    $("now").textContent = "";
    $("live").querySelector("figure").hidden = true;
    tell();
    render();

    try {
        const code = await stream(body, controller.signal, event => {
            if (event.event === "log") {
                live.log.push(event.text);
                $("log").append(element("div", event.text));
            }
            else {
                onEvent?.(event);
            }

            $("log").scrollTop = $("log").scrollHeight;
        });

        live.title = t(live.stopping ? "stopped" : code ? "error" : "done");
        live.stopped = !!live.stopping;
        return !code;
    }
    catch (e) {
        live.title = t(live.stopping ? "stopped" : "error");
        live.stopped = !!live.stopping;

        if (!live.stopping) {
            throw e;
        }

        return false;
    }
    finally {
        job = undefined;
        live.hint = "";
        await refresh();
    }
};

const control = command => send("POST", "/api/control", { command });

const run = async (targets, options = {}) => {
    let id;
    let row;
    const isCode = isCodeOnly(targets ?? []);
    const hasCode = isCode || (targets ?? []).some(target => isCodeOnly([target]));
    const where = isFake() ? t("simulated") : state.url;

    await start({ kind: "run", watch: $("watch").checked, video: $("video").checked, slowMo: Number($("speed").value), ...(targets ? { targets } : {}), ...options }, t("running"), `${isCode ? "" : `${t("runHint", where)} `}${hasCode ? t("codeHint", where || t("noEnvironment")) : ""}`.trim(), event => {
        const { step, status } = event;

        if (event.event === "run") {
            id = event.id;
        }
        else if (event.event === "frame") {
            $("frame").src = `data:image/jpeg;base64,${event.image}`;
            $("live").querySelector("figure").hidden = false;
        }
        else if (event.event === "paused") {
            live.paused = true;
            live.title = t("paused");
            renderRun();
        }
        else if (event.event === "scenarioStart") {
            $("log").append(element("h3", event.name));

            // Playwright can only be stopped
            if (event.isCode && !live.isCode) {
                live.isCode = true;
                renderRun();
            }
        }
        else if (event.event === "stepStart") {
            row = group("div", "", mark("running"), step.text);
            $("now").textContent = step.text;
            $("log").append(row);
        }
        else if (event.event === "step") {
            const done = group("div", COLORS[step.status] ?? "soft", mark(step.status), step.text);

            if (row) {
                row.replaceWith(done);
            }
            else {
                $("log").append(done);
            }

            row = undefined;

            if (step.error) {
                $("log").append(element("div", step.error, "error"));
            }
        }
        else if (event.event === "scenarioEnd" && status === "failed" && event.error && !$("log").textContent.includes(event.error)) {
            $("log").append(element("div", event.error, "error"));
        }
    });

    // Without results, the messages of the run tell what is wrong
    if (state.runs.some(r => r.id === id) && view === "run") {
        live = undefined;
        await showResult(id);
    }
};

const signIn = async user => {
    if (await start({ kind: "login", ...(user ? { user } : {}) }, t("loginTitle"), t("loginHint"))) {
        if (!user) {
            $("fake").checked = false;
        }

        await show("home");
        tell(t("signedIn"));
    }
};

/** Runs a job which writes tests, and tells which ones are new */
const create = async (...args) => {
    const before = new Set(state.files.map(f => f.file));

    await start(...args);
    return state.files.filter(f => !before.has(f.file));
};

const renderCreate = () => {
    const ready = isReady();

    $("record").disabled = !ready || !!job;
    // The AI can write without an environment, it just does not know the names of the fields
    $("generate").disabled = $("excel").disabled = $("importCases").disabled = $("createFile").disabled = !!job;
    $("fromForm").disabled = !ready;
    $("guessed").hidden = ready;
    $("noAi").hidden = !!state.ai;
    $("new").hidden = !!cases;
    $("cases").hidden = !cases;
    $("casesTitle").textContent = cases ? t("casesTitle", cases.list.length) : "";
};

// ------------------------------------------------------------------------------------------------ results

let shown;
let pictures = [];

/** Pictures and videos need the token as well, so they are fetched instead of linked */
const media = async (id, file) => {
    const url = URL.createObjectURL(await (await call(`/api/media?run=${encodeURIComponent(id)}&file=${encodeURIComponent(file)}`)).blob());

    pictures.push(url);
    return url;
};

const evidence = (id, file, title) => {
    const box = element("div", "", "evidence");
    const item = element(file.endsWith(".webm") ? "video" : "img", "", "", file.endsWith(".webm") ? { controls: true } : { alt: title });

    item.setAttribute("aria-label", title);
    media(id, file).then(url => {
        item.src = url;
        box.append(item);
    }, () => box.append(element("p", t("mediaGone"), "soft")));
    return box;
};

/** Is only filled once it is opened, as a run can have hundreds of pictures */
const foldable = (title, content, isOpen) => {
    const details = group("details", "", group("summary", "", ...title));

    details.addEventListener("toggle", () => {
        if (details.open && details.children.length === 1) {
            details.append(...content());
        }
    });
    details.open = isOpen;
    return details;
};

const renderRuns = () => {
    $("noRuns").hidden = !!state.runs.length;
    $("history").hidden = $("toHistory").hidden = !state.runs.length;
    $("runs").replaceChildren(...state.runs.map(r => {
        const names = r.names ? r.names.join(", ") + (r.total > r.names.length ? ` +${r.total - r.names.length}` : "") : t("oldRun");
        const row = group("li", "",
            r.names && mark(r.failed ? "failed" : r.isGreen ? "passed" : r.isStopped || r.stopped ? "stopped" : "failed"),
            button(`${formatRun(r.id)} · ${names}`, () => r.names ? showResult(r.id) : send("POST", "/api/report", { id: r.id, what: "report" }), "link"),
            r.names && element("span", `${r.passed}/${r.passed + r.failed + r.stopped} · ${placeOf(r.environment)}`, "soft"));

        row.toggleAttribute("aria-current", r.id === shown);
        return row;
    }));
};

const showResult = async id => {
    if (open && !await leaveEditor()) {
        return;
    }

    const { scenarios, environment, durationMs, code, stopped, messages = [], hasReport, hasCodeReport } = await get(`/api/run?id=${encodeURIComponent(id)}`);
    const done = scenarios.filter(s => s.status !== "skipped");
    const failed = done.filter(s => s.status === "failed");
    const passed = done.filter(s => s.status === "passed");
    const files = new Set(state.files.map(f => f.file));
    const isStopped = stopped || done.some(s => s.status === "stopped");
    // It ended early, or could not do what was asked for, e.g. write the report
    const isBroken = !!code && !failed.length && !isStopped;
    const isGood = !code && !isStopped && passed.length > 0 && passed.length === done.length;
    const title = failed.length ? t("failed", failed.length, done.length) : isStopped ? t("stoppedRun", passed.length) : isBroken ? t("brokenRun", passed.length) : isGood ? t("passed", done.length) : t("nothingRan");

    /** Scenarios are found by name, as their lines change when the file is edited */
    const again = list => [...new Map(list.flatMap(s => state.files.filter(f => f.file === s.file).flatMap(f => (f.isCode && f.scenarios.some(x => isSame(x, s)) ? f.scenarios.filter(x => isSame(x, s)) : f.scenarios.filter(x => x.names.includes(s.name))).map(x => [keyOf(f.file, x.line), { file: f.file, line: x.line }])))).values()];
    const starter = (text, list, className = "") => Object.assign(button(text, () => run(again(list)), className), { disabled: !canRun(again(list)) });
    const openPart = what => () => send("POST", "/api/report", { id, what });

    pictures.forEach(url => URL.revokeObjectURL(url));
    pictures = [];
    shown = id;
    view = "results";
    render();

    const box = group("section", "",
        element("h2", title, failed.length || isBroken ? "bad" : isGood ? "good" : ""),
        element("p", `${formatRun(id)} · ${placeOf(environment)}`, "soft"),
        done.length < scenarios.length && done.length > 0 && element("p", t("notRun", scenarios.length - done.length)),
        // Playwright left them out, which nobody may overlook
        ...scenarios.filter(s => s.isCode && s.status === "skipped" && s.notes).slice(0, 20).map(s => element("div", `${s.name}: ${s.notes.join("\n")}`, "notice")),
        done.length > 0 && group("div", "numbers",
            ...[[passed.length, "statusPassed"], [failed.length, "statusFailed"], [t("seconds", (durationMs / 1000).toFixed(1)), "took"]].map(([value, name]) => group("div", "", element("strong", value), element("span", t(name), "soft"))),
            group("div", "share", ...[[passed, "good"], [failed, "bad"]].map(([list, name]) => {
                const part = element("i", "", name);

                part.style.width = `${100 * list.length / done.length}%`;
                return part;
            }))),
        group("div", "row",
            withIcon("play", starter(t("again"), done, "main")),
            failed.length > 0 && failed.length < done.length && withIcon("arrow-path", starter(t("againFailed"), failed)),
            hasReport && withIcon("chart-bar", button(t("report"), openPart("report"))),
            hasCodeReport && withIcon("chart-bar", button(t("codeReport"), openPart("code"))),
            hasReport && withIcon("document-arrow-down", button(t("pdf"), async () => {
                if (await start({ kind: "pdf", run: id }, t("makingPdf"), "")) {
                    live = undefined;
                    await showResult(id);
                    await openPart("pdf")();
                }
            })),
            withIcon("table-cells", button(t("csv"), openPart("table"))),
            withIcon("folder-open", button(t("openFolder"), openPart("folder"))),
            withIcon("trash", button(t("removeRun"), async () => {
                if (await ask({ title: t("removeRun"), text: t("removeRunText"), ok: t("remove") })) {
                    state = await (await call(`/api/run?id=${encodeURIComponent(id)}`, { method: "DELETE" })).json();
                    shown = undefined;
                    $("result").replaceChildren();
                    render();
                }
            }, "danger"))),
        isBroken && messages.length > 0 && element("div", messages.join("\n"), "error"));
    const left = done.flatMap(s => s.left ?? []);

    // Stopped at once, so there was no time for looking what stays
    if (isStopped && !hasReport && !hasCodeReport) {
        box.append(element("div", t("stoppedAtOnce"), "notice"));
    }

    if (left.length) {
        box.append(group("div", "notice", element("strong", t("left", left.length)), element("p", t("leftAbout"), "soft"), ...left.map(r => element("div", `${r.name ?? ""} (${r.entityType} ${r.id})`.trim()))));
    }

    for (const scenario of done) {
        const { name, feature, tags, status, durationMs: took, error, failedLine, screenshot, video, file, notes, line } = scenario;
        const { isCode } = scenario;
        const wrong = scenario.steps.find(s => s.status === "failed");
        const difference = /[^\\/]+-diff\.png/.exec(wrong?.error ?? "")?.[0];

        box.append(foldable([mark(status), name, ...tags.filter(x => !name.includes(x)).map(x => element("span", x, "tag")),
            // Other tests can have the same title, or run somewhere else
            ...(scenario.isCode ? [element("span", ` ${[feature, scenario.environment === environment ? "" : placeOf(scenario.environment)].filter(Boolean).join(" · ")}`, "soft")] : []),
            ...(scenario.isCode && status === "passed" && notes ? [element("span", t("retried"), "tag")] : []), element("span", ` ${t("seconds", (took / 1000).toFixed(1))}`, "soft")], () => [
            ...(notes ? [element("div", notes.join("\n"), "notice")] : []),
            ...scenario.steps.map(step => {
                const title = [mark(status === "stopped" && step.status === "failed" ? "stopped" : step.status), step.text, element("span", ` ${t("seconds", (step.durationMs / 1000).toFixed(1))}`, "soft")];

                return group("div", "",
                    step.screenshot ? foldable(title, () => [evidence(id, step.screenshot, step.text)], false) : group("div", "plain", ...title),
                    step.error && element("div", step.error, "error"));
            }),
            ...(error && error !== wrong?.error && status === "failed" ? [element("div", error, "error")] : []),
            ...(difference ? [element("h3", t("difference")), evidence(id, difference, `${t("difference")}: ${name}`), group("p", "", Object.assign(button(t("acceptLook"), async () => {
                if (await ask({ title: t("acceptLook"), text: t("acceptLookText"), ok: t("acceptLook") })) {
                    await run(again([scenario]), { acceptLook: true });
                }
            }, "small", `${t("acceptLook")}: ${name}`), { disabled: !isReady() || !!job || !again([scenario]).length }))] : []),
            ...(screenshot ? [element("h3", t(status === "stopped" ? "whenStopped" : "whenFailed")), evidence(id, screenshot, `${t(status === "stopped" ? "whenStopped" : "whenFailed")}: ${name}`)] : []),
            ...(isCode && !screenshot && !video && !scenario.steps.some(s => s.screenshot) ? [element("p", t("codePictures"), "soft")] : []),
            ...(video ? [element("h3", t("videoOf")), evidence(id, video, `${t("videoOf")}: ${name}`)] : []),
            ...(files.has(file) ? [group("div", "row bar",
                button(t(isCode ? "viewCode" : "openTest"), () => openFile(file, failedLine ?? (isCode ? line : undefined)), "small", `${t(isCode ? "viewCode" : "openTest")}: ${name}`),
                status === "failed" && !isCode && button(t("askAi"), async () => {
                    await openFile(file, failedLine);
                    $("wish").value = t("askAiText", wrong?.text ?? name, wrong?.error ?? error);
                    $("wish").scrollIntoView({ block: "center" });
                    $("wish").focus();
                }, "small", `${t("askAi")}: ${name}`))] : [])
        ], status !== "passed" || done.length === 1));
    }

    $("result").replaceChildren(box);

    if (failed.length) {
        const fixes = await get(`/api/fixes?id=${encodeURIComponent(id)}`);

        if (fixes.length && shown === id) {
            box.querySelector(".row").after(group("div", "notice",
                element("strong", t("fixes")),
                element("p", t("fixesAbout"), "soft"),
                ...fixes.map(({ file, wanted, suggestion, lines }) => group("div", "", button(t("fix", wanted, suggestion), async () => {
                    const read = async () => (await get(`/api/file?file=${encodeURIComponent(file)}`)).content;
                    const before = await read();

                    state = await send("POST", "/api/fixes", { id, file, wanted });

                    const after = await read();

                    await showResult(id);
                    tell(`${t("fixed")} `);
                    $("told").append(button(t("undo"), async () => {
                        state = await send("PUT", "/api/file", { file, content: before, before: after });
                        tell();
                        await showResult(id);
                    }, "small"));
                }), group("pre", "difference", element("span", `${file}\n`), ...lines.flatMap(l => [element("del", `- ${l.before.trim()}`), element("ins", `+ ${l.after.trim()}`)]))))));
        }
    }
};

// ------------------------------------------------------------------------------------------------ settings

const addVariable = (name = "", value = "", original = value) => {
    const pair = group("div", "pair", ...[["variableName", name], ["variableValue", value]].map(([key, text]) => {
        const input = element("input", "", "", { type: "text", autocomplete: "off", value: text, placeholder: t(key) });

        input.setAttribute("aria-label", t(key));
        return input;
    }), iconButton("x-mark", () => pair.remove(), t("remove")));

    pair.original = original;
    $("variables").append(pair);
};

let settled;

const readSettings = () => ({
    artifactsDir: $("artifactsDir").value,
    closeHints: $("closeHints").checked,
    timeout: Number($("timeout").value),
    portalUrl: $("portalUrl").value,
    variables: Object.fromEntries([...$("variables").children].map(pair => {
        const [name, value] = [...pair.querySelectorAll("input")].map(i => i.value);

        // Numbers stay numbers
        return [name, value === String(pair.original) ? pair.original : value];
    }))
});

const fillSettings = () => {
    const { artifactsDir, closeHints, timeout, portalUrl, variables } = state.settings;

    $("artifactsDir").value = artifactsDir;
    $("closeHints").checked = closeHints;
    $("timeout").value = timeout;
    $("portalUrl").value = portalUrl;
    $("variables").replaceChildren();
    Object.entries(variables).forEach(([name, value]) => addVariable(name, String(value), value));
    settled = JSON.stringify(readSettings());
};

const saveSettings = async () => {
    state = await send("POST", "/api/settings", readSettings());
    render();
    fillSettings();
};

const renderSettings = () => {
    $("pickFolder").hidden = !state.canPickFolder;
    $("changeProject").hidden = !state.canChangeProject;
    $("changeProject").disabled = !!job;
    $("folder").textContent = state.folder;
    $("ownSteps").textContent = state.settings.steps.length ? state.settings.steps.join(", ") : t("noOwnSteps");
};

// ------------------------------------------------------------------------------------------------ what the buttons do

document.querySelectorAll("nav button").forEach(b => {
    b.onclick = guarded(async () => {
        const isOpen = view === "settings";

        if (await show(b.dataset.view) && b.dataset.view === "settings" && !isOpen) {
            fillSettings();
        }
    });
});

$("setup").onsubmit = guarded(async () => {
    const isFirst = !state.initialized;

    state = await send("POST", "/api/setup", { url: $("url").value, language: $("language").value });
    $("url").value = state.url ?? "";
    $("fake").checked = !state.url;
    steps = undefined;
    render();

    if (isFirst && isFake()) {
        await show("tests");
    }
});
$("login").onclick = guarded(() => signIn());
$("keepCredentials").onsubmit = guarded(async () => {
    state = await send("POST", "/api/credentials", { userName: $("login1").value, password: $("login2").value, mfaSecret: $("login3").value });
    $("keepCredentials").reset();
    render();
});
$("forget").onclick = guarded(async () => {
    state = await (await call("/api/credentials", { method: "DELETE" })).json();
    render();
});
$("addUser").onsubmit = guarded(async () => {
    const name = $("userName").value;

    $("userName").value = "";
    await signIn(name);
});
$("app").onchange = guarded(async () => {
    if ($("app").value) {
        state = await send("POST", "/api/setup", { app: $("app").value });
        render();
    }
});
$("fake").onchange = () => render();
$("language").onchange = guarded(async () => {
    steps = undefined;

    if (state.initialized) {
        state = await send("POST", "/api/setup", { language: $("language").value });
    }

    render();
});

$("loadTests").onclick = guarded(async () => {
    const folder = state.canPickFolder ? (await send("POST", "/api/folder", {})).folder : await ask({ title: t("loadTests"), text: t("loadText"), value: "", maxLength: 400, ok: t("loadOk") });

    if (folder) {
        const known = new Set(state.files.map(f => f.file));

        try {
            state = await send("POST", "/api/tests", { folder });
        }
        catch (e) {
            if (e.status !== 409 || !state.canChangeProject) {
                throw e;
            }

            if (await ask({ title: t("ownProject"), text: t("ownProjectText"), ok: t("openProject") })) {
                await send("POST", "/api/project", { folder });
            }

            return;
        }

        render();
        tell(t("loadedNow", state.files.filter(f => !known.has(f.file)).reduce((sum, f) => sum + f.scenarios.length, 0)));
    }
});
$("find").oninput = $("tag").onchange = $("status").onchange = () => renderTests();
$("runAll").onclick = guarded(() => {
    const files = selected.size ? withScenarios((file, s) => selected.has(keyOf(file, s.line))) : shownFiles();

    return run(targetsOf(files));
});
$("runFailed").onclick = guarded(() => run(targetsOf(withScenarios((file, s) => outcomeOf(file, s) === "failed"))));

for (const id of ["watch", "video", "speed"]) {
    const property = id === "speed" ? "value" : "checked";

    // Only a convenience, a window without storage works as well
    try {
        const kept = localStorage.getItem(id);

        $(id)[property] = property === "value" ? kept ?? "250" : kept === "true";
    }
    catch { /* keeps the default */ }

    $(id).onchange = () => {
        try {
            localStorage.setItem(id, $(id)[property]);
        }
        catch { /* is asked again next time */ }
    };
}

$("toHistory").onclick = () => $("history").scrollIntoView({ behavior: "smooth" });
$("asText").onclick = () => switchTo(true);
$("asSteps").onclick = () => switchTo(false);
$("content").oninput = () => {
    $("saved").textContent = "";
    checkSoon();
};
$("insert").onclick = guarded(() => pickStep(step => {
    const area = $("content");
    const end = area.value.indexOf("\n", area.selectionStart);
    const at = end < 0 ? area.value.length : end;

    area.setRangeText(`${at && area.value[at - 1] !== "\n" ? "\n" : ""}${format(step).join("\n")}`, at, at, "end");
    area.focus();
    void check();
}));
$("undo").onclick = () => {
    remember();
    setContent(open.history.pop(), true);
};
$("fromForm").onchange = () => { $("description").required = !$("fromForm").checked; };
document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && view === "editor" && !document.querySelector("dialog[open]")) {
        void guarded(saveFile)(event);
    }
});
$("saveFile").onclick = guarded(saveFile);
$("saveRun").onclick = guarded(async () => {
    const { file } = open;
    const edited = open;

    await saveFile();

    // Somebody can close it or go on writing meanwhile
    if (open === edited && !isChanged() && !open.problems.length) {

        open = undefined;
        await run([{ file }]);
    }
});
$("closeFile").onclick = guarded(() => show("tests"));
$("change").onsubmit = guarded(proposeChange);

$("search").oninput = guarded(showSteps);
$("otherStep").onclick = guarded(async () => {
    openPicker($("pickerTitle").textContent);
    await showSteps();
    $("search").focus();
});
$("closePicker").onclick = () => $("picker").close();
$("fill").onsubmit = guarded(async () => {
    await composed;

    const text = $("sentence").value.trim();

    if (text) {
        const { indent, header, isTable } = edited ?? {};

        $("picker").close();
        keepStep({ text, rows: readRows(), indent, header, isTable });
    }
});
$("readForm").onclick = guarded(async () => {
    const table = await ask({ title: t("readFormTitle"), text: t("readFormText"), value: $("formTable").value || "account", ok: t("readForm") });

    if (!table) {
        return;
    }

    const said = [];

    job = new AbortController();
    $("readForm").disabled = true;
    $("reading").textContent = t("readingForm");

    try {
        const code = await stream({ kind: "describe", table }, job.signal, event => said.push(event.text));

        await renderForms();

        if (!code) {
            $("formTable").value = table.toLowerCase();
        }

        $("reading").textContent = code ? said.join(" ") : t("formRead");
    }
    finally {
        job = undefined;
        $("readForm").disabled = false;
        render();
    }
});

$("record").onclick = guarded(async () => {
    const [recorded] = await create({ kind: "record" }, t("recordTitle"), t("recordHint"));

    if (recorded) {
        const name = await ask({ title: t("recordName"), value: "", ok: t("keep"), isOptional: true });

        // All recordings would look the same in the results
        if (typeof name === "string") {
            const { content } = await get(`/api/file?file=${encodeURIComponent(recorded.file)}`);

            state = await send("PUT", "/api/file", { file: recorded.file, content: content.replace(/^(##?) .*$/gm, (_, level) => `${level} ${name}`), before: content });
        }

        await openFile(recorded.file);
    }
});
$("ask").onsubmit = guarded(async () => {
    const [written] = await create({ kind: "generate", description: $("description").value, table: $("table").value, fromForm: $("fromForm").checked && !$("fromForm").disabled }, t("generating"), t("generatingHint"));

    if (written) {
        $("description").value = "";
        await openFile(written.file);
    }
});
$("excel").onchange = guarded(async () => {
    const [chosen] = $("excel").files;

    if (!chosen) {
        return;
    }

    try {
        const { file } = await (await call(`/api/upload?name=${encodeURIComponent(chosen.name)}`, { method: "POST", body: chosen })).json();

        if (await start({ kind: "cases", file }, t("reading", chosen.name), t("readingHint"))) {
            cases = { file, list: await get(`/api/cases?file=${encodeURIComponent(file)}`) };
            $("caseList").replaceChildren(...cases.list.map(({ id, name, table, description }) => {
                const label = group("label", "check", element("input", "", "", { type: "checkbox", value: id, checked: true }), element("span", `${id} · ${name}${table ? ` (${table})` : ""}`));

                label.title = description;
                return label;
            }));
            await show("create");
        }
    }
    finally {
        // Choosing the same file again has to work
        $("excel").value = "";
    }
});
$("importCases").onclick = guarded(async () => {
    const only = [...$("caseList").querySelectorAll("input:checked")].map(box => box.value);

    if (!only.length) {
        throw new Error(t("noCase"));
    }

    const { file } = cases;
    const written = await create({ kind: "import", file, only }, t("importing"), t("importingHint"));

    cases = undefined;

    if (written.length) {
        // Somebody can have gone somewhere else meanwhile
        if (view === "run") {
            await show("tests");
        }

        tell(t("imported", written.length));
    }
});
$("closeCases").onclick = () => {
    cases = undefined;
    render();
};
$("write").onsubmit = guarded(async () => {
    const { file } = await send("POST", "/api/file", { name: $("name").value });

    $("name").value = "";
    await refresh();
    await openFile(file);
});

$("pause").onclick = guarded(() => control("pause"));
$("next").onclick = guarded(() => control("next"));
$("continue").onclick = guarded(async () => {
    await control("continue");
    live.paused = false;
    live.title = t("running");
    renderRun();
});
$("stop").onclick = guarded(async () => {
    const isAgain = live.stopping;

    live.stopping = true;

    // Only a run has something to clean up
    if (live.kind === "run" && !isAgain) {
        live.hint = t("stopping");
        renderRun();
        await control("stop");
        return;
    }

    await control("kill");
});

$("options").onsubmit = guarded(async () => {
    await saveSettings();
    tell(t("settingsSaved"));
});
$("addVariable").onclick = () => addVariable();
$("pickFolder").onclick = guarded(async () => {
    const { folder } = await send("POST", "/api/folder", {});

    $("artifactsDir").value = folder ?? $("artifactsDir").value;
});
$("openFolder").onclick = guarded(() => send("POST", "/api/report", { what: "folder" }));
$("changeProject").onclick = guarded(() => send("POST", "/api/project", {}));

window.onbeforeunload = event => {
    // Closing the page stops what is running
    if (isChanged() || job) {
        event.preventDefault();
    }
};

$("language").value = navigator.language.startsWith("es") ? "es" : "en";
texts = TEXTS[$("language").value];
void guarded(async () => {
    state = await get("/api/state");
    $("url").value = state.url ?? "";
    $("fake").checked = !state.url;
    view = state.initialized && isReady() ? "tests" : "home";
    render();
})();
