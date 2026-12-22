import type * as playwright from "playwright";

export const isPageElement = (value: any): value is playwright.ElementHandle<SVGElement | HTMLElement> => {
    return !!value && typeof (value as playwright.ElementHandle<SVGElement | HTMLElement>).click === "function";
};

export const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Builds the selector for a grid row, replacing the index placeholder
 */
export const formatSelector = (selector: string, ...values: Array<string | number>): string => {
    return values.reduce<string>((all, value, index) => all.replaceAll(`{${index}}`, `${value}`), selector);
};

/**
 * Escapes a value for usage inside a quoted CSS attribute selector
 */
export const cssEscapeValue = (value: string): string => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
