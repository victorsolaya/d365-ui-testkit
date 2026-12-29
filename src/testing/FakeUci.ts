import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import type { AddressInfo } from "node:net";
import { generateTotp } from "../utils/Totp";

export interface FakeUciOptions {
    /**
     * Port to listen on. A free port is chosen if left out.
     */
    port?: number;

    /**
     * Language of all labels of the fake organization
     *
     * @default "en"
     */
    language?: "en" | "es";

    /**
     * Whether a sign in page, which mimics the Microsoft Entra ID one, has to be passed before the app opens
     *
     * @default false
     */
    requireLogin?: boolean;

    /**
     * Credentials which the sign in page accepts
     *
     * @default { userName: "user@example.com", password: "Pass@word1" }
     */
    credentials?: { userName: string; password: string };

    /**
     * If set, the sign in page asks for a MFA code of an authenticator with this base32 secret
     */
    mfaSecret?: string;

    /**
     * How MFA is asked for: "otp" directly shows the code input, "push" starts with an approval request, from where one has to switch to entering a code
     *
     * @default "otp"
     */
    mfaMode?: "otp" | "push";

    /**
     * Whether sign in starts with the "Pick an account" page
     *
     * @default false
     */
    accountPicker?: boolean;

    /**
     * Whether sign in asks if the email belongs to a work or to a personal account
     *
     * @default false
     */
    accountTypePrompt?: boolean;

    /**
     * Whether opening the organization without an app shows the list of apps, where the Xrm client API is not available
     *
     * @default false
     */
    appSelection?: boolean;

    /**
     * Whether the start page refuses to open existing records, as the work list of the sales accelerator does
     *
     * @default false
     */
    workList?: boolean;
    /** Opening a form shows an announcement like those of Microsoft */
    hints?: boolean;
    /** The start page asks before it is left, where cancelling means staying */
    leavePrompt?: boolean;

    /**
     * Whether to ask "Stay signed in?" after signing in
     *
     * @default true
     */
    staySignedInPrompt?: boolean;

    /**
     * Simulated duration of asynchronous operations in ms
     *
     * @default 80
     */
    latency?: number;
}

export interface FakeUci {
    /** Base url, pass this to xrmTest.open */
    url: string;
    port: number;
    /** Url of the fake Power Pages portal */
    portalUrl: string;
    /** User who can sign in, also to the portal */
    credentials: { userName: string; password: string };
    /** Number of sign ins which were completed */
    loginCount: () => number;
    /** Number of sign in attempts with wrong credentials */
    failedLoginCount: () => number;
    close: () => Promise<void>;
}

const assetsFolder = path.resolve(__dirname, "..", "..", "fake-uci");

const contentTypes: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8"
};

const readBody = (request: http.IncomingMessage): Promise<string> => new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    request.on("error", reject);
});

const parseCookies = (request: http.IncomingMessage): Record<string, string> => {
    return Object.fromEntries((request.headers.cookie ?? "").split(";").map(c => c.trim().split("=")).filter(c => c.length === 2));
};

