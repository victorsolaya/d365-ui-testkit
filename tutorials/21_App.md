# The app

Everything of the testkit in a window, for people who don't write code. Technical users find the same files, commands and reports behind it.

## Open it

| How | For whom |
| --- | --- |
| `D365 UI Testkit.exe` | Windows, nothing else has to be installed. Build it in the folder `desktop`: `npm install`, then `npm run dist` for an installer or `npm run dir` for a folder. |
| `npx d365-ui-testkit@beta ui` | Everybody with Node.js 22.12 or newer |

It uses Chrome if it is installed. Otherwise a browser is downloaded once.

## Start

1. Open your app in Dynamics 365, copy the address of the browser and paste it under **Start**. Without an environment, tick "Try without an environment".
2. Sign in. By hand in the window which opens, or let the app do it: enter user and password under **Sign in by itself**. They are encrypted for your Windows account and stay on your computer. If Microsoft asks for an approval on the phone, the password is used where the environment allows it, or else the app shows you the number to enter. With the key of an authenticator app it types the codes by itself.
3. Choose the app which you want to test.

Tests create and change real data. Use an environment which is meant for that.

## Create tests

- **Step by step**: pick sentences from a list and fill in the gaps. "Read a form" offers the names of your real form.
- **AI**: describe what to test, or propose tests for the rules of a form. It needs [Claude Code](https://claude.com/claude-code), signed in, or credentials for the Claude API. Your text and the names on the form are sent to Claude.
- **Excel**: a list of use cases in any layout. You choose which ones become tests.
- **Record**: use Dynamics 365 as always, each thing you do becomes a step, also in dialogs and quick create forms. To check a value, hold Alt and click the name of the field. What happens inside of web resources and custom pages is not recorded, add those steps by hand. Records which you create are deleted at the end of the test.

Under **Steps** you change everything about a test: its sentences, names, tags and the table of examples. "Undo" takes back a change, Ctrl+S saves.

A test which creates something deletes it below "Cleanup", which always runs, also if the test fails or is stopped. If a test has none, the editor tells so and adds it with a click.

## Run them

Choose whether to see the browser, how fast it goes and whether to record a video. The app shows the browser live and the step it is at. You can pause, go on step by step, or stop.

Tests with sentences which are not understood can't run. "Run all" runs the others and shows these as failed.

## Tests in code

Files of [Playwright Test](https://playwright.dev) (`*.spec.ts`, `*.test.ts`) in the folder of the project are listed with the other tests. **Load tests of another folder** adds the ones of another project, also its `*.d365.md` files. Nothing is copied, and "Do not show any more" only takes them off the list.

- **View code** opens the file at that test. It can be changed and saved.
- **Run** starts one test, a file or all. Steps and errors are shown while it runs, and the results keep pictures, videos, a report for everybody and the one of Playwright. With tests of several projects in one run, the one of Playwright is about the last project only.
- The results tell where each test ran, its group and its Playwright project. A test which was chosen and which Playwright did not run counts as failed.
- What a test types is left out of its steps and errors, as it can be a password. It still can be seen if a check like `toHaveValue` fails, in pictures and videos, and in the report and the traces of Playwright itself. Look at them before you hand them over.
- They run with the Playwright and the `playwright.config` of their own project, so also in the environment which is set there. Pictures and videos need `use: { screenshot: "on", video: "on" }` in that file.
- Without a `playwright.config`, the environment, the session and the browser of the app are used, with a picture of each test.
- "Simulated" only hands them the simulated address, never the real one or its session. A `playwright.config` with an address of its own still uses that one.
- The password which the app keeps is never handed to them. They get the session, if their configuration has no `storageState` and they use `d365-ui-testkit/playwright`.
- They can be stopped but not paused. Stopping them ends the browser at once, so what a test would clean up at its end stays.
- The list is read from the text of the files, nothing of them runs before you start it. Titles which are put together by code are shown as they are written.

## Results

Each run is kept with a picture of every step, the reason of each failure and what was on the screen. Save it as PDF, open it in Excel, or open its folder. If a name was not found, you see the correction and apply it with a click. Records which a test left in Dynamics 365 are listed. Under **Settings** you choose the folder for reports, pictures and videos.

## For technical users

- The tests are Markdown files in the folder `scenarios`, see [15_NaturalLanguage.md](./15_NaturalLanguage.md). Put them into git and run them in a pipeline with `d365-test run`, see [10_DevOps.md](./10_DevOps.md).
- Settings are in `d365-test.config.json`, see [17_CommandLine.md](./17_CommandLine.md).
- Steps of your own appear in the list as well.
- `run.json` and `results.xlsx` in the folder of each run are made for other programs.
- The credentials of the app are only used by the app. The command line reads them from environment variables, as before.
