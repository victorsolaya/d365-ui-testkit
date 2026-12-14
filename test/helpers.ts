import { XrmUiTest } from "../src";
import { FakeUci, FakeUciOptions, startFakeUci } from "../src/testing/FakeUci";
import type { TestSettings } from "../src";

export interface TestSession {
    fake: FakeUci;
    xrmTest: XrmUiTest;
    close: () => Promise<void>;
}

/** Settings which keep the tests fast, the fake UCI settles within milliseconds */
export const fastSettings: TestSettings = { settleTime: 250, pollInterval: 50, timeout: 15_000, loginRetries: 0 };

export const headless = process.env.D365_UI_TEST_HEADLESS !== "false";

/**
 * Starts the fake organization plus a browser which has it open
 */
export const startSession = async (options: FakeUciOptions = {}, settings: TestSettings = {}): Promise<TestSession> => {
    const fake = await startFakeUci({ latency: 20, ...options });
    const xrmTest = new XrmUiTest({ ...fastSettings, ...settings });

    await xrmTest.launch("chromium", { headless }, { viewport: { width: 1280, height: 800 } });

    if (!options.requireLogin) {
        await xrmTest.open(fake.url);
    }

    return {
        fake,
        xrmTest,
        close: async () => {
            await xrmTest.close();
            await fake.close();
        }
    };
};
