import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { LoginError, PortalUiTest, XrmUiTest } from "../../src";
import { FakeUci, FakeUciOptions, startFakeUci } from "../../src/testing/FakeUci";
import { credentialsAsEnv, deleteCredentials, hasCredentials, refuseCredentials, savedUser, saveCredentials } from "../../src/cli/credentials";
import { isTrustedLoginPage, PASSWORD_REFUSED, performLogin } from "../../src/xrm/Login";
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

    test.each([["the link", "<a id='idA_PWD_SwitchToPassword' href='#' onclick='ask()'>x</a>"], ["the list of ways", "<a id='idA_PWD_SwitchToCredPicker' href='#' onclick='this.outerHTML = `<div role=button onclick=ask()>Usar mi contraseña</div>`'>x</a>"]])("prefers the password to an approval on the phone, through %s, and tells the number of a second one", async (_, way) => {
        const { fake, xrmTest } = await start({});
        const { page } = xrmTest;
        const numbers: Array<string> = [];

        await page.route(`${fake.url}/**`, route => route.fulfill({ contentType: "text/html; charset=utf-8", body: `<div id="idRichContext_DisplaySign">11</div>${way}<script>const ask = () => { document.body.innerHTML = "<input type=password name=passwd id=i0118>"; document.querySelector("input").onkeydown = e => { if (e.key === "Enter") { document.body.innerHTML = "<div id=idRichContext_DisplaySign>" + (e.target.value === "Pass@word1" ? 42 : 0) + "</div>"; } }; };</script>` }));
        await page.goto(fake.url);
        await performLogin({ page, crmUrl: fake.url, timeout: 10000, log: () => undefined, isAppReady: () => Promise.resolve(numbers.length > 0), properties: { ...credentials, onApproval: number => { numbers.push(number); } } });
        expect(numbers).toEqual(["42"]);
    });

    test("never tells the password, and sends it only once", async () => {
        const { fake, xrmTest } = await start({});
        const { page } = xrmTest;
        const login = (timeout: number) => performLogin({ page, crmUrl: fake.url, timeout, log: () => undefined, isAppReady: () => Promise.resolve(false), properties: credentials }).then(() => undefined, (e: Error) => e);

        // A field which can't be filled in makes Playwright say what was to be typed
        page.setDefaultTimeout(1000);
        await page.route(`${fake.url}/**`, route => route.fulfill({ contentType: "text/html", body: "<input type=password name=passwd readonly>" }));
        await page.goto(fake.url);

        const error = await login(8000);

        expect(error).toBeInstanceOf(LoginError);
        expect(`${error?.message} ${error?.stack} ${String(error?.cause)}`).not.toContain(credentials.password);

        // The field cuts what is typed
        await page.setContent("<input type=password name=passwd maxlength=3 onkeydown='document.title = event.key' oninput='this.value = this.value.slice(0, 3)'>");
        expect((await login(8000))?.message).toContain("did not keep what was typed");
        expect(await page.title()).not.toBe("Enter");

        // A field which is shown again means that the password was refused, whatever the page says about it
        await page.setContent("<input type=password name=passwd onkeydown='if (event.key === `Enter`) { this.value = ``; document.title += `.`; }'><b>Nope</b><script>document.title = ``</script>");
        expect((await login(15_000))?.message).toContain(PASSWORD_REFUSED);
        expect(await page.title()).toBe(".");

        // A page which does not go on after the password is not tried again
        await page.route("https://login.microsoftonline.com/**", route => route.fulfill({ contentType: "text/html", body: "<input type=password name=passwd onkeydown='if (event.key === `Enter`) document.body.textContent = `...`'>" }));
        await page.goto("https://login.microsoftonline.com/");
        expect(await login(3000)).toBeInstanceOf(LoginError);
    });

    test("ignores the password field outside of the screen, and types the user name again if the page lost it", async () => {
        const { fake, xrmTest } = await start({});
        const { page } = xrmTest;

        await page.route(`${fake.url}/**`, route => route.fulfill({ contentType: "text/html", body: "<input name=\"passwd\" type=\"password\" aria-hidden=\"true\" tabindex=\"-1\" style=\"position: absolute; left: -999px\"><input name=\"loginfmt\"><div id=\"usernameError\"></div><script>let tries = 0; const input = document.querySelector(\"[name=loginfmt]\"); input.onkeydown = e => { if (e.key === \"Enter\") { if (tries++) { document.body.innerHTML = \"<p>\" + input.value + \"</p>\"; } else { input.value = \"\"; document.querySelector(\"div\").textContent = \"Enter a valid email address\"; } } };</script>" }));
        await page.goto(fake.url);
        await performLogin({ page, crmUrl: fake.url, timeout: 15000, log: () => undefined, isAppReady: () => page.locator("p").isVisible(), properties: credentials });
        expect(await page.locator("p").textContent()).toBe(credentials.userName);
    });

    test.runIf(process.platform === "win32")("keeps credentials encrypted, for the environment they were entered for", async () => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), "d365-credentials-"));
        const config = { session: path.join(folder, ".auth", "contoso.crm4.dynamics.com.json"), url: "https://contoso.crm4.dynamics.com" };

        try {
            await saveCredentials(config, { ...credentials, password: "Contraseña \"ñ€\"", mfaSecret });
            expect(fs.readFileSync(path.join(folder, ".auth", "contoso.crm4.dynamics.com.credentials"), "utf8")).not.toMatch(/Contrase|JBSW/);
            expect(await savedUser(config)).toBe(credentials.userName);
            expect(await credentialsAsEnv(config)).toEqual({ D365_UI_TEST_USERNAME: credentials.userName, D365_UI_TEST_PASSWORD: "Contraseña \"ñ€\"", D365_UI_TEST_MFA_SECRET: mfaSecret });
            // Whatever a changed configuration says about the session, another address does not get them
            expect(await credentialsAsEnv({ ...config, url: "https://evil.example" })).toEqual({});
            await refuseCredentials(config);
            expect([await credentialsAsEnv(config), await hasCredentials(config), await savedUser(config)]).toEqual([{}, false, credentials.userName]);
            await deleteCredentials(config);
            expect(await credentialsAsEnv(config)).toEqual({});
        }
        finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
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
        await expect(attempt).rejects.toThrow(/Sign in failed after entering the password: Your account or password is incorrect/);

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
