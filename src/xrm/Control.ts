import { RethrownError } from "../utils/RethrownError";
import { EnsureXrmGetter, XrmModule } from "./Global";

/**
 * State of a control
 */
export interface ControlState {
    /**
     * Whether the control is currently visible
     */
    isVisible: boolean;

    /**
     * Whether the control is currently disabled
     */
    isDisabled: boolean;

    /**
     * Label of the control as shown on the form
     */
    label?: string;
}

/**
 * Module for interacting with D365 Controls
 */
export class Control extends XrmModule {
    /**
     * Gets the state of the specified control
     *
     * @param controlName Name of the control to retrieve
     * @returns Promise which fulfills with the current control state
     */
    get = async (controlName: string): Promise<ControlState> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate((controlName: string) => {
                const xrm = window.oss_FindXrm();
                const control = xrm.Page.getControl(controlName) as any;

                if (!control) {
                    throw new Error(`Control '${controlName}' was not found on the form`);
                }

                const section = typeof control.getParent === "function" ? control.getParent() : undefined;
                const tab = section && typeof section.getParent === "function" ? section.getParent() : undefined;

                return {
                    isVisible: !!control.getVisible() && (!section || !!section.getVisible()) && (!tab || !!tab.getVisible()),
                    isDisabled: typeof control.getDisabled === "function" ? !!control.getDisabled() : false,
                    label: typeof control.getLabel === "function" ? control.getLabel() as string : undefined
                };
            }, controlName);
        }
        catch (e) {
            throw new RethrownError(`Error when getting state of control '${controlName}'`, e);
        }
    };

    /**
     * Gets the options of the specified option set control
     *
     * @param controlName Name of the control to retrieve
     * @returns Promise which fulfills with the control's options
     */
    getOptions = async (controlName: string): Promise<Array<Xrm.OptionSetValue>> => {
        try {
            await EnsureXrmGetter(this._page);

            return await this._page.evaluate((controlName: string) => {
                const xrm = window.oss_FindXrm();
                const control = xrm.Page.getControl(controlName) as any;

                if (!control) {
                    throw new Error(`Control '${controlName}' was not found on the form`);
                }

                return (control.getOptions() as Array<any>).map(o => ({ text: `${o.text}`, value: Number(o.value) }));
            }, controlName);
        }
        catch (e) {
            throw new RethrownError(`Error when getting options of control '${controlName}'`, e);
        }
    };
}
