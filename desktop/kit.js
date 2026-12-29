"use strict";

// Installs the testkit of this repository into the app, as npm would install the published one.
// A link would not do, as the installer has to contain the files.
const { execSync } = require("node:child_process");
const { renameSync, rmSync } = require("node:fs");
const path = require("node:path");

const run = (command, cwd) => execSync(command, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
const [{ filename }] = JSON.parse(run(`npm pack --ignore-scripts --json --pack-destination "${__dirname}"`, path.join(__dirname, "..")));

renameSync(path.join(__dirname, filename), path.join(__dirname, "kit.tgz"));
rmSync(path.join(__dirname, "node_modules", "d365-ui-testkit"), { recursive: true, force: true });
run("npm install --no-package-lock --no-audit --no-fund", __dirname);
