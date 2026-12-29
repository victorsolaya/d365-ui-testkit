# Guide for AI agents

This file is for coding agents (Claude Code, Copilot, Cursor, ...) working in this repository.

## What this is

`d365-ui-testkit` is a TypeScript library, CLI and MCP server for end-to-end testing of Dynamics 365 / Power Apps model-driven apps with Playwright. Tests can be written in plain language (English, Spanish, German, French, Portuguese) as Markdown scenario files (`*.d365.md`).

## Layout

| Path | Content |
| --- | --- |
| `src/xrm` | The core API (`XrmUiTest`, `Navigation`, `Attribute`, `Control`, `Form`, `Grid`, `SubGrid`, `Button`, `Dialog`, `WebApi`, `Metadata`, `Login`) |
| `src/natural` | Natural language engine: sentence patterns (`sentence.ts`), built in steps (`steps.ts`), scenario files (`scenario.ts`), runner, reporters, `languages` (German, French, Portuguese), `recorder.ts`, `repair.ts` |
| `src/cli` | The `d365-test` command line |
| `src/cli/ui.ts`, `ui` | The window of `d365-test ui`: a local server which runs the command line, and its page (`app.js`, `texts.js` with all texts in English and Spanish, icons from Heroicons in `index.html`). `control.ts` pauses and stops runs, `results.ts` keeps their results |
| `src/cli/signIn.ts`, `credentials.ts` | Waiting for somebody to sign in, and the credentials which the window keeps encrypted |
| `desktop` | The same window as a program for Windows (Electron). `npm run dir` packs it, `npm test` uses the packed program, `npm run dist` builds the installer |
| `src/mcp` | MCP server (`d365-test mcp`), no dependencies |
| `src/ai` | `generateScenario`, which calls the Claude API. The only code needing `@anthropic-ai/sdk`. `claudeCode.ts` uses the installed Claude Code instead, `cases.ts` finds the use cases of a spreadsheet |
| `src/playwright` | Fixtures for Playwright Test and `defineScenarios` |
| `src/testing`, `fake-uci` | A simulated Dynamics 365 (UCI) which the tests, `d365-test demo` and `--fake` run against |
| `examples` | Scenario files in English and Spanish, and a Playwright Test project |
| `vscode` | The VS Code extension, plain JavaScript which calls the command line. `node vscode/test.js` tests it in a VS Code window of its own (after `npm run build`) |
| `skills` | Agent skill which `d365-test init` copies into projects |
| `tutorials` | Documentation, `16_StepCatalog.md` is generated |

## Commands

```bash
npm run build        # compile to dist, and styles/app.css to ui/app.css with Tailwind. Never edit ui/app.css
npm run typecheck
npm run lint
npm test             # unit and integration tests (Vitest), integration tests start a browser against the simulated UCI
npm run test:e2e     # builds, then runs the Playwright Test example
npm run docs:steps   # regenerate tutorials/16_StepCatalog*.md after changing steps
```

Browsers: `npx playwright install chromium`, or set `D365_UI_TEST_BROWSER_PATH` to an existing Chromium.

## Rules of the code base

- Inside `try`/`catch`, write `return await promise`. A bare `return promise` skips the `catch`. ESLint enforces it.
- Everything which touches `Xrm` runs in the browser through `page.evaluate`. Arguments and results have to be serializable.
- Wrap every promise of `Xrm` in `window.oss_Await(...)`. Xrm rejects with plain objects, and Playwright only passes on "Object" for them.
- New steps go into `src/natural/steps.ts` with patterns and examples for English and Spanish, and into each file of `src/natural/languages`. `test/unit/languages.test.ts` fails if one is missing. Order matters: the first step which matches wins, so specific sentences are registered before generic ones. `test/unit/natural.test.ts` checks that every example is understood by its own step.
- If a step needs something the simulated UCI can't do yet, extend `fake-uci/fake-xrm.js` and cover it in `test/integration`.
- Passwords and MFA secrets are only ever read from environment variables. Never add a command line flag, config key or tool argument for them, and never log them. The only exception is `src/cli/credentials.ts`: what users enter in the window is encrypted for their Windows account and handed to the command line as environment variables.
- Messages are written in English. Their Spanish translation goes into `src/utils/Messages.ts`, as the window shows them in the language of the project. Other code reads the English ones, so only translate where something is shown.
- User facing messages say what went wrong and what to do about it, with "did you mean" suggestions where names are involved.

## Writing scenarios

See `skills/d365-test-writer/SKILL.md`. In short: list the sentences with `npx d365-test steps`, describe the form with `npx d365-test describe <table> --fake`, never invent sentences or labels.
