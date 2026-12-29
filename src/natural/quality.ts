import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import type * as playwright from "playwright";

const LEVELS = ["minor", "moderate", "serious", "critical"];

/** The form or, if none is open, the whole page */
export const formLocator = (page: playwright.Page): playwright.Locator => page.locator("[data-id='editFormRoot']").first();

/**
 * Looks for accessibility problems with axe
 *
 * @param level Least impact which counts: minor, moderate, serious or critical
 * @returns One line per rule which is violated
 */
export const findAccessibilityViolations = async (page: playwright.Page, scope: "form" | "page", level: string): Promise<Array<string>> => {
    let source: string;

    try {
        // Node does not recognize the named exports of this CommonJS module
        source = (await import("axe-core")).default.source;
    }
    catch (e) {
        throw new Error("Checking the accessibility needs axe, which is an optional dependency. Install it with: npm install --save-dev axe-core", { cause: e });
    }

    if (scope === "form" && !await formLocator(page).count()) {
        throw new Error("No form is open. Use \"The page has no accessibility violations\" for other pages");
    }

    // Evaluated instead of added as script, which the content security policy of D365 would refuse
    await page.evaluate(source);

    const violations = await page.evaluate(async selector => {
        const { violations } = await (window as any).axe.run(selector, { resultTypes: ["violations"] });

        return (violations as Array<any>).map(v => ({ id: v.id as string, impact: v.impact as string, help: v.help as string, targets: (v.nodes as Array<any>).map(n => `${n.target.join(" ")}`) }));
    }, scope === "form" ? "[data-id='editFormRoot']" : "body");

    return violations.filter(v => LEVELS.indexOf(v.impact) >= LEVELS.indexOf(level))
        .map(v => `${v.id} (${v.impact}, ${v.targets.length}x): ${v.help}, e.g. ${v.targets[0]}`);
};

export interface ComparisonResult {
    /** Share of the pixels which differ, from 0 to 1 */
    difference: number;
    /** Both images side by side in one: what differs is red */
    diff: Buffer;
}

/**
 * Compares two PNG images. The browser decodes them, so no further package is needed.
 */
export const compareImages = async (context: playwright.BrowserContext, expected: Buffer, actual: Buffer): Promise<ComparisonResult> => {
    const page = await context.newPage();

    try {
        const { difference, diff } = await page.evaluate(async images => {
            const [a, b] = await Promise.all(images.map(async data => {
                const image = new Image();

                image.src = `data:image/png;base64,${data}`;
                await image.decode();

                return image;
            }));
            const [width, height] = [Math.max(a.width, b.width), Math.max(a.height, b.height)];
            const pixels = (image?: HTMLImageElement) => {
                const canvas = Object.assign(document.createElement("canvas"), { width, height });
                const context = canvas.getContext("2d")!;

                if (image) { context.drawImage(image, 0, 0); }

                return { canvas, context, data: context.getImageData(0, 0, width, height) };
            };
            const [left, right, result] = [pixels(a), pixels(b), pixels()];
            let count = 0;

            for (let i = 0; i < left.data.data.length; i += 4) {
                const delta = [0, 1, 2, 3].reduce((sum, c) => sum + Math.abs(left.data.data[i + c] - right.data.data[i + c]), 0);
                const gray = 200 + right.data.data[i] / 5;

                // Antialiasing changes colors a little
                if (delta > 60) { count++; }

                result.data.data.set(delta > 60 ? [255, 0, 0, 255] : [gray, gray, gray, 255], i);
            }

            result.context.putImageData(result.data, 0, 0);

            return { difference: count / (width * height), diff: result.canvas.toDataURL("image/png").split(",")[1] };
        }, [expected.toString("base64"), actual.toString("base64")]);

        return { difference, diff: Buffer.from(diff, "base64") };
    }
    finally {
        await page.close();
    }
};

/**
 * Compares the form or the page with the picture which was taken before
 *
 * @returns What is wrong, undefined if both look the same
 */
export const compareWithBaseline = async (page: playwright.Page, scope: "form" | "page", name: string, options: { baselineDir: string; artifactsDir?: string; update?: boolean; tolerance: number }): Promise<string | undefined> => {
    const file = path.join(options.baselineDir, `${name}.png`);

    // A blinking cursor would be a difference
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    const actual = await (scope === "form" ? formLocator(page) : page).screenshot({ animations: "disabled", caret: "hide" });
    const isNew = !existsSync(file);

    if (isNew || options.update) {
        await mkdir(options.baselineDir, { recursive: true });
        await writeFile(file, actual);

        return isNew && !options.update ? `There was no picture to compare with. It was taken now: ${file}. Check it and run the scenario again` : undefined;
    }

    const { difference, diff } = await compareImages(page.context(), await readFile(file), actual);

    if (difference <= options.tolerance) {
        return undefined;
    }

    let details = "";

    if (options.artifactsDir) {
        const base = path.join(options.artifactsDir, name);

        await mkdir(options.artifactsDir, { recursive: true });
        await Promise.all([writeFile(`${base}-actual.png`, actual), writeFile(`${base}-diff.png`, diff)]);
        details = ` See ${base}-diff.png.`;
    }

    return `Expected the ${scope} to look like ${file}, but ${(difference * 100).toFixed(2)}% of it differ.${details} If the change is intended, accept the new look: run with --update-screenshots`;
};
