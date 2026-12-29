# AI agents

AI helps with **writing** tests. It never takes part in **running** them.

A scenario file is run by a deterministic engine: every sentence is matched against a fixed catalog, and the same file does the same thing every time. No model is called, no API key is needed, and nothing is sent anywhere when `npx d365-test run` or `npx playwright test` runs your scenarios. Two things use AI, and both only produce a file you can read and edit:

| Way | For |
| --- | --- |
| The MCP server | A coding agent (Claude Code, VS Code, Cursor, ...) which works in your project, tries steps in a browser and saves scenario files. |
| `d365-test generate` | One command which turns a description into a scenario file, with the Claude API. |

## The MCP server

[MCP](https://modelcontextprotocol.io) is the protocol which lets an AI agent use tools. `d365-test mcp` starts a server on standard input and output. It has no dependencies of its own.

### Registering it

The easiest way: `npx d365-test init` creates a `.mcp.json` file in your project. Agents which read it (Claude Code does) pick the server up when you open the project.

```json
{
    "mcpServers": {
        "d365": {
            "command": "npx",
            "args": ["-y", "-p", "d365-ui-testkit", "d365-test", "mcp"]
        }
    }
}
```

With Claude Code you can also register it from the command line:

```bash
claude mcp add d365 -- npx d365-test mcp
```

Other agents need the same two things: the command `npx` and the arguments `d365-test mcp`. Start the agent in the folder of your project: that folder is where the server reads and writes scenario files. It can not touch files outside of it.

### The nine tools

| Tool | What it does | Arguments |
| --- | --- | --- |
| `d365_list_steps` | Lists the sentences which can be used as steps, with examples. | `language` (`en`, `es`), `search` |
| `d365_open` | Starts a browser, signs in and opens the environment. | `fake`, `app`, `language`, `headed` |
| `d365_describe_form` | Lists fields (label, logical name, type, state, options), tabs, sections, subgrids and buttons of a form. | `table`, `record` |
| `d365_run_steps` | Runs steps in the open browser, one per line, and stops at the first failure. Variables stay alive between calls. | `steps` |
| `d365_check_scenario` | Checks that every sentence is understood. Needs no browser. | `markdown` or `file` |
| `d365_run_scenario` | Runs all scenarios of a file from the start, with background and cleanup. | `markdown` or `file`, `name`, `tags` |
| `d365_save_scenario` | Checks and writes a scenario file. Existing files are only replaced with `overwrite`. | `file`, `markdown`, `overwrite` |
| `d365_screenshot` | Returns a picture of what the browser shows. | `fullPage` |
| `d365_close` | Closes the browser and forgets all variables. | none |

### The way an agent should work

1. `d365_list_steps`: learn which sentences exist. Anything else will not work.
2. `d365_open`: start a browser. With `fake: true` the simulated environment is used, which needs no credentials and has the tables account, contact and opportunity.
3. `d365_describe_form` with `table`: read the real labels, instead of guessing them.
4. `d365_run_steps`: try the steps one after the other. A failure names the closest field, option or sentence. `d365_screenshot` shows the page.
5. `d365_save_scenario`, then `d365_run_scenario` to run the saved file from the start.
6. `d365_close` at the end.

You do not have to tell an agent this. The skill in the next section does. You say what you want to test:

> Test that an account on credit hold can't get a credit limit, and that preferred customers need one.

### Why there are no credentials in the tools

`d365_open` takes no URL, no user and no password, and no tool returns them. The environment URL and the credentials come from `d365-test.config.json`, the `.env` file and the environment variables of your machine (`D365_UI_TEST_URL`, `D365_UI_TEST_USERNAME`, `D365_UI_TEST_PASSWORD`, `D365_UI_TEST_MFA_SECRET`), or from the saved session of `npx d365-test login`.

This is on purpose. Everything which is passed through a tool is part of the conversation with a model. A password has no place there, and an agent which can not see one can not leak one. If signing in fails, the agent should tell you to run `npx d365-test login`.

## The skill

`npx d365-test init` copies a skill to `.claude/skills/d365-test-writer/SKILL.md`. Claude Code can load it when you ask for a Dynamics 365 test. Its content is instructions for any agent, so you can point other agents at the file as well.

It teaches:

- Steps are matched against a fixed catalog, so never invent a sentence. List them first.
- Never guess labels. Describe the form and use its names.
- Try steps one at a time, then save and run the whole file.
- A good scenario checks one behaviour, creates its own data, deletes it in `### Cleanup` and uses `{{random}}` in names.
- Never ask for a password and never write one into a file, a command or a tool call.
- If the catalog is not enough, say so instead of inventing a sentence. The options are a custom step with `defineStep`, or a Playwright test.

Edit the file to add the rules of your project, e.g. the names of your apps or how you tag scenarios. The version which ships with the package is in `node_modules/d365-ui-testkit/skills/d365-test-writer/SKILL.md`.

## Generating a scenario

```bash
npm install --save-dev @anthropic-ai/sdk
npx d365-test generate "An account on credit hold can't get a credit limit" --table account --out scenarios/credit.d365.md
```

`generate` asks Claude to write a scenario file for the description. If the Claude SDK (an optional package) is not installed, or has no credentials, the installed [Claude Code](https://claude.com/claude-code) answers with the account which is signed in there. It gets no tools and none of your settings, it only writes the text.

| Part | How |
| --- | --- |
| Credentials | Sign in once with `ant auth login`, or set the environment variable `ANTHROPIC_API_KEY`. Without either, Claude Code is used if it is installed. |
| Model | `claude-opus-5-5` unless you pass `--model <name>`. |
| Language | `--lang es` writes the scenario in Spanish. |
| The form | With `--table account` the create form is opened first and described, so that the real labels are used. This needs your environment (or `--fake`). With `--with-form` instead, Claude finds out the table from the description. Without either, standard labels are used. |
| Output | `--out <file>` writes the file, otherwise it is printed. |

The result is checked against the step catalog. If a sentence is not understood, Claude gets the list of problems and corrects the file. This happens once. If problems remain, the file is still written, the problems are printed, and the command ends with exit code 1. Review the file in any case: it is a draft which you check with `npx d365-test check` and run with `npx d365-test run`.

### Use cases from Excel

```bash
npx d365-test import use-cases.xlsx --list          # only show what was found
npx d365-test import use-cases.xlsx                 # write a scenario for each
npx d365-test import use-cases.xlsx --only TC-1,TC-2
```

The file (`.xlsx` or `.csv`) needs no special layout: one row per use case, one row per step, titles above the table, several sheets. Claude tells which rows belong to which use case, their text is taken over as it is. Hidden sheets are left out. The form of each table is opened once, for its real labels.

Each use case becomes a file of its own with its id as a tag, so `npx d365-test run --tags @TC-1` runs it. If the file has no ids, they are called `CASE-1`, `CASE-2` and so on. Existing files are never overwritten. Nothing is run: read the scenarios first, they create and change records.

The text of the visible sheets and the names on the forms are sent to Claude. Check that you may do that with the data of your customer.

What is sent to the Claude API: your description, the list of sentences, and with `--table` the description of the form (what `npx d365-test describe` prints). Your credentials for Dynamics 365 are not part of it.

### From code

```ts
import { writeFile } from "node:fs/promises";
import { generateScenario } from "d365-ui-testkit/ai";

const { markdown, problems, attempts, model } = await generateScenario({
    description: "An account on credit hold can't get a credit limit",
    language: "en"
});

if (problems.length) {
    console.warn(`${problems.length} sentence(s) are still not understood`);
}

await writeFile("scenarios/credit.d365.md", markdown);
console.log(`${attempts} request(s) to ${model}`);
```

| Option | Meaning | Default |
| --- | --- | --- |
| `description` | What to test, in plain words | required |
| `language` | `en` or `es` | `en` |
| `formDescription` | What `d365-test describe` prints for the form | |
| `model` | The Claude model | `claude-opus-5-5` |
| `effort` | `low`, `medium`, `high`, `xhigh` or `max` | `medium` |
| `maxRepairs` | How often Claude may correct a scenario which did not pass the check | `1` |
| `registry` | The steps to write for, if you added your own sentences | the built in steps |
| `knownVariables` | Names of variables which are defined outside the file | |
| `client` | An `Anthropic` client of your own | one which reads its credentials from the environment |

The result has `markdown` (the file), `problems` (what is still wrong, empty if every sentence is understood), `attempts`, `model` and `usage`.

## Next

- The sentences an agent can use: [16_StepCatalog.md](./16_StepCatalog.md)
- The commands: [17_CommandLine.md](./17_CommandLine.md)
- The format of the files: [15_NaturalLanguage.md](./15_NaturalLanguage.md)
