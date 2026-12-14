import type * as playwright from "playwright";
import { D365Selectors } from "../domain/D365Selectors";
import { sleep } from "../domain/SharedLogic";
import { generateTotp, totpRemainingMs } from "../utils/Totp";

/**
 * Parameters for opening Dynamics
 */
export interface OpenProperties {
    /**
     * ID of the Dynamics app to open after login
     */
    appId?: string;

    /**
     * Username / email to use for logging in. If left out, it is assumed that CRM does not need explicit authentication (i.e. SSO or a saved session)
     */
    userName?: string;

    /**
     * Password to use for logging in. If left out, SSO is assumed.
     */
    password?: string;

    /**
     * CSS selector for typing user name / email on login page. Needed for custom authentication pages of ADFS only.
     */
    userNameFieldSelector?: string;

    /**
     * CSS selector for typing password on login page. Needed for custom authentication pages of ADFS only.
     */
    passwordFieldSelector?: string;

    /**
     * Secret which you generated for using MFA. Only needed if you actually use MFA
     */
    mfaSecret?: string;

    /**
     * Enter css selector for mfaInput, if you use a non MS default MFA provider. If none provided, we will try finding the MS token input
     */
    mfaFieldSelector?: string;

    /**
     * If you use a non MS MFA provider and need to switch a toggle first before being able to insert token, specify the toggle field selector that has to be clicked before entering the MFA token here
     */
    mfaToggleFieldSelector?: string;

    /**
     * Whether to answer the "Stay signed in?" prompt with yes. Useful when the session is saved with `saveSession` afterwards.
     *
     * @default false
     */
    staySignedIn?: boolean;
}

/**
 * Thrown when the sign in page reports a problem, such as a wrong password. These errors are never retried, as retrying could lock the account.
 */
export class LoginError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "LoginError";
    }
}

type LoginStep = "userName" | "password" | "customUserName" | "customPassword" | "pickAccount" | "otp" | "mfaOtherWay" | "mfaUseOtp" | "kmsi";

/** How often each step may be executed before we give up, to never run into endless loops or account lock outs */
const MAX_ATTEMPTS: Record<LoginStep, number> = {
    userName: 2,
    password: 1,
    customUserName: 2,
    customPassword: 1,
    pickAccount: 2,
    otp: 2,
    mfaOtherWay: 2,
    mfaUseOtp: 2,
    kmsi: 2
};

/** Time we give the page to react to a step before the same step may be executed again */
const STEP_GRACE_MS = 10_000;

export interface LoginContext {
    page: playwright.Page;
    properties: OpenProperties;
    timeout: number;
    /** Resolves to true as soon as the D365 app is loaded */
    isAppReady: () => Promise<boolean>;
    log: (message: string) => void;
}

/**
 * Walks through the sign in pages until D365 is loaded.
 *
 * Instead of expecting pages in a fixed order, this checks which page is currently shown and reacts to it. This way all of these just work:
 * saved sessions (no sign in page at all), SSO, the account picker, password only prompts, MFA codes and the "Stay signed in?" prompt.
 */
