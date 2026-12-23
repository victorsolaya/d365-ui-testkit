import type * as playwright from "playwright";
import { sleep } from "../domain/SharedLogic";
import { PortalUiTest } from "../portal/PortalUITest";
import { foldText, portalVariable, suggest } from "../utils/Text";
import { StepAssertionError, StepContext } from "./types";
import { parseBoolean } from "./values";

/** Websites (Power Pages) are open in a browser context of their own, custom pages and canvas apps live in a frame of D365 */
export type WebTarget = "website" | "custom";

type Root = Pick<playwright.Page, "locator" | "getByRole" | "getByLabel" | "getByText" | "getByPlaceholder">;

const CANVAS_FRAME = "iframe[name='fullscreen-app-host']";
const INPUTS = "input, textarea, select, [role='combobox'], [role='switch'], [contenteditable='true']";
const NAMES: Record<WebTarget, string> = { website: "website", custom: "custom page" };

const rootOf = (context: StepContext, target: WebTarget): Root => {
    if (target === "custom") {
        return context.xrm.page.frameLocator(CANVAS_FRAME);
    }

    if (!context.website.page) {
        throw new Error("No website is open yet. Start with: Open the website");
    }

    return context.website.page;
};

const css = (text: string) => text.replace(/["\\]/g, "\\$&");
const control = (root: Root, name: string) => root.locator(`[data-control-name="${css(name)}"]`);

/** Tries the most exact way of finding something first, again and again until the time is over */
const find = async (context: StepContext, target: WebTarget, name: string, candidates: (root: Root) => Array<playwright.Locator>): Promise<playwright.Locator> => {
    const root = rootOf(context, target);
    const end = Date.now() + context.xrm.settings.timeout / 2;

    do {
        for (const candidate of candidates(root)) {
            const visible = candidate.filter({ visible: true }).first();

            if (await visible.count()) {
                return visible;
            }
        }

        await sleep(200);
    } while (Date.now() < end);

    const names = await root.locator(`button, a, [role='button'], [data-control-name], ${INPUTS}`).evaluateAll(elements => elements
        .filter(e => e.getClientRects().length)
        .flatMap(e => [e.getAttribute("aria-label"), (e as HTMLInputElement).labels?.[0]?.innerText, e.getAttribute("data-control-name"), e.children.length ? undefined : (e as HTMLElement).innerText])
        .map(text => text?.trim().split("\n")[0]).filter((text): text is string => !!text)).catch(() => []);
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
    await context.website.page?.waitForLoadState("load");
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

    const matches = rootOf(context, target).getByText(text).filter({ visible: true });

    await waitFor(context, async () => !!await matches.count() === shown ? undefined : `Expected "${text}" ${shown ? "" : "not "}to be shown on the ${NAMES[target]}`);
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
