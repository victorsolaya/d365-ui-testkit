// Everything the extension knows comes from the command line of the testkit in the project, so that both always speak the same language
const { execFile } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

const LANGUAGE = "d365-scenario";

/** Runs d365-test of the project and returns what it writes, whatever its exit code is */
const cli = (folder, args) => new Promise((resolve, reject) => {
    const script = path.join(folder, "node_modules", "d365-ui-testkit", "dist", "cli", "index.js");

    if (!existsSync(script)) {
        reject(new Error("d365-ui-testkit is not installed in this folder. Run: npm install --save-dev d365-ui-testkit"));
        return;
    }

    execFile(process.execPath, [script, ...args], { cwd: folder, maxBuffer: 1 << 25, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }, (error, stdout, stderr) => stdout ? resolve(stdout) : reject(new Error(stderr || error?.message || "No answer")));
});

const folderOf = document => vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath ?? path.dirname(document.uri.fsPath);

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

    const check = async document => {
        if (document.languageId !== LANGUAGE || document.uri.scheme !== "file") {
            return;
        }

        try {
            const problems = JSON.parse(await cli(folderOf(document), ["check", document.uri.fsPath, "--json"]));

            diagnostics.set(document.uri, problems.map(({ line, message, suggestions }) => {
                const text = document.lineAt(Math.min(Math.max(line - 1, 0), document.lineCount - 1));

                return new vscode.Diagnostic(new vscode.Range(text.lineNumber, text.firstNonWhitespaceCharacterIndex, text.lineNumber, text.text.length), [message, ...(suggestions.length ? ["Did you mean:", ...suggestions] : [])].join("\n"));
            }));
        }
        catch (e) {
            vscode.window.setStatusBarMessage(`D365: ${e.message.split("\n")[0]}`, 8000);
        }
    };

    context.subscriptions.push(
        diagnostics,
        vscode.workspace.onDidOpenTextDocument(check),
        vscode.workspace.onDidSaveTextDocument(check),
        vscode.workspace.onDidCloseTextDocument(document => diagnostics.delete(document.uri)),

        vscode.languages.registerCompletionItemProvider(LANGUAGE, {
            provideCompletionItems: async (document, position) => {
                const before = document.lineAt(position).text.slice(0, position.character);
                const folder = folderOf(document);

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

        vscode.languages.registerCodeLensProvider(LANGUAGE, {
            provideCodeLenses: document => Array.from({ length: document.lineCount }, (_, i) => document.lineAt(i)).flatMap(line => {
                const heading = /^(#{1,2})\s+(.+?)\s*$/.exec(line.text);

                if (!heading) {
                    return [];
                }

                const name = heading[1].length === 2 ? heading[2].replace(/(^|\s)@[\w-]+/g, "").replace(/^[^:]*(?:scenario|escenario|szenario|scénario|cenário)[^:]*:\s*/i, "").trim() : undefined;

                return [new vscode.CodeLens(line.range, { command: "d365.runScenario", title: name ? "▶ Run scenario" : "▶ Run all scenarios", arguments: [document.uri, name] })];
            })
        }),

        vscode.commands.registerCommand("d365.runScenario", async (uri, name) => {
            const document = await vscode.workspace.openTextDocument(uri);
            const folder = folderOf(document);

            await document.save();

            // As a process instead of a shell command, so that names of scenarios are never read as commands
            const args = ["d365-test", "run", path.relative(folder, uri.fsPath), ...(name ? ["--name", name.split("<")[0].trim()] : []), ...vscode.workspace.getConfiguration("d365").get("arguments").split(/\s+/).filter(Boolean)];
            const script = path.join(folder, "node_modules", "d365-ui-testkit", "dist", "cli", "index.js");
            const task = new vscode.Task({ type: "d365", name: name ?? "all" }, vscode.workspace.getWorkspaceFolder(uri) ?? vscode.TaskScope.Workspace, name ?? path.basename(uri.fsPath), "d365", new vscode.ProcessExecution("node", [script, ...args.slice(1)], { cwd: folder }));

            await vscode.tasks.executeTask(task);
        }),

        vscode.commands.registerCommand("d365.loadForm", async () => {
            const folder = vscode.window.activeTextEditor ? folderOf(vscode.window.activeTextEditor.document) : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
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

    vscode.workspace.textDocuments.forEach(check);
};