export const performLogin = async ({ page, properties, timeout, isAppReady, log }: LoginContext): Promise<void> => {
    const selectors = D365Selectors.Login;
    const deadline = Date.now() + timeout;
    const attempts = new Map<LoginStep, number>();

    let lastStep: LoginStep | undefined;
    let lastStepAt = 0;

    // Sign in pages keep the elements of other steps in the DOM, so only visible ones count
    const visible = (selector: string) => page.locator(selector).filter({ visible: true }).first();

    const isVisible = async (selector?: string) => {
        if (!selector) {
            return false;
        }

        try {
            return (await page.locator(selector).filter({ visible: true }).count()) > 0;
        }
        catch {
            // Happens while the page navigates, simply check again on the next round
            return false;
        }
    };

    const visibleText = async (selector: string) => {
        try {
            return (await isVisible(selector)) ? ((await visible(selector).textContent()) ?? "").trim() : "";
        }
        catch {
            return "";
        }
    };

    const submit = async (inputSelector: string) => {
        await visible(inputSelector).press("Enter");
    };

    const begin = (step: LoginStep): boolean => {
        // Give the page time to move on before repeating the step we just did
        if (lastStep === step && Date.now() - lastStepAt < STEP_GRACE_MS) {
            return false;
        }

        const count = attempts.get(step) ?? 0;

        if (count >= MAX_ATTEMPTS[step]) {
            throw new LoginError(`Sign in is stuck at step '${step}', it was shown again after having been completed ${count} time(s). Please check the credentials and whether the account needs interactive sign in.`);
        }

        attempts.set(step, count + 1);
        lastStep = step;
        lastStepAt = Date.now();
        log(`Login: handling step '${step}'`);

        return true;
    };

    while (Date.now() < deadline) {
        if (await isAppReady()) {
            return;
        }

        const errorText = await visibleText(selectors.error);

        if (errorText) {
            throw new LoginError(`Sign in failed: ${errorText}`);
        }

        const customUserName = await isVisible(properties.userNameFieldSelector);
        const customPassword = await isVisible(properties.passwordFieldSelector);
        const otpSelector = properties.mfaFieldSelector ?? selectors.otp;

        if (customPassword && properties.password) {
            // Custom authentication pages, e.g. ADFS
            if (begin("customPassword")) {
                if (customUserName && properties.userName) {
                    await visible(properties.userNameFieldSelector!).fill(properties.userName);
                }

                await visible(properties.passwordFieldSelector!).fill(properties.password);
                await submit(properties.passwordFieldSelector!);
            }
        }
        else if (customUserName && properties.userName) {
            // Custom authentication page which asks for the password on a separate page
            if (begin("customUserName")) {
                await visible(properties.userNameFieldSelector!).fill(properties.userName);
                await submit(properties.userNameFieldSelector!);
            }
        }
        else if (await isVisible(selectors.password)) {
            if (!properties.password) {
                throw new LoginError("The sign in page asks for a password, but none was passed. Pass 'password' or use a saved session (storageState).");
            }

            if (begin("password")) {
                await visible(selectors.password).fill(properties.password);
                await submit(selectors.password);
            }
        }
        else if (await isVisible(otpSelector)) {
            if (!properties.mfaSecret) {
                throw new LoginError("The sign in page asks for a MFA code, but no 'mfaSecret' was passed.");
            }

            if (begin("otp")) {
                // Codes can't be reused. If this is the second try, or the code is about to expire, wait for the next one
                if ((attempts.get("otp") ?? 0) > 1 || totpRemainingMs() < 3000) {
                    await sleep(totpRemainingMs() + 500);
                }

                await visible(otpSelector).fill(generateTotp(properties.mfaSecret));
                await submit(otpSelector);
            }
        }
        else if (properties.mfaSecret && await isVisible(properties.mfaToggleFieldSelector)) {
            if (begin("mfaUseOtp")) {
                await visible(properties.mfaToggleFieldSelector!).click();
            }
        }
        else if (properties.mfaSecret && await isVisible(selectors.mfaUseOtp)) {
            if (begin("mfaUseOtp")) {
                await visible(selectors.mfaUseOtp).click();
            }
        }
        else if (properties.mfaSecret && await isVisible(selectors.mfaOtherWay)) {
            // A push notification is the default method, switch to entering a code
            if (begin("mfaOtherWay")) {
                await visible(selectors.mfaOtherWay).click();
            }
        }
        else if (await isVisible(selectors.userName)) {
            if (!properties.userName) {
                throw new LoginError("The sign in page asks for a user name, but none was passed. Pass 'userName' and 'password', or use a saved session (storageState).");
            }

            if (begin("userName")) {
                await visible(selectors.userName).fill(properties.userName);
                await submit(selectors.userName);
            }
        }
        else if (await isVisible(selectors.staySignedInPrompt)) {
            if (begin("kmsi")) {
                await visible(properties.staySignedIn ? selectors.submit : selectors.dontRememberLogin).click();
            }
        }
        else if (properties.userName && await isVisible(selectors.otherAccountTile)) {
            // Account picker: always sign in explicitly with the passed user
            if (begin("pickAccount")) {
                await visible(selectors.otherAccountTile).click();
            }
        }

        await sleep(250);
    }

    throw new Error(`Timed out after ${timeout}ms while waiting for Dynamics 365 to load. Current URL: ${page.url()}`);
};
