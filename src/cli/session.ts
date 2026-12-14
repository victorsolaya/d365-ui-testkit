import { existsSync } from "node:fs";
import { FakeUci, startFakeUci } from "../testing/FakeUci";
import { XrmUiTest } from "../xrm/XrmUITest";
import type { ResolvedConfig } from "./config";

export interface CliSession {
    xrm: XrmUiTest;
    /** Set if the session runs against the simulated environment */
    fake?: FakeUci;
    url: string;
    close: () => Promise<void>;
}

export interface SessionOptions {
    /** Run against the simulated environment which ships with this package, instead of a real one */
    fake?: boolean;
    /** Do not open the app from the config, as the caller does it */
    skipApp?: boolean;
}

/**
 * Starts a browser and opens the environment as configured
 */
export const openSession = async (config: ResolvedConfig, options: SessionOptions = {}): Promise<CliSession> => {
    const fake = options.fake ? await startFakeUci({ language: config.language }) : undefined;
    const url = fake?.url ?? config.url;

    if (!url) {
        throw new Error("No environment configured. Set \"url\" in d365-test.config.json or the environment variable D365_UI_TEST_URL, or pass --url https://yourorg.crm4.dynamics.com. Use --fake for trying things out without an environment.");
    }

    const xrm = new XrmUiTest({ timeout: config.timeout, settleTime: fake ? Math.min(config.settleTime, 300) : config.settleTime });
    const useSession = !fake && !!config.session && existsSync(config.session);

    try {
        await xrm.launch(config.browser, {
            headless: config.headless,
            ...(config.channel ? { channel: config.channel } : {}),
            ...(config.slowMo ? { slowMo: config.slowMo } : {})
        }, {
            viewport: config.viewport,
            ...(useSession ? { storageState: config.session } : {})
        });

        try {
            await xrm.open(url, fake ? {} : { userName: config.userName, password: config.password, mfaSecret: config.mfaSecret });
        }
        catch (e) {
            if (!fake && !config.userName) {
                throw new Error(`${(e as Error).message}\n\nNo user is configured. Either run "npx d365-test login" once for signing in by hand (the session is saved and reused), or set D365_UI_TEST_USERNAME and D365_UI_TEST_PASSWORD.`, { cause: e });
            }

            throw e;
        }

        if (config.app && !options.skipApp && !fake) {
            await xrm.Navigation.openAppByName(config.app);
        }
    }
    catch (e) {
        await xrm.close().catch(() => undefined);
        await fake?.close();
        throw e;
    }

    return {
        xrm,
        fake,
        url,
        close: async () => {
            await xrm.close().catch(() => undefined);
            await fake?.close();
        }
    };
};
