# D365 UI Testkit for Visual Studio Code

Highlighting, completion of sentences and names, checks on save and running from the editor for `*.d365.md` files. It uses the `d365-ui-testkit` which is installed in the project.

- Type `- ` and press Ctrl+Space for all sentences. In quotes, the names of the form are offered after running the command **D365: Load the field names of a table for completion**.
- Scenarios are in the test view, and next to their headings is a button to run them. Errors are shown at the step which failed, all steps in the test output. Stopping a run ends it at once, without its cleanup, so records it created stay behind.
- The setting `d365.arguments` is passed on when a scenario runs, e.g. `--headed` or `--fake`.

Try it from this folder: `code --extensionDevelopmentPath=<path of this folder>`. Build a package with `npx @vscode/vsce package`.
