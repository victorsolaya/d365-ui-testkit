// Everything the extension knows comes from the command line of the testkit in the project, so that both always speak the same language
const { execFile, spawn } = require("node:child_process");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

const LANGUAGE = "d365-scenario";

const scriptOf = folder => {
    const script = path.join(folder, "node_modules", "d365-ui-testkit", "dist", "cli", "index.js");

    if (!existsSync(script)) {
        throw new Error("d365-ui-testkit is not installed in this folder. Run: npm install --save-dev d365-ui-testkit");
    }

    return script;
};

/** Runs d365-test of the project and returns what it writes, whatever its exit code is */
const cli = (folder, args) => new Promise((resolve, reject) => {
    const script = scriptOf(folder);

    execFile(process.execPath, [script, ...args], { cwd: folder, maxBuffer: 1 << 25, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }, (error, stdout, stderr) => stdout ? resolve(stdout) : reject(new Error(stderr || error?.message || "No answer")));
});

const folderOf = uri => vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath ?? path.dirname(uri.fsPath);

const lineRange = line => new vscode.Range(Math.max(line - 1, 0), 0, Math.max(line - 1, 0), 0);

/**
 * Shows the scenarios in the test view and next to their headings, runs them and shows the errors at the steps which failed
 *
 * @param check Reads a file again and updates its scenarios
 */
