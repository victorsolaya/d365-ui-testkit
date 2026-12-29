/**
 * CSS selectors for Microsoft Entra ID sign in pages and the Unified Interface (UCI).
 *
 * Whenever possible this library talks to the Xrm client API instead of the DOM, as the API is far more stable.
 * The selectors below cover the remaining spots where the DOM has to be used. Each one lists the current markup first,
 * followed by fallbacks for older UCI releases, so they keep working across release waves.
 *
 * You can override any of them at runtime, e.g. `D365Selectors.Login.userName = "#myCustomInput"`.
 */
export const D365Selectors = {
    Login: {
        /** Email / UPN input of the Entra ID sign in page */
        userName: ":is(input[name='loginfmt'], input#usernameEntry, #i0116):not([aria-hidden='true'], .moveOffScreen)",
        /** Password input of the Entra ID sign in page. The page which asks for the user has one as well, outside of the screen. */
        password: ":is(input[name='passwd'], [data-testid='passwordEntry'], #i0118):not([aria-hidden='true'], .moveOffScreen)",
        /** Input for the time based one time password (TOTP) */
        otp: "input[name='otc'], #idTxtBx_SAOTCC_OTC",
        /** Marker which is only present on the "Stay signed in?" prompt */
        staySignedInPrompt: "#KmsiDescription, #KmsiCheckboxField, div[data-viewid][data-bind*='kmsi-view'], [data-testid='kmsiVideo']",
        /** "No" on the "Stay signed in?" prompt */
        dontRememberLogin: "#idBtn_Back, button[data-testid='secondaryButton']",
        /** "Yes" on the "Stay signed in?" prompt. Same button is "Next" and "Sign in" on the previous steps */
        submit: "#idSIButton9, button[data-testid='primaryButton'], input[type='submit']",
        /** "Use another account" tile of the account picker */
        otherAccountTile: "#otherTile, #otherTileText",
        /** "Work or school account" tile, shown if the email belongs to a personal account as well */
        workAccountTile: "#aadTile",
        /** Leaves the approval on the phone for the password: the link itself, or the list with all ways to sign in and its entry */
        usePassword: "#idA_PWD_SwitchToPassword, [data-value='Password'], [data-test-cred-id='password' i], a:text-matches('(use|usar|utilizar).*(password|contraseña)', 'i'), [role='button']:text-matches('(use|usar|utilizar).*(password|contraseña)', 'i')",
        otherWays: "#idA_PWD_SwitchToCredPicker",
        /** Number which has to be entered on the phone */
        approvalNumber: "#idRichContext_DisplaySign, #displaySign",
        /** Link for choosing a different MFA method when a push notification is the default */
        mfaOtherWay: "#signInAnotherWay",
        /** MFA method tile for entering a code of an authenticator app */
        mfaUseOtp: "div[data-value='PhoneAppOTP']",
        /** Error messages on the sign in page. If one of those is shown, logging in is aborted without retrying */
        error: "#usernameError, #passwordError, #idSpan_SAOTCC_Error_OTC, #errorText"
    },
    /** Button of the banner "Some components of this app require you to sign in". The id has a guid in between, and other notifications with a button have it as well. */
    SignInBanner: {
        button: "button[id^='formnotification_'][id$='button0']"
    },
    PopUp: {
        /** Hints on new features which point to something. They may have a button with a text ("Got it") besides the icon for closing. */
        bubble: ".ms-TeachingBubble-content, .fui-TeachingPopoverSurface",
        /** Other messages of Microsoft. Their button has an icon only. */
        hint: "[id^='dialogView']:not(:has([data-id*='errorDialog'], [id*='errorDialog']), [data-id*='errorDialog'] *)",
        cancel: "#cancelButton, button[data-id='cancelButton']",
        confirm: "#confirmButton, button[data-id='confirmButton']",
        ok: "#okButton, button[data-id='okButton'], button[data-id*='ok_id'], button[data-id='errorOkButton']",
        /** Any open UCI dialog. Quick create forms and hints on new features ("Check out the new org chart") have the role as well, but are none. */
        container: ":is(div[role='dialog'], div[role='alertdialog'], section[role='dialog']):not(.ms-TeachingBubble-content, .fui-TeachingPopoverSurface, [data-id*='quickCreateRoot'], :has([data-id*='quickCreateRoot']))",
        /** Text of a confirm / alert dialog */
        text: "[data-id='dialogMessageText'], #dialogMessageText, [id^='dialogMessageText'], [data-id*='errorDialog_subtitle']",
        title: "[data-id='dialogTitleText'], #dialogTitleText, [id^='dialogTitleText']"
    },
    /** Dialog which reports errors of plugins and the like, e.g. "Business Process Error" */
    ErrorDialog: {
        container: "[data-id='errorDialogdialog']",
        text: "[data-id*='errorDialog_subtitle']",
        ok: "button[data-id='errorOkButton']"
    },
    DuplicateDetection: {
        ignore: "button[data-id*='ignore_save']",
        abort: "button[data-id*='close_dialog']"
    },
    SetStateDialog: {
        ok: "button[data-id*='ok_id']",
        cancel: "button[data-id*='cancel_id']"
    },
    QuickCreate: {
        root: "section[data-id*='quickCreateRoot']",
        cancel: "button[data-id='quickCreateCancelBtn']"
    },
    CommandBar: {
        /** Command bar of the header, which is there on every page. It has a "New" button of its own. */
        global: "[data-lp-id^='commandbar-Global']",
        /** More commands ("...") button of a command bar */
        overflowButton: "button[data-id*='OverflowButton']",
        /** Fly out which contains the commands that did not fit into the command bar */
        overflowFlyout: "#__flyoutRootNode, ul[data-id*='OverflowFlyout'], div[data-id*='flyoutRootNode']",
        delete: "button[data-id*='Mscrm.Form.'][data-id$='.Delete'], li[id*='DeletePrimaryRecord'], button[data-id*='DeletePrimaryRecord']",
        deactivate: "button[data-id*='Mscrm.Form.'][data-id$='.Deactivate'], li[id*='Mscrm.Form.Deactivate'], button[data-id*='Mscrm.Form.Deactivate']",
        activate: "button[data-id*='Mscrm.Form.'][data-id$='.Activate'], li[id*='Mscrm.Form.Activate'], button[data-id*='Mscrm.Form.Activate']"
    },
    Grid: {
        /**
         * Row of the Power Apps grid control (AG Grid) by zero based row-index. This is the default grid since 2022.
         */
        DataRowWithIndex: "div.ag-center-cols-container div[role='row'][row-index='{0}']",
        /** Check box for selecting a row of the Power Apps grid control */
        DataRowCheckBox: "div[role='checkbox'], input[type='checkbox'], div.ms-Checkbox",
        /**
         * Row of the legacy read-only grid. Index starts at 2, as 1 is the header row.
         */
        DataRowWithIndexCheckBox: "div[wj-part='root'] > div[wj-part='cells'] > div.wj-row[aria-rowindex='{0}'] > div.wj-cell.data-selectable"
    }
};
