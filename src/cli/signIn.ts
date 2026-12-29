import type * as playwright from "playwright";
import type { XrmUiTest } from "../xrm/XrmUITest";

export type AppList = Array<{ id: string; name: string }>;

export interface SignInOptions {
    url: string;
    /** File for the session */
    file: string;
    say: (text: string) => void;
    /** Reads the apps with the cookies of the browser. Undefined if nobody is signed in yet. */
    readApps?: (xrm: XrmUiTest, url: string) => Promise<AppList | undefined>;
    /** [15000] How long D365 may take to send somebody back who has signed in, in ms */
    patience?: number;
}

const readAppsOfEnvironment = async (xrm: XrmUiTest, url: string): Promise<AppList | undefined> => {
    try {
        const response = await xrm.context.request.get(`${new URL(url).origin}/api/data/v9.2/appmodules?$select=appmoduleid,name`, { headers: { Accept: "application/json" }, maxRedirects: 0, timeout: 15_000 });

        if (!response.ok()) {
            return undefined;
        }

        const { value } = await response.json() as { value: Array<{ appmoduleid: string; name: string }> };

        return value.map(({ appmoduleid, name }) => ({ id: appmoduleid, name })).sort((a, b) => a.name.localeCompare(b.name));
    }
    catch {
        return undefined;
    }
};

/** What an error page says. D365 sends its own as JSON, so the browser would show the source of it. */
export const readErrorPage = (html: string): string => {
    const text = html
        .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
        .replace(/\s+/g, " ").trim();
    const [, description] = /Error Description:\s*(.*?)\s*Error Details:/i.exec(text) ?? [];
    const [, number] = /Error Number:\s*(0x[\da-f]+)/i.exec(text) ?? [];

    return description || number ? [description, number && `(${number})`].filter(Boolean).join(" ") : text.slice(0, 400);
};

const hostOf = (page: playwright.Page): string => URL.canParse(page.url()) ? new URL(page.url()).host : "";

/**
 * Tells about error pages of D365. They are sent as JSON, for which Edge replaces the page by a viewer of its own. For Playwright
 * that looks as if the window was closed. So the answer is read before the browser gets it, and shown as the page it is.
 */
const watchErrors = async (xrm: XrmUiTest, region: string, onError: (text: string | undefined) => void) => {
    // Other browsers have neither this protocol nor the viewer
    const session = await xrm.context.newCDPSession(xrm.page).catch(() => undefined);

    if (!session) {
        return;
    }

    const { frameTree } = await session.send("Page.getFrameTree");

    session.on("Fetch.requestPaused", ({ requestId, frameId, request, responseStatusCode = 0, responseHeaders = [] }) => {
        const pass = () => session.send("Fetch.continueRequest", { requestId });

        const handle = async () => {
            const { host } = new URL(request.url);

            // Frames inside of the page say nothing about the sign in
            if (frameId !== frameTree.frame.id) {
                await pass();
                return;
            }

            if (!host.endsWith(region) || responseStatusCode < 400) {
                onError(undefined);
                await pass();
                return;
            }

            const { body, base64Encoded } = await session.send("Fetch.getResponseBody", { requestId });
            const text = readErrorPage(base64Encoded ? Buffer.from(body, "base64").toString("utf8") : body);

            onError(`${responseStatusCode}${text ? `: ${text}` : ""}`);
            await session.send("Fetch.fulfillRequest", {
                requestId,
                responseCode: responseStatusCode,
                responseHeaders: [...responseHeaders.filter(h => !/^content-(type|encoding|length)$/i.test(h.name)), { name: "Content-Type", value: "text/html; charset=utf-8" }],
                body: base64Encoded ? body : Buffer.from(body).toString("base64")
            });
        };

        // The window can be closed at any time
        handle().catch(() => pass().catch(() => undefined));
    });
    await session.send("Fetch.enable", { patterns: [{ urlPattern: "*", resourceType: "Document", requestStage: "Response" }] });
};

