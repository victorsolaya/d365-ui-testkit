import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { XrmUiTest } from "../../src";
import { AppList, waitForSignIn } from "../../src/cli/signIn";
import { headless } from "../helpers";

// Microsoft sends users back to a server of the region, which passes them on. These hosts don't exist, the pages are made up here.
const url = "https://contoso.crm.example.invalid";
const region = "https://by2--namcrmlivesg1.crm.example.invalid/";
let folder: string;
let file: string;
let xrm: XrmUiTest;
let said: Array<string>;

beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "d365-signin-"));
    file = path.join(folder, "session.json");
    said = [];
    xrm = new XrmUiTest();
    await xrm.launch("chromium", { headless });
});

afterEach(async () => {
    await xrm.close();
    await rm(folder, { recursive: true, force: true });
});

const signIn = (readApps: () => Promise<AppList | undefined>) => waitForSignIn(xrm, { url, file, say: text => said.push(text), readApps, patience: 1500 });

test("tells why D365 does not let somebody in", async () => {
    await xrm.context.route("**/*", route => route.fulfill({ status: 401, contentType: "application/json", body: "<html><style>x</style><body>Error Description: <b>The user is not a member of the organization.</b> Error Details: x Error Number: 0x80072560 Source File</body></html>" }));

    const result = expect(signIn(() => Promise.resolve(undefined))).rejects.toThrow(/did not let you in. It answered 401: The user is not a member of the organization. \(0x80072560\)[^]*no access to contoso/);

    await xrm.page.goto(region).catch(() => undefined);
    await result;
    expect(existsSync(file)).toBe(false);
});

test("uses the session even if the server of the region does not pass anybody on", async () => {
    await xrm.context.route("**/*", route => route.fulfill({ contentType: "text/html", body: "" }));
    await xrm.page.goto(region);

    expect(await signIn(() => Promise.resolve([{ id: "1", name: "Sales" }]))).toEqual([{ id: "1", name: "Sales" }]);
    expect(existsSync(file)).toBe(true);
});

test("opens the environment once more, and gives up with what the page says", async () => {
    let opened = 0;

    await xrm.context.route("**/*", route => {
        opened += route.request().url().startsWith(url) ? 1 : 0;
        return route.fulfill({ contentType: "text/html", body: route.request().url().startsWith(url) ? `<script>location.href = "${region}"</script>` : "Please wait" });
    });
    await xrm.page.goto(region);

    await expect(signIn(() => Promise.resolve(undefined))).rejects.toThrow("did not send you back to contoso.crm.example.invalid. The page says: Please wait");
    expect(opened).toBe(1);
    expect(said.join("\n")).toContain("is opened once more");
});
