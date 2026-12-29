"use strict";

// Uses the packaged app like somebody without Node.js would, against the simulated Dynamics 365. Run "npm run dir" first.
const assert = require("node:assert/strict");
const { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } = require("node:fs");
const { rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { _electron } = require("playwright");

/** Closes the window as somebody would. The debugger of Playwright can keep the process afterwards, so it is ended then. */
const close = async ({ app }) => {
    const program = app.process();
    const ended = new Promise(resolve => program.once("exit", resolve));

    await app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows()[0]?.close(), 0); }).catch(() => undefined);
    await Promise.race([ended, new Promise(resolve => setTimeout(resolve, 15000))]);

    if (program.exitCode === null) {
        program.kill();
        await ended;
    }
};

const main = async () => {
    // Outside of the repository, so that nothing is found there by chance
    const folder = mkdtempSync(path.join(tmpdir(), "d365 desktop "));
    const program = path.join(folder, "app");
    const project = path.join(folder, "project");
    const videos = path.join(folder, "my videos");
    const { SystemRoot, TEMP, TMP, APPDATA, LOCALAPPDATA, USERPROFILE, ProgramFiles } = process.env;
    const env = { SystemRoot, TEMP, TMP, APPDATA, LOCALAPPDATA, USERPROFILE, ProgramFiles, "ProgramFiles(x86)": process.env["ProgramFiles(x86)"], PATH: `${SystemRoot}\\System32;${SystemRoot}`, D365_DESKTOP_DATA: path.join(folder, "data"), D365_DESKTOP_PROJECT: project };
    const open = async () => {
        const app = await _electron.launch({ executablePath: path.join(program, "D365 UI Testkit.exe"), env, locale: "en-US", timeout: 60000 });
        const page = await app.firstWindow();

        page.setDefaultTimeout(60000);
        // What the system would show is only noted
        await app.evaluate(({ dialog, shell }, chosen) => {
            globalThis.opened = [];
            shell.openPath = async target => { globalThis.opened.push(target); return ""; };
            dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
        }, videos);
        return { app, page };
    };
    let running;

    cpSync(path.join(__dirname, "dist", "win-unpacked"), program, { recursive: true });

    try {
        running = await open();

        let { app, page } = running;
        const button = name => page.getByRole("button", { name, exact: true });

        await page.locator("#language").selectOption("en");
        await button("Start").last().click();
        await button("Run: Create an account").waitFor();

        await button("Settings").click();
        await button("Choose…").click();
        await page.waitForFunction(() => document.getElementById("artifactsDir").value.endsWith("my videos"), undefined, { polling: 200 });
        await page.locator("#options").getByRole("button", { name: "Save", exact: true }).click();
        await page.getByText("Saved.", { exact: true }).waitFor();
        console.log("ok   chose a folder");

        await button("Tests").click();
        await page.getByLabel("Show the browser").uncheck();
        await page.getByLabel("Record a video").check();
        await button("Run: Create an account").click();
        await page.locator("#frame").waitFor();
        await page.getByText("All passed: 1").waitFor();
        await page.waitForFunction(() => document.querySelector("video")?.readyState > 0, undefined, { polling: 200 });

        const [run] = readdirSync(videos);

        assert.ok(readdirSync(path.join(videos, run), { recursive: true }).some(f => String(f).endsWith(".webm")));
        await button("Open report").click();
        assert.deepEqual(await app.evaluate(() => globalThis.opened), [path.join(videos, run, "report.html")]);
        console.log("ok   ran a test with live picture, video and report");

        await button("Create tests").click();
        await page.getByLabel("Name of the test").fill("Approval");
        await button("Create").click();
        await button("Text").click();
        await page.locator("#content").fill("# Approval\n\n## Approval\n- Create a new account\n- Set Account Name to \"Contoso\"\n- Save\n- Click the button \"Request Approval\"\n- In the dialog, set \"Reason\" to \"Discount\"\n- In the dialog, click \"Send\"\n- Account Name is \"Fabrikam\"\n");
        await button("Save and run").click();
        await page.getByText("1 of 1 failed").waitFor();
        await page.locator("#result .error").first().waitFor();
        await page.waitForFunction(() => document.querySelector(".evidence img")?.naturalWidth > 0, undefined, { polling: 200 });
        assert.equal(await page.locator("#result summary, #result .plain").filter({ hasText: "In the dialog, click" }).filter({ hasText: "✓" }).count(), 1);
        console.log("ok   used a dialog, and showed the error with a picture");

        await button("Tests").click();
        await page.locator("#speed").selectOption("1000");
        await button("Run: Create an account").click();
        await page.locator("#frame").waitFor();
        await button("Stop").click();
        await page.getByText("Stopped: 0 finished").waitFor();
        console.log("ok   stopped a run");

        await close(running);
        running = await open();
        ({ app, page } = running);
        await page.getByRole("button", { name: "Results", exact: true }).click();
        assert.equal(await page.locator("#runs li").count(), 3);
        assert.equal(JSON.parse(readFileSync(path.join(project, "d365-test.config.json"), "utf8")).artifactsDir, videos);
        assert.ok(existsSync(path.join(project, "scenarios", "approval.d365.md")));
        console.log("ok   opened again with everything kept");

        // The program ends for another project. The new one would stay open here, so it is not started.
        const program = running.app.process();
        const ended = new Promise((resolve, reject) => {
            program.once("exit", resolve);
            setTimeout(() => reject(new Error("The program did not end for another project")), 15000).unref();
        });

        await running.app.evaluate(({ app }) => { app.relaunch = () => undefined; });
        await running.page.locator("nav button").last().click();
        await running.page.locator("#changeProject").click().catch(() => undefined);
        await ended;
        running = undefined;
        console.log("ok   ended for another project");
    }
    catch (e) {
        console.error(e);
        await running?.page.screenshot({ path: path.join(__dirname, "dist", "failed.png") }).catch(() => undefined);
        process.exitCode = 1;
    }
    finally {
        if (running) {
            await close(running);
        }

        // Windows releases the files a moment after the program ended, and rmSync does not try again then
        await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    }
};

main().catch(e => {
    console.error(e);
    process.exitCode = 1;
});