const createTests = check => {
    const controller = vscode.tests.createTestController("d365", "D365 scenarios");

    /** @param scenarios What "check --json" found in the file. The rows of an outline share a line and are one item. */
    const update = (uri, scenarios) => {
        if (!scenarios.length) {
            controller.items.delete(uri.toString());
            return;
        }

        const lines = readFileSync(uri.fsPath, "utf8").split(/\r?\n/);
        const file = controller.items.get(uri.toString()) ?? controller.createTestItem(uri.toString(), path.basename(uri.fsPath), uri);

        const seen = new Map();

        file.children.replace([...new Set(scenarios.map(s => s.line))].map(line => {
            const label = (lines[line - 1] ?? "").replace(/^#+\s*/, "").replace(/\s@[\w-]+/g, "").trim() || `Line ${line}`;

            seen.set(label, (seen.get(label) ?? 0) + 1);

            // Lines change while editing, and results must not move to another scenario
            const item = controller.createTestItem(`${label}#${seen.get(label)}`, label, uri);

            item.range = lineRange(line);
            return item;
        }));
        controller.items.add(file);
    };

    const runFolder = (folder, items, run, token) => new Promise((resolve, reject) => {
        // Items of files stand for all of their scenarios
        const keyOf = (uri, line) => `${uri}:${line}`;
        const wanted = new Map(items.flatMap(item => item.children.size ? [...item.children].map(([, child]) => child) : [item]).map(item => [keyOf(item.uri, item.range.start.line + 1), item]));
        const paths = items.map(item => `${path.relative(folder, item.uri.fsPath)}${item.range ? `:${item.range.start.line + 1}` : ""}`);
        const itemOf = ({ file, line }) => wanted.get(keyOf(vscode.Uri.file(path.resolve(folder, file)), line));
        const print = text => run.appendOutput(`${text.replace(/\r?\n/g, "\r\n")}\r\n`);
        const finished = new Set();
        const failures = new Map();

        const onEvent = ({ event, step, ...scenario }) => {
            if (event === "step") {
                print(`  ${step.status === "passed" ? "✓" : step.status === "failed" ? "✗" : "-"} ${step.text}${step.error ? `\n${step.error}` : ""}`);
                return;
            }

            const item = itemOf(scenario);

            if (event === "scenarioStart") {
                print(`\n${scenario.name}`);
                item && run.started(item);
            }
            else if (item) {
                finished.add(item);

                if (scenario.status === "failed") {
                    const message = new vscode.TestMessage(scenario.error ?? "Failed");

                    message.location = new vscode.Location(item.uri, lineRange(scenario.failedLine ?? scenario.line));
                    failures.set(item, [...failures.get(item) ?? [], message]);
                    run.failed(item, failures.get(item), scenario.durationMs);
                }
                else if (scenario.status === "skipped") {
                    run.skipped(item);
                }
                // Another row of the outline may have failed before
                else if (!failures.has(item)) {
                    run.passed(item, scenario.durationMs);
                }
            }
        };

        // A process instead of a shell, so that names of files are never read as commands
        const child = spawn("node", [scriptOf(folder), "run", ...paths, "--json", ...vscode.workspace.getConfiguration("d365").get("arguments").split(/\s+/).filter(Boolean)], { cwd: folder });
        let errors = "";
        let rest = "";

        wanted.forEach(item => run.enqueued(item));
        token.onCancellationRequested(() => child.kill());
        child.stderr.setEncoding("utf8").on("data", text => { errors += text; });
        child.stdout.setEncoding("utf8").on("data", text => {
            const lines = (rest + text).split("\n");

            rest = lines.pop();
            lines.filter(line => line.startsWith("{")).forEach(line => onEvent(JSON.parse(line)));
        });
        child.on("error", reject);
        child.on("close", () => {
            errors && print(errors);

            // Nothing ran, e.g. because a sentence is not understood or signing in failed
            if (!token.isCancellationRequested) {
                [...wanted.values()].filter(item => !finished.has(item)).forEach(item => run.errored(item, new vscode.TestMessage(errors.trim() || "The scenario did not run")));
            }

            resolve();
        });
    });

    const profile = controller.createRunProfile("Run", vscode.TestRunProfileKind.Run, async (request, token) => {
        const run = controller.createTestRun(request);
        const excluded = request.exclude ?? [];
        let items = request.include ?? [...controller.items].map(([, item]) => item);

        try {
            const files = [...new Set(items.map(item => item.uri.fsPath))].map(file => vscode.Uri.file(file));

            await Promise.all(vscode.workspace.textDocuments.filter(d => d.isDirty && files.some(f => f.fsPath === d.uri.fsPath)).map(d => d.save()));
            // Scenarios are run by their line, which may just have changed
            await Promise.all(files.map(check));

            items = items.flatMap(item => {
                const file = controller.items.get(item.uri.toString());
                const current = item.parent ? file?.children.get(item.id) : file;

                if (!current) {
                    run.errored(item, new vscode.TestMessage("The scenario is not in the file any more"));
                    return [];
                }

                return !item.parent && excluded.some(e => e.parent?.id === item.id) ? [...current.children].map(([, child]) => child) : [current];
            }).filter(item => !excluded.some(e => e.id === item.id && e.uri.toString() === item.uri.toString()));

            for (const folder of new Set(items.map(item => folderOf(item.uri)))) {
                await runFolder(folder, items.filter(item => folderOf(item.uri) === folder), run, token);
            }
        }
        catch (e) {
            items.forEach(item => run.errored(item, new vscode.TestMessage(e.message)));
        }
        finally {
            run.end();
        }
    }, true);

    return { controller, profile, update };
};

exports.activate = context => {
    const diagnostics = vscode.languages.createDiagnosticCollection("d365");
    const steps = new Map();
    /** Labels of fields, options, tabs and buttons which were loaded, by folder */
    const names = new Map();

    const catalogOf = folder => {
        if (!steps.has(folder)) {
            const loading = cli(folder, ["steps", "--json"]).then(JSON.parse);

            steps.set(folder, loading);
            // Try again after the package was installed
            loading.catch(() => steps.delete(folder));
        }

        return steps.get(folder);
    };

    const { controller, profile, update } = createTests(uri => check(folderOf(uri), uri.fsPath));

    /** Checks a file or all files of a folder */
    const check = async (folder, target) => {
        try {
            const { problems, scenarios } = JSON.parse(await cli(folder, ["check", target, "--json"]));
            const uriOf = file => vscode.Uri.file(path.resolve(folder, file));
            const files = target === "." ? [...new Set([...problems, ...scenarios].map(({ file }) => file))] : [target];

            for (const file of files) {
                const uri = uriOf(file);

                update(uri, scenarios.filter(s => uriOf(s.file).fsPath === uri.fsPath));
                diagnostics.set(uri, problems.filter(p => uriOf(p.file).fsPath === uri.fsPath).map(({ line, message, suggestions }) => new vscode.Diagnostic(new vscode.Range(Math.max(line - 1, 0), 0, Math.max(line - 1, 0), 1000), [message, ...(suggestions.length ? ["Did you mean:", ...suggestions] : [])].join("\n"))));
            }
        }
        catch (e) {
            vscode.window.setStatusBarMessage(`D365: ${e.message.split("\n")[0]}`, 8000);
        }
    };

    const checkFile = uri => uri.scheme === "file" && !/[\\/]node_modules[\\/]/.test(uri.fsPath) && check(folderOf(uri), uri.fsPath);
    const checkDocument = document => document.languageId === LANGUAGE && !vscode.workspace.getWorkspaceFolder(document.uri) && checkFile(document.uri);
    const watcher = vscode.workspace.createFileSystemWatcher("**/*.d365.md");

    watcher.onDidCreate(checkFile);
    watcher.onDidChange(checkFile);
    watcher.onDidDelete(uri => {
        controller.items.delete(uri.toString());
        diagnostics.delete(uri);
    });

    context.subscriptions.push(
        diagnostics,
        controller,
        watcher,
        // Files outside of the workspace are not watched
        vscode.workspace.onDidOpenTextDocument(checkDocument),
        vscode.workspace.onDidSaveTextDocument(checkDocument),

        vscode.languages.registerCompletionItemProvider(LANGUAGE, {
            provideCompletionItems: async (document, position) => {
                const before = document.lineAt(position).text.slice(0, position.character);
                const folder = folderOf(document.uri);

                // Inside of quotes: names of the form
                if ((before.match(/"/g) ?? []).length % 2) {
                    return (names.get(folder) ?? []).map(({ label, detail }) => Object.assign(new vscode.CompletionItem(label, vscode.CompletionItemKind.Field), { detail }));
                }

                const item = /^(\s*(?:[-*+]|\d+[.)])\s+)/.exec(before);

                if (!item) {
                    return undefined;
                }

                const language = /^\s*(?:language|idioma|sprache|langue)\s*:\s*(\w\w)/im.exec(document.getText().slice(0, 500))?.[1]?.toLowerCase();
                const catalog = await catalogOf(folder);
                const range = new vscode.Range(position.line, item[1].length, position.line, position.character);

                return (language ? [language] : ["en", "es"]).flatMap(l => catalog[l] ?? []).flatMap(step => step.examples.map(example => {
                    let index = 0;

                    // The quoted values of the example are what has to be filled in
                    return Object.assign(new vscode.CompletionItem(example, vscode.CompletionItemKind.Function), {
                        detail: step.id,
                        documentation: step.description,
                        range,
                        insertText: new vscode.SnippetString(example.replace(/[\\$}]/g, "\\$&").replace(/"([^"]*)"/g, (_, value) => `"\${${++index}:${value}}"`))
                    });
                }));
            }
        }, "\"", " "),

        vscode.commands.registerCommand("d365.loadForm", async () => {
            const folder = vscode.window.activeTextEditor ? folderOf(vscode.window.activeTextEditor.document.uri) : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
            const table = folder && await vscode.window.showInputBox({ prompt: "Table whose form is read, e.g. account" });

            if (!table) {
                return;
            }

            await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Reading the form of ${table} ...` }, async () => {
                try {
                    const fake = vscode.workspace.getConfiguration("d365").get("arguments").includes("--fake") ? ["--fake"] : [];
                    const { form, buttons } = JSON.parse(await cli(folder, ["describe", table, "--json", ...fake]));
                    const found = new Map([
                        ...form.controls.map(c => [c.label, `${c.type === "subgrid" ? "subgrid" : "field"} ${c.attribute ?? c.name}`]),
                        ...form.attributes.flatMap(a => (a.options ?? []).map(o => [o.text, `option of ${a.name}`])),
                        ...form.tabs.map(t => [t.label, `tab ${t.name}`]),
                        ...buttons.map(b => [b.label, "button"]),
                        ...(names.get(folder) ?? []).map(n => [n.label, n.detail])
                    ].filter(([label]) => label));

                    names.set(folder, [...found].map(([label, detail]) => ({ label, detail })));
                    vscode.window.setStatusBarMessage(`D365: ${found.size} names for completion`, 5000);
                }
                catch (e) {
                    vscode.window.showErrorMessage(`D365: ${e.message}`);
                }
            });
        })
    );

    vscode.workspace.workspaceFolders?.forEach(({ uri }) => check(uri.fsPath, "."));
    vscode.workspace.textDocuments.forEach(checkDocument);

    // For the test of the extension
    return { controller, profile };
};
