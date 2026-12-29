"use strict";

const { app, BrowserWindow, dialog, Menu, shell } = require("electron");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { homedir } = require("node:os");
const path = require("node:path");

// Tests of this app use folders of their own
if (process.env.D365_DESKTOP_DATA) {
    app.setPath("userData", path.resolve(process.env.D365_DESKTOP_DATA));
}

const settingsFile = path.join(app.getPath("userData"), "settings.json");
let ui;
let window;

const readFolder = () => {
    try {
        return JSON.parse(readFileSync(settingsFile, "utf8")).folder;
    }
    catch {
        return undefined;
    }
};

const chooseFolder = async defaultPath => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { defaultPath, properties: ["openDirectory", "createDirectory"] });

    return canceled ? undefined : filePaths[0];
};

/** The .env file of a project is read once, so another project needs a new process */
const changeProject = async wanted => {
    const folder = wanted ?? await chooseFolder(process.cwd());

    if (folder) {
        writeFileSync(settingsFile, JSON.stringify({ folder }));
        app.relaunch();
        app.quit();
    }
};

const openFolder = () => {
    const fallback = path.join(homedir(), "d365-tests");
    const folder = process.env.D365_DESKTOP_PROJECT ?? readFolder() ?? fallback;

    try {
        mkdirSync(folder, { recursive: true });
        process.chdir(folder);
    }
    catch {
        // The folder was on a drive which is not there any more
        mkdirSync(fallback, { recursive: true });
        process.chdir(fallback);
    }
};

const start = async () => {
    openFolder();

    const { startUi } = require(path.join(path.dirname(require.resolve("d365-ui-testkit")), "cli", "ui.js"));

    ui = await startUi({
        // Files of a run are opened by the programs which are installed for them
        open: target => { void shell.openPath(target); },
        pickFolder: chooseFolder,
        changeProject,
        // The commands run in this program too, so nobody has to install Node.js
        env: { ELECTRON_RUN_AS_NODE: "1" }
    });

    window = new BrowserWindow({ width: 1320, height: 900, minWidth: 480, minHeight: 480, title: "D365 UI Testkit", autoHideMenuBar: true });

    const { origin } = new URL(ui.url);

    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event, url) => {
        if (new URL(url).origin !== origin) {
            event.preventDefault();
        }
    });
    // The page asks to stay while there are changes which are not saved
    window.webContents.on("will-prevent-unload", event => {
        const isSpanish = app.getLocale().startsWith("es");
        const answer = dialog.showMessageBoxSync(window, {
            type: "question",
            message: isSpanish ? "Hay cambios sin guardar. ¿Cerrar sin guardarlos?" : "There are changes which are not saved. Close without saving them?",
            buttons: isSpanish ? ["Cerrar sin guardar", "Seguir editando"] : ["Close without saving", "Keep editing"],
            defaultId: 1,
            cancelId: 1
        });

        if (answer === 0) {
            event.preventDefault();
        }
    });
    await window.loadURL(ui.url);
};

if (app.requestSingleInstanceLock()) {
    app.on("second-instance", () => {
        window?.restore();
        window?.focus();
    });
    app.on("window-all-closed", () => app.quit());
    // A run deletes the records it created before the program ends
    app.on("will-quit", event => {
        if (ui) {
            const closing = ui;

            ui = undefined;
            event.preventDefault();
            // A second quit never came to an end, and the program stayed without a window
            closing.close().catch(() => undefined).finally(() => app.exit());
        }
    });
    app.whenReady().then(() => {
        // Copying and zooming with the keyboard needs the menu, even if it is hidden
        Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "editMenu" }, { role: "viewMenu" }]));

        return start();
    }).catch(e => {
        dialog.showErrorBox("D365 UI Testkit", e.message);
        app.exit(1);
    });
}
else {
    app.quit();
}
