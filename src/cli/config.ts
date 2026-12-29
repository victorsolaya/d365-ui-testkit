import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import type { PortalOptions, StepLanguage } from "../natural/types";
import { foldText, portalVariable } from "../utils/Text";
import type { BrowserName, XrmUiTest } from "../xrm/XrmUITest";

export const CONFIG_FILE = "d365-test.config.json";

/** The address of the example which `d365-test init` writes */
export const isPlaceholder = (url?: string) => !url || new URL(url).hostname === "yourorg.crm4.dynamics.com";

/**
 * Settings of the d365-test command line. They are read from d365-test.config.json, from environment variables (also from a .env file)
 * and from command line flags, the later ones winning.
 */
export interface D365TestConfig {
    /** URL of the environment, e.g. https://contoso.crm4.dynamics.com. Environment variable: D365_UI_TEST_URL */
    url?: string;
    /** Name, unique name or id of the app to open. Environment variable: D365_UI_TEST_APP */
    app?: string;
    /** User for signing in. Environment variable: D365_UI_TEST_USERNAME */
    userName?: string;
    /** Password. Only read from the environment variable D365_UI_TEST_PASSWORD, never store it in the config file. */
    password?: string;
    /** TOTP secret of the user, if MFA is enforced. Only read from the environment variable D365_UI_TEST_MFA_SECRET. */
    mfaSecret?: string;
    /** Hosts besides the ones of Microsoft which may receive the password, e.g. ["adfs.contoso.com"]. Environment variable (comma separated): D365_UI_TEST_TRUSTED_LOGIN_HOSTS */
    trustedLoginHosts?: Array<string>;
    /** [chromium] chromium, firefox or webkit */
    browser?: BrowserName;
    /** Browser channel, e.g. msedge or chrome, for using the installed browser */
    channel?: string;
    /** [true] Run without showing the browser. Environment variable: D365_UI_TEST_HEADLESS */
    headless?: boolean;
    /** Slows every browser action down by this many milliseconds, for watching what happens */
    slowMo?: number;
    /** [scenarios] Files or folders with scenarios (*.d365.md) */
    scenarios?: Array<string>;
    /** ["."] Folders in which the window looks for tests written in code for Playwright Test (*.spec.ts, *.test.ts) */
    codeTests?: Array<string>;
    /** [reports] Folder for screenshots and reports */
    artifactsDir?: string;
    /** [reports/junit_d365.xml] JUnit report file. Set to false for writing none. */
    junit?: string | false;
    /** [.auth/d365.json] File with the saved sign in session, see "d365-test login" */
    session?: string;
    /**
     * Saved sessions of further test users, for the step "As Salesperson". Only needed if the files are not next to the one of session, named like the user,
     * which is where "d365-test login --as Salesperson" saves them.
     */
    users?: Record<string, string>;
    /** [60000] Timeout for navigation and for D365 becoming idle, in ms */
    timeout?: number;
    /** [2000] Time to wait after navigations for scripts to settle, in ms */
    settleTime?: number;
    /** [5000] How long checks wait for the expected state, in ms */
    assertTimeout?: number;
    /** [en] Language for messages which have a translation, and of the example files */
    language?: StepLanguage;
    /** Project of Azure DevOps, for "generate --work-item" and "run --publish". The token is only read from the environment variable AZURE_DEVOPS_PAT. */
    azureDevOps?: {
        /** For example https://dev.azure.com/contoso/Sales */
        url: string;
        /** Number of the test plan which gets the results of scenarios with a tag like `@TC123` */
        testPlan?: number;
    };
    /** Address of the Power Pages site which belongs to the environment, for steps like "Open the website". User and password are only read from D365_UI_TEST_PORTAL_USERNAME and D365_UI_TEST_PORTAL_PASSWORD. */
    portalUrl?: string;
    /** Time zone of the test user in D365, e.g. "America/Lima", if it differs from the one of the computer. Dates would be off by a day otherwise. */
    timezone?: string;
    /** Size of the browser window */
    viewport?: { width: number; height: number };
    /** Variables which are available in every scenario as {{name}} */
    variables?: Record<string, unknown>;
    /** JavaScript files with sentences of your own. Each one exports a step like those for defineStep, or an array of them. */
    steps?: Array<string>;
    /** Close hints on new features and other messages of Microsoft whenever they show up. Dialogs of your own which only have an icon for closing are closed as well. */
    closeHints?: boolean;
}

type Defaulted = "browser" | "headless" | "scenarios" | "artifactsDir" | "session" | "timeout" | "settleTime" | "assertTimeout" | "language" | "viewport";

export type ResolvedConfig = D365TestConfig & Required<Pick<D365TestConfig, Defaulted>>;

export const DEFAULT_CONFIG: Required<Pick<D365TestConfig, Defaulted>> = {
    browser: "chromium",
    headless: true,
    scenarios: ["scenarios"],
    artifactsDir: "reports",
    session: path.join(".auth", "d365.json"),
    timeout: 60_000,
    settleTime: 2000,
    assertTimeout: 5000,
    language: "en",
    viewport: { width: 1600, height: 900 }
};