const portalPage = (title: string, body: string) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="/fake-uci.css"></head><body><div class="login">${body}</div></body></html>`;

/**
 * Starts a local web server with a fake Dynamics 365 organization. It implements the parts of the Xrm client API and of the UCI markup which this
 * library uses, including a sign in page that behaves like the Microsoft one.
 *
 * Use it for trying out the library, for demos and for testing your own helpers without needing a real organization.
 * It does not replace testing against Dynamics 365.
 *
 * @example
 * const fake = await startFakeUci({ language: "es" });
 * await xrmTest.open(fake.url);
 * ...
 * await fake.close();
 */
export const startFakeUci = async (options: FakeUciOptions = {}): Promise<FakeUci> => {
    const credentials = options.credentials ?? { userName: "user@example.com", password: "Pass@word1" };
    const sessions = new Set<string>();

    let logins = 0;
    let failedLogins = 0;

    const send = (response: http.ServerResponse, status: number, body: string, headers: http.OutgoingHttpHeaders = {}) => {
        response.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...headers });
        response.end(body);
    };

    const sendJson = (response: http.ServerResponse, body: unknown, headers: http.OutgoingHttpHeaders = {}) => {
        send(response, 200, JSON.stringify(body), { "Content-Type": "application/json", ...headers });
    };

    const sendAsset = (response: http.ServerResponse, fileName: string, config?: unknown) => {
        let content = fs.readFileSync(path.join(assetsFolder, fileName), "utf-8");

        if (config !== undefined) {
            content = content.replace("/*__CONFIG__*/{}", JSON.stringify(config));
        }

        send(response, 200, content, { "Content-Type": contentTypes[path.extname(fileName)] ?? "text/plain" });
    };

    const isSignedIn = (request: http.IncomingMessage) => sessions.has(parseCookies(request).fake_auth ?? "");

    const isValidOtp = (code: string) => {
        if (!options.mfaSecret) {
            return true;
        }

        // Accept the previous code as well, as authenticators do
        return [0, -30_000].some(offset => generateTotp(options.mfaSecret!, { timestamp: Date.now() + offset }) === `${code}`.trim());
    };

    const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        const route = url.pathname.toLowerCase();

        if (route === "/fake-xrm.js" || route === "/fake-uci.css") {
            return sendAsset(response, route.slice(1));
        }

        if (route === "/" || route === "/main.aspx") {
            if (options.requireLogin && !isSignedIn(request)) {
                return send(response, 302, "", { Location: `/login?redirect=${encodeURIComponent(`/main.aspx${url.search}`)}` });
            }

            const appSelection = !!options.appSelection && !url.searchParams.has("appid");

            if (appSelection && url.searchParams.get("pagetype") !== "apps") {
                return send(response, 302, "", { Location: "/main.aspx?forceUCI=1&pagetype=apps" });
            }

            return sendAsset(response, "main.html", { language: options.language ?? "en", latency: options.latency, appSelection, workList: options.workList, hints: options.hints, leavePrompt: options.leavePrompt });
        }

        if (route === "/login") {
            return sendAsset(response, "login.html", { accountPicker: !!options.accountPicker, accountTypePrompt: !!options.accountTypePrompt });
        }

        if (route === "/login/verify" && request.method === "POST") {
            const body = JSON.parse(await readBody(request)) as { step: string; userName: string; password: string; otc: string };
            const afterMfa = options.staySignedInPrompt === false ? "complete" : "kmsi";

            if (body.step === "username") {
                return body.userName?.toLowerCase() === credentials.userName.toLowerCase()
                    ? sendJson(response, { ok: true })
                    : sendJson(response, { ok: false, error: "We couldn't find an account with that username." });
            }

            if (body.step === "password") {
                if (body.password !== credentials.password) {
                    failedLogins++;
                    return sendJson(response, { ok: false, error: "Your account or password is incorrect." });
                }

                return sendJson(response, { ok: true, next: options.mfaSecret ? (options.mfaMode === "push" ? "mfa-push" : "otp") : afterMfa });
            }

            if (body.step === "otp") {
                if (!isValidOtp(body.otc)) {
                    failedLogins++;
                    return sendJson(response, { ok: false, error: "You didn't enter the expected verification code. Please try again." });
                }

                return sendJson(response, { ok: true, next: afterMfa });
            }

            return sendJson(response, { ok: false, error: "Unknown step" });
        }

        if (route === "/login/complete" && request.method === "POST") {
            const body = JSON.parse(await readBody(request)) as { userName: string; password: string; otc: string; staySignedIn?: boolean };

            if (body.userName?.toLowerCase() !== credentials.userName.toLowerCase() || body.password !== credentials.password || !isValidOtp(body.otc)) {
                return send(response, 401, "Not signed in");
            }

            const session = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

            sessions.add(session);
            logins++;

            // Just like the real thing: without "stay signed in" the cookie is gone once the browser closes
            return sendJson(response, { ok: true }, { "Set-Cookie": `fake_auth=${session}; Path=/; HttpOnly${body.staySignedIn ? "; Max-Age=86400" : ""}` });
        }

        // ---- Fake Power Pages portal
        if (route === "/portal" || route === "/portal/") {
            return send(response, 200, portalPage("Fake Portal", `<h1>Fake Portal</h1><p id="welcome">${isSignedIn(request) ? "Welcome back, portal user" : "Welcome, guest"}</p><a href="/portal/SignIn">Sign in</a>`));
        }

        if (route === "/portal/support") {
            return send(response, 200, portalPage("Support", request.method === "POST"
                ? "<h1>Thank you</h1><p>We received your request.</p>"
                : "<h1>Support</h1><form method=\"post\"><label for=\"emailaddress1\">Email</label><input type=\"email\" id=\"emailaddress1\" name=\"emailaddress1\"><label for=\"country\">Country</label><select id=\"country\" name=\"country\"><option>France</option><option>Spain</option></select><label><input type=\"checkbox\" name=\"terms\"> I agree</label><div class=\"buttons\"><button class=\"primary\" type=\"submit\">Submit</button></div></form>"));
        }

        if (route === "/portal/signin" && request.method === "GET") {
            const failed = url.searchParams.has("failed");

            return send(response, 200, portalPage("Sign in", `<h1>Sign in</h1>${failed ? '<div class="validation-summary-errors error">Invalid sign-in attempt.</div>' : ""}<form method="post" action="/portal/SignIn"><input type="text" id="Username" name="Username" placeholder="Username"><input type="password" id="PasswordValue" name="PasswordValue" placeholder="Password"><div class="buttons"><button class="primary" id="submit-signin-local" type="submit">Sign in</button></div></form>`));
        }

        if (route === "/portal/signin" && request.method === "POST") {
            const form = new URLSearchParams(await readBody(request));

            if (form.get("Username") !== credentials.userName || form.get("PasswordValue") !== credentials.password) {
                failedLogins++;
                return send(response, 302, "", { Location: "/portal/SignIn?failed=1" });
            }

            const session = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

            sessions.add(session);
            logins++;

            return send(response, 302, "", { Location: "/portal/", "Set-Cookie": `fake_auth=${session}; Path=/; HttpOnly` });
        }

        return send(response, 404, "Not found");
    };

    const server = http.createServer((request, response) => {
        handle(request, response).catch((e: unknown) => send(response, 500, `${(e as Error)?.message}`));
    });

    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(options.port ?? 0, "127.0.0.1", resolve);
    });

    const port = (server.address() as AddressInfo).port;
    const url = `http://127.0.0.1:${port}`;

    return {
        url,
        port,
        portalUrl: `${url}/portal`,
        credentials,
        loginCount: () => logins,
        failedLoginCount: () => failedLogins,
        close: () => new Promise<void>((resolve, reject) => {
            server.closeAllConnections();
            server.close(e => e ? reject(e) : resolve());
        })
    };
};