/**
 * Waits until somebody has signed in and saves the session right away. D365 never stops loading things, and users close the window once they see it.
 *
 * Microsoft sends users back to a server of the region, e.g. by2--namcrmlivesg123.crm.dynamics.com, which passes them on to the environment.
 * An account which D365 does not accept ends there, with an error page.
 */
export const waitForSignIn = async (xrm: XrmUiTest, { url, file, say, readApps = readAppsOfEnvironment, patience = 15_000 }: SignInOptions): Promise<AppList> => {
    const { host } = new URL(url);
    const region = host.slice(host.indexOf(".") + 1);
    const deadline = Date.now() + 10 * 60 * 1000;
    let error: string | undefined;
    let shown: string | undefined;
    let returnedAt: number | undefined;
    let nudged = false;
    // Opening the environment again helps if the sign in was started from an old page or another address
    const openAgain = async (page: playwright.Page) => {
        nudged = true;
        returnedAt = shown = error = undefined;
        say(`${host} is opened once more ...`);
        await page.goto(url, { waitUntil: "commit" }).catch(() => undefined);
    };

    await watchErrors(xrm, region, text => { error = text; });

    for (;;) {
        const pages = xrm.context.pages();

        if (!error && (!pages.length || !xrm.browser.isConnected())) {
            throw new Error("The window was closed before anybody had signed in. Start again, and sign in in the window which opens, not in your usual browser.");
        }

        const page = pages.at(-1) ?? xrm.page;
        // Only the host, as the addresses of sign in pages contain codes
        const current = hostOf(page);
        const returned = current !== host && current.endsWith(`.${region}`);

        if (current && current !== shown) {
            shown = current;
            say(current === host ? `${host} opens ...` : returned ? `Microsoft has signed you in. ${current} checks whether you may use ${host} ...` : `Waiting for you to sign in at ${current}, in the window which opened.`);
        }

        returnedAt = returned ? returnedAt ?? Date.now() : undefined;

        // The session is valid for the whole region, so it can be used even if nobody gets passed on
        const apps = returned || pages.some(p => hostOf(p) === host) ? await readApps(xrm, url) : undefined;
        const opened = !error && pages.some(p => hostOf(p) === host && /main\.aspx|\/apps/i.test(new URL(p.url()).pathname));

        if (apps || opened) {
            await xrm.saveSession(file);
            say("Signed in. The window closes in a moment.");

            // The app stores a few more things while it loads. The session works without them, so closing the window does no harm.
            try {
                await xrm.page.waitForLoadState("load", { timeout: 15_000 });
                await xrm.page.waitForTimeout(3000);
                await xrm.saveSession(file);
            }
            catch {
                return apps ?? [];
            }

            return apps ?? await readApps(xrm, url) ?? [];
        }

        if (error && nudged) {
            throw new Error(`Microsoft signed you in, but Dynamics 365 did not let you in. It answered ${error}\n\nOne possible reason is that this account has no access to ${host}. Check in your usual browser which account opens it, then sign in again here with that one.`);
        }

        if (error) {
            say(`Dynamics 365 answered ${error}`);
            await openAgain(page);
            continue;
        }

        if (returnedAt && Date.now() - returnedAt > patience) {
            if (nudged) {
                const text = await page.locator("body").innerText({ timeout: 2000 }).catch(() => "");

                throw new Error(`Microsoft signed you in, but ${current} did not send you back to ${host}.${text.trim() ? ` The page says: ${text.replace(/\s+/g, " ").trim().slice(0, 400)}` : " The page stayed empty."}`);
            }

            await openAgain(page);
        }

        if (Date.now() > deadline) {
            throw new Error(`Nobody signed in to ${url} within 10 minutes.`);
        }

        await new Promise(resolve => setTimeout(resolve, 1000));
    }
};
