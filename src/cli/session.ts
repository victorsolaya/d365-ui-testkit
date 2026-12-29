import { existsSync } from "node:fs";
import { FakeUci, startFakeUci } from "../testing/FakeUci";
import { XrmUiTest } from "../xrm/XrmUITest";
import { isGuid, normalizeGuid } from "../utils/Text";
import type { PortalOptions } from "../natural/types";
import { createUserSwitch, portalOptions, ResolvedConfig } from "./config";

/** Goes to the error output, as the standard output can be data */
export const sayApproval = (number: string) => console.error(`Approve the sign in on your phone with the number ${number}.`);

export interface CliSession {
    xrm: XrmUiTest;
    /** Set if the session runs against the simulated environment */
    fake?: FakeUci;
    url: string;
    /** Continues as another test user, for the option switchUser of the NaturalRunner */
    switchUser: (user?: string) => Promise<void>;
    /** The Power Pages site, for the option portal of the NaturalRunner */
    portal: PortalOptions;
    close: () => Promise<void>;
}

export interface SessionOptions {
    /** Run against the simulated environment which ships with this package, instead of a real one */
    fake?: boolean;
    /** Do not look up the app from the config by its name, as the caller opens it */
    skipApp?: boolean;
    /** Session of a browser which is signed in already, for not signing in again */
    signedIn?: Awaited<ReturnType<XrmUiTest["context"]["storageState"]>>;
}

/** Dates are calculated here and shown by the browser, both have to use the time zone of the D365 user */
const applyTimezone = (timezone: string): void => {
    try {
        new Intl.DateTimeFormat("en", { timeZone: timezone });
    }
    catch (e) {
        throw new Error(`The time zone "${timezone}" is not known. Set "timezone" in d365-test.config.json to an IANA name such as "America/Lima" or "Europe/Madrid".`, { cause: e });
    }

    process.env.TZ = timezone;
};

/**
 * Starts a browser and opens the environment as configured
 */
export const openSession = async (config: ResolvedConfig, options: SessionOptions = {}): Promise<CliSession> => {
    if (config.timezone) {
        applyTimezone(config.timezone);
    }

    const fake = options.fake ? await startFakeUci({ language: config.language === "es" ? "es" : "en" }) : undefined;
    const url = fake?.url ?? config.url;

    if (!url) {
        throw new Error("No environment configured. Set \"url\" in d365-test.config.json or the environment variable D365_UI_TEST_URL, or pass --url https://yourorg.crm4.dynamics.com. Use --fake for trying things out without an environment.");
    }

    const xrm = new XrmUiTest({ timeout: config.timeout, closeHints: config.closeHints, settleTime: fake ? Math.min(config.settleTime, 300) : config.settleTime });
    const app = fake ? undefined : config.app;
    // With its id, the app is opened right away. A name can only be looked up once we are signed in.
    const appId = app && isGuid(app) ? normalizeGuid(app) : undefined;
    const useSession = !fake && !!config.session && existsSync(config.session);

    try {
        await xrm.launch(config.browser, {
            headless: config.headless,
            ...(config.channel ? { channel: config.channel } : {}),
            ...(config.slowMo ? { slowMo: config.slowMo } : {})
        }, {
            viewport: config.viewport,
            ...(config.timezone ? { timezoneId: config.timezone } : {}),
            ...(options.signedIn ? { storageState: options.signedIn } : useSession ? { storageState: config.session } : {})
        });

        try {
            await xrm.open(url, fake ? {} : { appId, userName: config.userName, password: config.password, mfaSecret: config.mfaSecret, trustedLoginHosts: config.trustedLoginHosts, onApproval: sayApproval });
        }
        catch (e) {
            if (!fake && !config.userName) {
                throw new Error(`${(e as Error).message}\n\nNo user is configured. Either run "npx d365-test login" once for signing in by hand (the session is saved and reused), or set D365_UI_TEST_USERNAME and D365_UI_TEST_PASSWORD.`, { cause: e });
            }

            throw e;
        }

        if (app && !appId && !options.skipApp) {
            await xrm.Navigation.openAppByName(app);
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
        // The simulated environment has one user who may do everything. It is loaded again, as it would be for another user.
        switchUser: fake ? () => xrm.open(url) : createUserSwitch(xrm, config),
        portal: fake ? { url: fake.portalUrl, credentials: () => fake.credentials } : portalOptions(config.portalUrl),
        close: async () => {
            // Chrome can take a long time to end. The results are complete, so nobody should wait for it. It is ended together with this process.
            await Promise.race([xrm.close().catch(() => undefined), new Promise(resolve => { setTimeout(resolve, 3000).unref(); })]);
            await fake?.close();
        }
    };
};
