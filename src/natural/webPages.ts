import { existsSync, realpathSync } from "node:fs";
import * as path from "node:path";
import type * as playwright from "playwright";
import { sleep } from "../domain/SharedLogic";
import { PortalUiTest } from "../portal/PortalUITest";
import { foldText, portalVariable, suggest } from "../utils/Text";
import { D365Selectors } from "../domain/D365Selectors";
import type { WebTarget } from "./patterns";
import { StepAssertionError, StepContext } from "./types";
import { parseBoolean } from "./values";

export type { WebTarget };

type Root = Pick<playwright.Page, "locator" | "getByRole" | "getByLabel" | "getByText" | "getByPlaceholder">;

const CANVAS_FRAME = "iframe[name='fullscreen-app-host']";
const INPUTS = "input, textarea, select, [role='combobox'], [role='switch'], [contenteditable='true']";
const NAMES: Record<WebTarget, string> = { website: "website", custom: "custom page", dialog: "dialog", screen: "screen" };

/** The frames which can be seen, with those inside of them */
const visibleFrames = async (frames: Array<playwright.Frame>): Promise<Array<playwright.Frame>> => (await Promise.all(frames.map(async frame => {
    try {
        const element = await frame.frameElement();

        return await element.isVisible() ? [frame, ...await visibleFrames(frame.childFrames())] : [];
    }
    catch (e) {
        // Frames can disappear at any time
        if (frame.isDetached() && !frame.page().isClosed()) {
            return [];
        }

        throw e;
    }
}))).flat();

/** Places to look at, the most likely one first */
const rootsOf = async (context: StepContext, target: WebTarget): Promise<Array<Root>> => {
    const { page } = context.xrm;

    switch (target) {
        case "custom": return [page.frameLocator(CANVAS_FRAME)];
        case "dialog": {
            // The one on top, if one opened another. Web resources and custom pages which are shown as a dialog have a frame.
            const dialog = page.locator(D365Selectors.PopUp.container).filter({ visible: true }).last();

            const elements = await dialog.locator("iframe").elementHandles();
            const frames = (await Promise.all(elements.map(e => e.contentFrame()))).filter(f => !!f);

            return [dialog, ...await visibleFrames(frames)];
        }
        // Also what is inside of web resources and other frames of the form
        case "screen": return [page.mainFrame(), ...await visibleFrames(page.mainFrame().childFrames())];
    }

    if (!context.website.page) {
        throw new Error("No website is open yet. Start with: Open the website");
    }

    return [context.website.page];
};

const isDialogOpen = (context: StepContext) => context.xrm.page.locator(D365Selectors.PopUp.container).filter({ visible: true }).count();

