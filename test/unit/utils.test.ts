import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { RethrownError, TestUtils, generateTotp } from "../../src";
import { decodeBase32 } from "../../src/utils/Totp";
import { foldKeepLength, foldLabel, foldText, isGuid, similarity, suggest } from "../../src/utils/Text";

describe("TOTP", () => {
    // Test vectors of RFC 6238, appendix B. The ASCII secret "12345678901234567890" in base32:
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    test.each([
        [59, "94287082"],
        [1111111109, "07081804"],
        [1111111111, "14050471"],
        [1234567890, "89005924"],
        [2000000000, "69279037"],
        [20000000000, "65353130"]
    ])("matches the RFC 6238 vector for t=%i", (seconds, expected) => {
        expect(generateTotp(secret, { digits: 8, timestamp: seconds * 1000 })).toBe(expected);
    });

    test("generates 6 digits by default and keeps leading zeros", () => {
        expect(generateTotp(secret, { timestamp: 59_000 })).toBe("287082");
        expect(generateTotp(secret, { timestamp: 1111111109_000 })).toBe("081804");
    });

    test("accepts secrets with spaces, lower case and padding", () => {
        expect(generateTotp("gezd gnbv gy3t qojq gezd gnbv gy3t qojq====", { timestamp: 59_000 })).toBe("287082");
        expect(TestUtils.generateOtp(secret, { timestamp: 59_000 })).toBe("287082");
    });

    test("decodes base32", () => {
        expect(decodeBase32("MZXW6YTBOI======").toString()).toBe("foobar");
        expect(() => decodeBase32("not-valid-1")).toThrow(/base32/);
    });
});

describe("Text helpers", () => {
    test("folds case and diacritics without changing the length", () => {
        expect(foldKeepLength("Límite de CRÉDITO ñ")).toBe("limite de credito n");
        expect(foldKeepLength("Straße İ").length).toBe("Straße İ".length);
        expect(foldText("  Nombre   de\tcuenta ")).toBe("nombre de cuenta");
        expect(foldLabel("Account Name: *")).toBe("account name");
    });

    test("suggests similar candidates", () => {
        expect(suggest("Nombre cuenta", ["Nombre de cuenta", "Teléfono principal", "Sitio web"])).toEqual(["Nombre de cuenta"]);
        expect(suggest("acount name", ["Account Name", "Main Phone"])[0]).toBe("Account Name");
        expect(suggest("zzz", ["Account Name"])).toEqual([]);
        expect(similarity("Guardar", "guardar")).toBe(1);
    });

    test("recognizes guids", () => {
        expect(isGuid("{A0000000-0000-4000-8000-000000000001}")).toBe(true);
        expect(isGuid("a0000000-0000-4000-8000-000000000001")).toBe(true);
        expect(isGuid("account")).toBe(false);
    });
});

describe("RethrownError", () => {
    test("keeps message, cause and stack of the original error", () => {
        const original = new Error("Attribute not found");
        const error = new RethrownError("Error when setting value of attribute 'name'", original);

        expect(error.message).toBe("Error when setting value of attribute 'name': Attribute not found");
        expect(error.cause).toBe(original);
        expect(error.stack).toContain("Caused by:");
        expect(error).toBeInstanceOf(Error);
    });

    test("handles the plain objects which Xrm rejects with, strings and nothing at all", () => {
        expect(new RethrownError("Saving failed", { title: "Business Process Error", message: "Name is required" }).message).toBe("Saving failed: Business Process Error - Name is required");
        expect(new RethrownError("Saving failed", "plain text").message).toBe("Saving failed: plain text");
        expect(new RethrownError("Saving failed").message).toBe("Saving failed");
    });
});

describe("TestUtils", () => {
    let folder: string;

    beforeEach(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), "d365-ui-testkit-")); });
    afterEach(() => { fs.rmSync(folder, { recursive: true, force: true }); });

    test("clearFiles only removes matching files and creates missing folders", async () => {
        fs.writeFileSync(path.join(folder, "a.pdf"), "");
        fs.writeFileSync(path.join(folder, "b.png"), "");

        await TestUtils.clearFiles(folder, [".pdf"]);
        expect(fs.readdirSync(folder)).toEqual(["b.png"]);

        const nested = path.join(folder, "deep", "er");
        await TestUtils.clearFiles(nested, undefined, true);
        expect(fs.existsSync(nested)).toBe(true);

        // A missing folder is nothing to clean, it must not fail
        await expect(TestUtils.clearFiles(path.join(folder, "missing"))).resolves.toBeUndefined();
    });

    test("checkForFile finds files and gives up after the configured tries", async () => {
        fs.writeFileSync(path.join(folder, "report.pdf"), "");

        await expect(TestUtils.checkForFile(undefined, folder, [".pdf"])).resolves.toBe(true);
        await expect(TestUtils.checkForFile(undefined, folder, [".xlsx"], 10, 2)).rejects.toThrow(/Tried 2 times/);
    });

    test("takeScreenShotOnFailure rethrows the original error, even without a page", async () => {
        const wrapped = TestUtils.takeScreenShotOnFailure(() => undefined, path.join(folder, "nested", "error.png"), () => { throw new Error("test failed"); });

        await expect(wrapped()).rejects.toThrow("test failed");
    });
});
