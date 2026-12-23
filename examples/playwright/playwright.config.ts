import { defineConfig } from "@playwright/test";
import type { D365Options } from "d365-ui-testkit/playwright";

// Without D365_UI_TEST_URL this example runs against the simulated environment which ships with the package.
// Point it to a real environment with: D365_UI_TEST_URL=https://yourorg.crm4.dynamics.com npx playwright test
const realUrl = process.env.D365_UI_TEST_URL;
const fakeUrl = "http://127.0.0.1:4173";

export default defineConfig<{ d365: D365Options }>({
    testDir: "./tests",
    // Loading a real app takes up to a minute, every save some seconds
    timeout: realUrl ? 300_000 : 120_000,
    // Scenarios create their own data, but they share one user and one browser profile
    workers: 1,
    reporter: [["list"], ["html", { open: "never" }], ["junit", { outputFile: "../../reports/junit_e2e.xml" }]],
    use: {
        baseURL: realUrl ?? fakeUrl,
        trace: "retain-on-failure",
        // Session saved once with "npx d365-test login", so that tests do not have to sign in:
        // storageState: ".auth/d365.json",
        launchOptions: {
            ...(process.env.D365_UI_TEST_BROWSER_PATH ? { executablePath: process.env.D365_UI_TEST_BROWSER_PATH } : {})
        },
        d365: {
            // The simulated environment settles within milliseconds, a real one needs the default of two seconds
            settings: realUrl ? {} : { settleTime: 300 }
        }
    },
    webServer: realUrl ? undefined : {
        // In your own project: npx d365-test fake --port 4173
        command: "node ../../dist/cli/index.js fake --port 4173",
        url: fakeUrl,
        reuseExistingServer: !process.env.CI
    }
});
