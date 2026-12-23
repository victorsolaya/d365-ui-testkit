import type { Locator } from "playwright";
import type { XrmUiTest } from "../xrm/XrmUITest";

/**
 * How a control with markup of its own is used, e.g. a PCF control
 */
export interface CustomControl {
    /** Enters a value like a user would do it. The locator is the area of the control on the form. */
    set?: (control: Locator, value: string, xrm: XrmUiTest) => Promise<void>;
    /** Reads the value which is shown. Checks compare it with the value of the sentence. */
    get?: (control: Locator, xrm: XrmUiTest) => Promise<unknown>;
}

const controls = new Map<string, CustomControl>();

/**
 * Teaches the sentences how to set and read a control which does not take its value from the column it is bound to.
 * Not needed for most PCF controls, as setting the column updates them as well.
 *
 * @param name Logical name of the column which the control is bound to
 * @example
 * defineControl("new_rating", {
 *     set: (control, value) => control.getByRole("radio", { name: value }).click(),
 *     get: control => control.locator("[aria-checked='true']").getAttribute("aria-label")
 * });
 */
export const defineControl = (name: string, control: CustomControl): void => {
    controls.set(name, control);
};

export const customControlOf = (name: string): CustomControl | undefined => controls.get(name);

/** Area of a control on the form */
export const controlLocator = (xrm: XrmUiTest, name: string): Locator => xrm.page.locator(`[data-id='${name}-FieldSectionItemContainer'], [data-id='${name}.fieldControl_container'], [data-control-name='${name}']`).first();
