import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { LoginError, PortalUiTest, XrmUiTest } from "../../src";
import { FakeUci, FakeUciOptions, startFakeUci } from "../../src/testing/FakeUci";
import { isTrustedLoginPage } from "../../src/xrm/Login";
import { fastSettings, headless } from "../helpers";

const credentials = { userName: "user@example.com", password: "Pass@word1" };
const mfaSecret = "JBSWY3DPEHPK3PXP";

let fake: FakeUci | undefined;
let xrmTest: XrmUiTest | undefined;

const start = async (options: FakeUciOptions, storageState?: string) => {
    fake = await startFakeUci({ requireLogin: true, latency: 20, ...options });
    xrmTest = new XrmUiTest(fastSettings);
    await xrmTest.launch("chromium", { headless }, { viewport: { width: 1280, height: 800 }, storageState });

    return { fake, xrmTest };
};

afterEach(async () => {
    await xrmTest?.close();
    await fake?.close();
    fake = xrmTest = undefined;
});

describe("Login", () => {
    test("signs in with user name and password and declines to stay signed in", async () => {
        const { fake, xrmTest } = await start({});

        await xrmTest.open(fake.url, { ...credentials, appId: "22222222-2222-4222-8222-222222222222" });

        expect(fake.loginCount()).toBe(1);
        expect(await xrmTest.isIdle()).toBe(true);
        // The app which was asked for is opened after signing in
        expect(await xrmTest.page.locator("#app-name").textContent()).toBe("Customer Service Hub");

        const cookies = await xrmTest.context.cookies();
        expect(cookies.find(c => c.name === "fake_auth")?.expires).toBe(-1);
    });

    test("signs in with a MFA code", async () => {
        const { fake, xrmTest } = await start({ mfaSecret });

        await xrmTest.open(fake.url, { ...credentials, mfaSecret });

        expect(fake.loginCount()).toBe(1);
        expect(fake.failedLoginCount()).toBe(0);
    });

    test("switches from push notification to MFA code", async () => {
        const { fake, xrmTest } = await start({ mfaSecret, mfaMode: "push" });

        await xrmTest.open(fake.url, { ...credentials, mfaSecret });

        expect(fake.loginCount()).toBe(1);
    });

    test("handles the account picker and stays signed in on request", async () => {
        const { fake, xrmTest } = await start({ accountPicker: true });

        await xrmTest.open(fake.url, { ...credentials, staySignedIn: true });

        expect(fake.loginCount()).toBe(1);

        const cookies = await xrmTest.context.cookies();
        expect(cookies.find(c => c.name === "fake_auth")?.expires).toBeGreaterThan(Date.now() / 1000);
    });

    test("chooses the work account if the email is used for a personal account as well", async () => {
        const { fake, xrmTest } = await start({ accountTypePrompt: true });

        await xrmTest.open(fake.url, credentials);

        expect(fake.loginCount()).toBe(1);
    });

    test("does not type the password on foreign hosts, unless they are trusted", async () => {
        const { fake, xrmTest } = await start({});
        const { page } = xrmTest;

        await page.route("https://adfs.example.com/**", route => route.fulfill({ contentType: "text/html", body: "<input type='password' name='passwd' id='i0118'>" }));
        await page.route(`${fake.url}/**`, route => route.fulfill({ status: 200, contentType: "text/html", body: "<script>location.href = 'https://adfs.example.com/signin'</script>" }));

        await expect(xrmTest.open(fake.url, credentials)).rejects.toThrow(/https:\/\/adfs\.example\.com asks for the password.*nothing was typed/);
        expect(await page.locator("#i0118").inputValue()).toBe("");
    });

    test("knows which pages may ask for the password", () => {
        const org = "https://contoso.crm4.dynamics.com";

        expect(isTrustedLoginPage("https://login.microsoftonline.com/common/login", org)).toBe(true);
        expect(isTrustedLoginPage(`${org}/login`, org)).toBe(true);
        expect(isTrustedLoginPage("https://sso.okta.com/", org, ["*.okta.com"])).toBe(true);
        expect(isTrustedLoginPage("https://notokta.com/", org, ["*.okta.com"])).toBe(false);
        expect(isTrustedLoginPage("http://login.microsoftonline.com/", org)).toBe(false);
        expect(isTrustedLoginPage("https://login.microsoftonline.com.evil.example/", org)).toBe(false);
        expect(isTrustedLoginPage("https://login.microsoftonline.com@evil.example/", org)).toBe(false);
    });

    test("works without the stay signed in prompt", async () => {
        const { fake, xrmTest } = await start({ staySignedInPrompt: false });

        await xrmTest.open(fake.url, credentials);

        expect(fake.loginCount()).toBe(1);
    });

    test("fails fast on a wrong password, without retrying", async () => {
        const { fake, xrmTest } = await start({});

        xrmTest.settings = { loginRetries: 3 };

        const started = Date.now();
        const attempt = xrmTest.open(fake.url, { userName: credentials.userName, password: "wrong" });

        await expect(attempt).rejects.toThrow(LoginError);
        await expect(attempt).rejects.toThrow(/Sign in failed: Your account or password is incorrect/);

        // One try only, retrying wrong credentials locks accounts
        expect(fake.failedLoginCount()).toBe(1);
        expect(Date.now() - started).toBeLessThan(5000);
    });

    test("explains what is missing if no credentials were passed", async () => {
        const { fake, xrmTest } = await start({});

        await expect(xrmTest.open(fake.url)).rejects.toThrow(/asks for a user name, but none was passed/);
    });

    test("explains what is missing if MFA is required without a secret", async () => {
        const { fake, xrmTest } = await start({ mfaSecret });

        await expect(xrmTest.open(fake.url, credentials)).rejects.toThrow(/asks for a MFA code, but no 'mfaSecret' was passed/);
    });

    test("reuses a saved session, so no sign in is needed", async () => {
        const sessionFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "d365-session-")), "d365.json");
        const first = await start({});

        await first.xrmTest.open(first.fake.url, { ...credentials, staySignedIn: true });
        await first.xrmTest.saveSession(sessionFile);
        await first.xrmTest.close();

        // A fresh browser which only knows the saved session. No credentials are passed at all.
        xrmTest = new XrmUiTest(fastSettings);
        await xrmTest.launch("chromium", { headless }, { storageState: sessionFile });
        await xrmTest.open(first.fake.url);

        expect(first.fake.loginCount()).toBe(1);
        expect(await xrmTest.isIdle()).toBe(true);

        // Passing credentials anyway must not confuse it either
        await xrmTest.open(first.fake.url, credentials);
        expect(first.fake.loginCount()).toBe(1);

        fs.rmSync(path.dirname(sessionFile), { recursive: true, force: true });
    });

    test("complains about a missing url or page", async () => {
        const instance = new XrmUiTest();

        expect(() => instance.page).toThrow(/Call 'launch' first/);
        await expect(instance.open("")).rejects.toThrow(/No D365 url was passed/);
    });
});

describe("Portal", () => {
    test("opens the portal and logs in", async () => {
        fake = await startFakeUci();
        const portal = new PortalUiTest();

        try {
            await portal.launch("chromium", { headless });
            await portal.open(`${fake.portalUrl}/`);
            expect(await portal.page.locator("#welcome").textContent()).toBe("Welcome, guest");

            await portal.login(credentials.userName, credentials.password);
            expect(await portal.page.locator("#welcome").textContent()).toBe("Welcome back, portal user");
        }
        finally {
            await portal.close();
        }
    });

    test("reports failed portal logins", async () => {
        fake = await startFakeUci();
        const portal = new PortalUiTest();

        try {
            await portal.launch("chromium", { headless });
            await portal.open(fake.portalUrl);
            portal.page.setDefaultTimeout(3000);

            await expect(portal.login(credentials.userName, "wrong")).rejects.toThrow(/Portal login failed: Invalid sign-in attempt/);
        }
        finally {
            await portal.close();
        }
    });
});
