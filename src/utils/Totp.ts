import { createHmac } from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * Decodes a base32 (RFC 4648) string, which is the format authenticator secrets are handed out in
 */
export const decodeBase32 = (input: string): Buffer => {
    const clean = input.toUpperCase().replace(/[\s=-]/g, "");
    const bytes: Array<number> = [];

    let bits = 0;
    let value = 0;

    for (const char of clean) {
        const index = BASE32_ALPHABET.indexOf(char);

        if (index < 0) {
            throw new Error("The MFA secret is not valid base32. It may only contain the letters A-Z and the digits 2-7.");
        }

        value = (value << 5) | index;
        bits += 5;

        if (bits >= 8) {
            bits -= 8;
            bytes.push((value >>> bits) & 0xff);
            value &= (1 << bits) - 1;
        }
    }

    return Buffer.from(bytes);
};

export interface TotpOptions {
    /**
     * Number of digits of the generated code
     *
     * @default 6
     */
    digits?: number;

    /**
     * Validity of a code in seconds
     *
     * @default 30
     */
    period?: number;

    /**
     * @default "sha1"
     */
    algorithm?: "sha1" | "sha256" | "sha512";

    /**
     * Point in time to generate the code for, in ms since epoch
     *
     * @default Date.now()
     */
    timestamp?: number;
}

/**
 * Generates a time based one time password (RFC 6238), as shown by authenticator apps.
 *
 * @param secret Base32 encoded secret which you received when registering the authenticator
 * @param options Only needed for non default setups. Microsoft uses the defaults.
 * @returns The current code
 */
export const generateTotp = (secret: string, options: TotpOptions = {}): string => {
    const { digits = 6, period = 30, algorithm = "sha1", timestamp = Date.now() } = options;

    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(timestamp / 1000 / period)));

    const hmac = createHmac(algorithm, decodeBase32(secret)).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;

    return code.toString().padStart(digits, "0");
};

/**
 * Milliseconds until the current TOTP code expires
 */
export const totpRemainingMs = (period = 30, timestamp = Date.now()): number => {
    const periodMs = period * 1000;

    return periodMs - (timestamp % periodMs);
};
