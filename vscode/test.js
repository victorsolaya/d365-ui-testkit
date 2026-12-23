// Runs inside of VS Code: node vscode/test.js opens a window with its own settings and a temporary project, and closes it again
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const until = async (check, what) => {
    for (let i = 0; i < 300; i++) {
        const value = check();

        if (value) {
            return value;
        }

        await new Promise(resolve => setTimeout(resolve, 200));
    }

    throw new Error(`Timed out: ${what}`);
};

const test = async () => {
    const vscode = require("vscode");
    const { controller, profile } = await vscode.extensions.getExtension("victorsolaya.d365-ui-testkit-vscode").activate();
    const [, file] = await until(() => [...controller.items][0], "the file is found");
    const scenarios = [...file.children].map(([, item]) => item);

    assert.deepStrictEqual(scenarios.map(s => [s.label, s.range.start.line]), [["Works", 2], ["Fails", 5]]);

    const results = [];
    const create = controller.createTestRun.bind(controller);
    const output = [];
    let ended = false;

    // The results are only visible in the user interface, so look at what is reported
    controller.createTestRun = request => {
        const run = create(request);

        return {
            enqueued: () => undefined, started: () => undefined, skipped: () => undefined, appendOutput: text => output.push(text),
            passed: item => results.push([item.label, "passed"]),
            failed: (item, [message]) => results.push([item.label, "failed", message.location.range.start.line]),
            errored: (item, message) => results.push([item.label, "errored", message.message]),
            end: () => { run.end(); ended = true; }
        };
    };
    await profile.runHandler(new vscode.TestRunRequest(), new vscode.CancellationTokenSource().token);
    assert.ok(ended);
    assert.deepStrictEqual(results, [["Works", "passed"], ["Fails", "failed", 7]]);
    assert.match(output.join(""), /Works\r\n {2}✓ Open the list of accounts\r\n[^]*✗ The list has 99 records/);

    // Lines moved in the editor, and the file is not even saved: the scenario which was clicked has to run
    const edit = new vscode.WorkspaceEdit();

    results.length = 0;
    edit.insert(file.uri, new vscode.Position(2, 0), "## New\n- Open the list of accounts\n\n");
    await vscode.workspace.applyEdit(edit);
    await profile.runHandler(new vscode.TestRunRequest([scenarios[1]]), new vscode.CancellationTokenSource().token);
    assert.deepStrictEqual(results, [["Fails", "failed", 10]]);

    results.length = 0;
    await profile.runHandler(new vscode.TestRunRequest(undefined, [scenarios[1]]), new vscode.CancellationTokenSource().token);
    assert.deepStrictEqual(results, [["New", "passed"], ["Works", "passed"]]);

    fs.appendFileSync(file.uri.fsPath, "\n## Wrong\n- Frobnicate it\n");
    await until(() => vscode.languages.getDiagnostics(file.uri).length === 1 && file.children.size === 4, "the changed file is checked");
};

// "code" ends with 0 whatever happens in the window, so the result is written to a file
exports.run = () => test().then(() => "passed", e => e.stack).then(result => fs.writeFileSync(process.env.D365_VSCODE_RESULT, result));

if (require.main === module) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "d365-vscode-"));
    const project = path.join(folder, "project");

    fs.mkdirSync(path.join(project, "node_modules"), { recursive: true });
    fs.mkdirSync(path.join(project, ".vscode"));
    fs.symlinkSync(path.resolve(__dirname, ".."), path.join(project, "node_modules", "d365-ui-testkit"), "junction");
    fs.writeFileSync(path.join(project, ".vscode", "settings.json"), "{ \"d365.arguments\": \"--fake --no-junit --assert-timeout 300\" }");
    fs.writeFileSync(path.join(project, "a.d365.md"), "# A\n\n## Works @smoke\n- Open the list of accounts\n\n## Fails\n- Open the list of contacts\n- The list has 99 records\n");

    const result = path.join(folder, "result.txt");

    spawnSync("code", ["--wait", "--disable-workspace-trust", "--skip-welcome", `--user-data-dir=${path.join(folder, "user")}`, `--extensions-dir=${path.join(folder, "extensions")}`, `--extensionDevelopmentPath=${__dirname}`, `--extensionTestsPath=${__filename}`, project].map(a => `"${a}"`), { shell: true, timeout: 100_000, env: { ...process.env, D365_VSCODE_RESULT: result } });

    const text = fs.existsSync(result) ? fs.readFileSync(result, "utf8") : "The test did not run";

    console.log(text);
    // The link has to go first, so that the testkit itself is never deleted
    fs.unlinkSync(path.join(project, "node_modules", "d365-ui-testkit"));
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    process.exitCode = text === "passed" ? 0 : 1;
}