const css = (text: string) => text.replace(/["\\]/g, "\\$&");
const control = (root: Root, name: string) => root.locator(`[data-control-name="${css(name)}"]`);

/** Tries the most exact way of finding something first, again and again until the time is over */
const find = async (context: StepContext, target: WebTarget, name: string, candidates: (root: Root) => Array<playwright.Locator>): Promise<playwright.Locator> => {
    const end = Date.now() + context.xrm.settings.timeout / 2;

    do {
        for (const candidate of (await rootsOf(context, target)).flatMap(candidates)) {
            const visible = candidate.filter({ visible: true }).first();

            // Frames can disappear at any time
            if (await visible.count().catch(() => 0)) {
                return visible;
            }
        }

        await sleep(200);
    } while (Date.now() < end);

    if (target === "dialog" && !await isDialogOpen(context)) {
        throw new Error(`No dialog is open, so "${name}" was not found`);
    }

    const names = (await Promise.all((await rootsOf(context, target)).map(root => root.locator(`button, a, [role='button'], [data-control-name], ${INPUTS}`).evaluateAll(elements => elements
        .filter(e => e.getClientRects().length)
        .flatMap(e => [e.getAttribute("aria-label"), (e as HTMLInputElement).labels?.[0]?.innerText, e.getAttribute("data-control-name"), e.children.length ? undefined : (e as HTMLElement).innerText])
        .map(text => text?.trim().split("\n")[0]).filter((text): text is string => !!text)).catch((): Array<string> => [])))).flat();
    const similar = suggest(name, names);

    throw new Error(`"${name}" was not found on the ${NAMES[target]}.${names.length ? ` ${similar.length ? "Did you mean" : "There is"}: ${(similar.length ? similar : [...new Set(names)].slice(0, 15)).map(n => `"${n}"`).join(", ")}` : target === "custom" ? " Is a custom page open?" : ""}`);
};

const findInput = (context: StepContext, target: WebTarget, field: string) => find(context, target, field, root => {
    const input = root.locator(INPUTS);

    return [
        root.getByLabel(field, { exact: true }).and(input),
        control(root, field).locator(INPUTS),
        // Fields of basic and advanced forms have the logical name of the column as id
        root.locator(`[id="${css(field)}"]`).and(input),
        root.getByLabel(field).and(input),
        root.getByPlaceholder(field, { exact: true })
    ];
});

const kindOf = (input: playwright.Locator) => input.evaluate(e => e.tagName === "SELECT" ? "select" : /^(checkbox|radio)$/.test((e as HTMLInputElement).type) || e.getAttribute("role") === "switch" ? "check" : e.getAttribute("role") === "combobox" && !(e as HTMLInputElement).matches("input:not([readonly])") ? "list" : "text");

export const openWebsite = async (context: StepContext, url: string): Promise<void> => {
    await context.website.open(url);
};

export const signInToWebsite = async (context: StepContext, user?: string): Promise<void> => {
    const { page, portal } = context.website;
    const credentials = portal?.credentials?.(user);

    if (!credentials) {
        throw new Error(`Set the environment variables ${portalVariable("USERNAME", user)} and ${portalVariable("PASSWORD", user)} for signing in to the website`);
    }

    if (!portal?.url) {
        throw new Error("Set \"portalUrl\" in d365-test.config.json, e.g. https://contoso.powerappsportals.com");
    }

    if (!page) {
        await context.website.open("");
    }

    await new PortalUiTest().attach(context.website.page!).login(credentials.userName, credentials.password, portal.url);
};

export const clickOnPage = async (context: StepContext, target: WebTarget, name: string): Promise<void> => {
    const element = await find(context, target, name, root => [
        ...(["button", "link", "tab", "menuitem", "option", "checkbox", "radio"] as const).map(role => root.getByRole(role, { name, exact: true })),
        control(root, name).locator("[role='button'], button, a, input"),
        control(root, name),
        root.getByText(name, { exact: true })
    ]);

    await element.click();
    await settle(context, target);
};

const settle = async (context: StepContext, target: WebTarget): Promise<void> => {
    if (target === "dialog" || target === "screen") {
        await context.xrm.waitForIdleness();
        return;
    }

    await context.website.page?.waitForLoadState("load");
};

// The native version also resolves the short names of Windows, e.g. AUTH~1
/** Tests can come from others, or be written by an AI which read a file of somebody else. They must not send anything of this computer to a website. */
const assertMayUpload = (file: string) => {
    if (!existsSync(file)) {
        throw new Error(`The file "${file}" does not exist. Its path starts at the folder of the tests: ${process.cwd()}`);
    }

    const inside = path.relative(realpathSync.native(process.cwd()), realpathSync.native(file));

    if (path.isAbsolute(inside) || inside.split(path.sep).some(part => part === ".." || /^\.(auth|git|env.*)$/i.test(part))) {
        throw new Error(`The file "${file}" can't be uploaded. Copy it into the folder of the tests first: ${process.cwd()}`);
    }
};

export const uploadOnPage = async (context: StepContext, target: WebTarget, name: string, file: string): Promise<void> => {
    assertMayUpload(file);

    const element = await find(context, target, name, root => [root.getByLabel(name, { exact: true }), root.getByRole("button", { name, exact: true }), control(root, name), root.getByText(name, { exact: true })]);

    if (await element.evaluate(e => (e as HTMLInputElement).type === "file")) {
        await element.setInputFiles(file);
    }
    else {
        const [chooser] = await Promise.all([element.page().waitForEvent("filechooser", { timeout: context.xrm.settings.timeout / 2 }), element.click()]);

        await chooser.setFiles(file);
    }

    await settle(context, target);
};

export const setOnPage = async (context: StepContext, target: WebTarget, field: string, value: string): Promise<void> => {
    const input = await findInput(context, target, field);
    const kind = await kindOf(input);

    if (kind === "select") {
        await input.selectOption({ label: value });
    }
    else if (kind === "check") {
        const checked = parseBoolean(value);

        if (checked === undefined) {
            throw new Error(`"${field}" can only be set to yes or no`);
        }

        await input.setChecked(checked);
    }
    else if (kind === "list") {
        await input.click();
        await (await find(context, target, value, root => [root.getByRole("option", { name: value, exact: true })])).click();
    }
    else {
        await input.fill(value);
        // Canvas apps and validations react when the field is left
        await input.blur();
    }
};

const waitFor = async (context: StepContext, check: () => Promise<string | undefined>): Promise<void> => {
    const end = Date.now() + context.assertTimeout;
    let problem = await check();

    while (problem && Date.now() < end) {
        await sleep(200);
        problem = await check();
    }

    if (problem) {
        throw new StepAssertionError(problem);
    }
};

/** Without this, a page which is still loading would pass as one which does not show something */
export const waitForCustomPage = async (context: StepContext): Promise<void> => {
    try {
        await context.xrm.page.frameLocator(CANVAS_FRAME).locator("[data-control-name]").filter({ visible: true }).first().waitFor({ timeout: context.xrm.settings.timeout });
    }
    catch (e) {
        throw new Error("No custom page is open, or it did not load in time. Start with: Open the custom page \"Name\"", { cause: e });
    }
};

export const expectText = async (context: StepContext, target: WebTarget, text: string, shown: boolean): Promise<void> => {
    if (target === "custom") {
        await waitForCustomPage(context);
    }

    await waitFor(context, async () => {
        // Nothing is shown in a dialog which is not there, but that is not what was meant
        if (target === "dialog" && !await isDialogOpen(context)) {
            return "Expected a dialog to be open, but there is none";
        }

        let unknown = "";
        const counts = await Promise.all((await rootsOf(context, target)).map(root => root.getByText(text).filter({ visible: true }).count().catch((e: Error) => {
            unknown = e.message.split("\n")[0];
            return 0;
        })));

        // A place which could not be looked at must not count as one which does not show the text
        if (unknown && !counts.some(Boolean)) {
            return `It could not be checked whether "${text}" is shown on the ${NAMES[target]}: ${unknown}`;
        }

        return counts.some(Boolean) === shown ? undefined : `Expected "${text}" ${shown ? "" : "not "}to be shown on the ${NAMES[target]}`;
    });
};

export const expectValue = async (context: StepContext, target: WebTarget, field: string, value: string): Promise<void> => {
    const input = await findInput(context, target, field);

    await waitFor(context, async () => {
        const kind = await kindOf(input);
        const actual = kind === "check" ? await input.isChecked()
            : await input.evaluate((e: HTMLSelectElement & HTMLInputElement) => e.tagName === "SELECT" ? e.selectedOptions[0]?.text ?? "" : e.value ?? e.innerText);
        const isEqual = kind === "check" ? actual === parseBoolean(value) : foldText(String(actual).trim()) === foldText(value.trim());

        return isEqual ? undefined : `Expected "${field}" on the ${NAMES[target]} to be "${value}", but it is "${typeof actual === "boolean" ? actual ? "yes" : "no" : actual}"`;
    });
};
