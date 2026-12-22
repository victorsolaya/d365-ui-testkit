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
        userName: "input[name='loginfmt'], input#usernameEntry, #i0116",
        /** Password input of the Entra ID sign in page */
        password: "input[name='passwd'], [data-testid='passwordEntry'], #i0118",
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
        /** Link for choosing a different MFA method when a push notification is the default */
        mfaOtherWay: "#signInAnotherWay",
        /** MFA method tile for entering a code of an authenticator app */
        mfaUseOtp: "div[data-value='PhoneAppOTP']",
        /** Error messages on the sign in page. If one of those is shown, logging in is aborted without retrying */
        error: "#usernameError, #passwordError, #idSpan_SAOTCC_Error_OTC, #errorText"
    },
    PopUp: {
        cancel: "#cancelButton, button[data-id='cancelButton']",
        confirm: "#confirmButton, button[data-id='confirmButton']",
        ok: "#okButton, button[data-id='okButton'], button[data-id*='ok_id']",
        /** Any open UCI dialog */
        container: "div[role='dialog'], div[role='alertdialog'], section[role='dialog']",
        /** Text of a confirm / alert dialog */
        text: "[data-id='dialogMessageText'], #dialogMessageText, [id^='dialogMessageText']",
        title: "[data-id='dialogTitleText'], #dialogTitleText, [id^='dialogTitleText']"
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
        /** Notification which is shown once a quick create record has been saved. Its id contains the id of the new record */
        savedNotification: "div[id^=quickcreate_]"
    },
    CommandBar: {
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
