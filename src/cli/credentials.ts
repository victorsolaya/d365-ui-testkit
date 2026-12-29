import { spawn } from "node:child_process";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import * as path from "node:path";
import type { ResolvedConfig } from "./config";

export interface Credentials {
    userName: string;
    password: string;
    /** Key of an authenticator app, for typing its codes */
    mfaSecret?: string;
}

type Environment = Pick<ResolvedConfig, "session" | "url">;

/** They belong to one address, so they are never typed for another one, whatever the configuration says about the session */
const fileOf = ({ session, url }: Environment) => path.join(path.dirname(session), `${url && URL.canParse(url) ? new URL(url).hostname : "none"}.credentials`);

interface Stored {
    userName: string;
    secret: string;
    /** The sign in page did not accept them. Trying again could lock the account. */
    refused?: boolean;
}

const read = async (config: Environment): Promise<Stored | undefined> => {
    try {
        return JSON.parse(await readFile(fileOf(config), "utf8")) as Stored;
    }
    catch {
        // Nothing was saved, or the file is damaged, which entering them again repairs
        return undefined;
    }
};

/** Goes to another file first, so that a computer which is switched off does not leave half of it */
const write = async (config: Environment, stored: Stored) => {
    const file = fileOf(config);

    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.new`, JSON.stringify(stored), "utf8");
    await rename(`${file}.new`, file);
};

/** Windows encrypts for the user who is signed in, so the file is of no use for others or on another computer */
const protect = (action: "Protect" | "Unprotect", data: string) => new Promise<string>((resolve, reject) => {
    // What is secret goes through the standard input, as arguments can be seen by other programs
    const script = `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${action}([Convert]::FromBase64String([Console]::In.ReadToEnd()), $null, 'CurrentUser'))`;
    const child = spawn(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";

    child.stdout.setEncoding("utf8").on("data", (text: string) => { out += text; });
    child.stdin.on("error", () => undefined);
    child.once("error", reject);
    child.once("close", code => code || !out.trim() ? reject(new Error("Windows could not read the saved password. Enter it again.")) : resolve(out.trim()));
    child.stdin.end(data);
});

export const canSaveCredentials = process.platform === "win32";

export const saveCredentials = async (config: Environment, { userName, ...secrets }: Credentials): Promise<void> => {
    if (!canSaveCredentials) {
        throw new Error("Passwords can only be saved encrypted on Windows. Set D365_UI_TEST_USERNAME and D365_UI_TEST_PASSWORD in the .env file instead.");
    }

    const secret = await protect("Protect", Buffer.from(JSON.stringify(secrets)).toString("base64"));

    await write(config, { userName, secret });
};

export const deleteCredentials = (config: Environment): Promise<void> => rm(fileOf(config), { force: true });

/** Whether there are credentials which may still be right */
export const hasCredentials = async (config: Environment): Promise<boolean> => {
    const stored = await read(config);

    return !!stored && !stored.refused;
};

/** Whether the sign in page did not accept them */
export const isRefused = async (config: Environment): Promise<boolean> => !!(await read(config))?.refused;

/** Keeps them from being used until they are entered again */
export const refuseCredentials = async (config: Environment): Promise<void> => {
    const stored = await read(config);

    if (stored) {
        await write(config, { ...stored, refused: true });
    }
};

/** Name of the user whose password is saved, without reading the password */
export const savedUser = async (config: Environment): Promise<string | undefined> => (await read(config))?.userName;

/** The saved credentials as environment variables, which is the only way they are passed on */
export const credentialsAsEnv = async (config: Environment): Promise<NodeJS.ProcessEnv> => {
    const stored = await read(config);

    if (!stored || stored.refused) {
        return {};
    }

    const { userName, secret } = stored;
    const { password, mfaSecret } = JSON.parse(Buffer.from(await protect("Unprotect", secret), "base64").toString("utf8")) as Omit<Credentials, "userName">;

    return { D365_UI_TEST_USERNAME: userName, D365_UI_TEST_PASSWORD: password, ...(mfaSecret ? { D365_UI_TEST_MFA_SECRET: mfaSecret } : {}) };
};