/**
 * Gets the file with the saved session of a further test user
 */
export const sessionFileOf = (user: string, { users, session = DEFAULT_CONFIG.session }: Pick<D365TestConfig, "users" | "session"> = {}): string => {
    const configured = Object.entries(users ?? {}).find(([name]) => foldText(name) === foldText(user))?.[1];

    const file = configured ?? path.join(path.dirname(session), `${foldText(user).replace(/[^\p{L}\p{N}_-]+/gu, "-")}.json`);

    if (path.resolve(file).toLowerCase() === path.resolve(session).toLowerCase()) {
        throw new Error(`The test user can't be called "${user}", as the main session is kept under this name. Choose another name.`);
    }

    return file;
};

/**
 * Creates the function which lets a runner continue as another user
 */
export const createUserSwitch = (xrm: XrmUiTest, config: Pick<D365TestConfig, "users" | "session">) => async (user?: string): Promise<void> => {
    if (user === undefined) {
        await xrm.useSession();
        return;
    }

    const file = sessionFileOf(user, config);

    if (!existsSync(file)) {
        throw new Error(`There is no saved session of the user "${user}" (${file}). Sign in once with: npx d365-test login --as "${user}"`);
    }

    await xrm.useSession(file);
};

/**
 * Gets the settings of the Power Pages site for a runner. "as Partner" reads D365_UI_TEST_PORTAL_USERNAME_PARTNER and D365_UI_TEST_PORTAL_PASSWORD_PARTNER.
 */
export const portalOptions = (url = process.env.D365_UI_TEST_PORTAL_URL): PortalOptions => ({
    url,
    credentials: user => {
        const userName = process.env[portalVariable("USERNAME", user)];
        const password = process.env[portalVariable("PASSWORD", user)];

        return userName && password ? { userName, password } : undefined;
    }
});

const parseBoolean = (value: string | undefined): boolean | undefined => {
    if (value === undefined || value === "") {
        return undefined;
    }

    return !["false", "0", "no", "off"].includes(value.toLowerCase());
};

const defined = <T extends object>(values: T): Partial<T> => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Partial<T>;

/**
 * Loads the .env file of the working directory, if there is one. Variables which are already set win.
 */
export const loadEnvFile = (directory = process.cwd()): boolean => {
    const file = path.join(directory, ".env");

    if (!existsSync(file)) {
        return false;
    }

    process.loadEnvFile(file);
    return true;
};

export const readConfigFile = (file: string): D365TestConfig => {
    try {
        return JSON.parse(readFileSync(file, "utf8")) as D365TestConfig;
    }
    catch (e) {
        throw new Error(`The config file ${file} can't be read: ${(e as Error).message}`, { cause: e });
    }
};

/**
 * Merges defaults, config file, environment variables and command line flags
 *
 * @param flags Settings from the command line
 * @param configFile Path of the config file. If left out, d365-test.config.json of the working directory is used when it exists.
 */
export const resolveConfig = (flags: D365TestConfig = {}, configFile?: string): ResolvedConfig => {
    loadEnvFile();

    const file = configFile ?? (existsSync(CONFIG_FILE) ? CONFIG_FILE : undefined);
    const fromFile = file ? readConfigFile(file) : {};
    const env = process.env;
    const secretsInFile = (["password", "mfaSecret"] as const).filter(key => fromFile[key] !== undefined);

    if (file && secretsInFile.length) {
        throw new Error(`The config file ${file} contains ${secretsInFile.map(key => `"${key}"`).join(" and ")}. This file is meant to be committed, so passwords and MFA secrets are only read from the environment variables D365_UI_TEST_PASSWORD and D365_UI_TEST_MFA_SECRET, which can also be set in a .env file. Remove ${secretsInFile.length > 1 ? "them" : "it"} from ${file}, and change the secret if the file was already committed.`);
    }

    // Secrets come from the environment only, also when this function is called from code
    const fromFlags: D365TestConfig = { ...flags };

    delete fromFlags.password;
    delete fromFlags.mfaSecret;

    const fromEnv: D365TestConfig = defined({
        url: env.D365_UI_TEST_URL || undefined,
        app: env.D365_UI_TEST_APP || undefined,
        portalUrl: env.D365_UI_TEST_PORTAL_URL || undefined,
        userName: env.D365_UI_TEST_USERNAME || undefined,
        password: env.D365_UI_TEST_PASSWORD || undefined,
        mfaSecret: env.D365_UI_TEST_MFA_SECRET || undefined,
        trustedLoginHosts: env.D365_UI_TEST_TRUSTED_LOGIN_HOSTS?.split(",") || undefined,
        headless: parseBoolean(env.D365_UI_TEST_HEADLESS)
    });

    return { ...DEFAULT_CONFIG, ...defined(fromFile), ...fromEnv, ...defined(fromFlags) };
};
