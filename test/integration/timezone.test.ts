import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { expect, test } from "vitest";
import { DEFAULT_CONFIG } from "../../src/cli/config";
import { openSession } from "../../src/cli/session";
import { headless } from "../helpers";

const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

test("uses the configured time zone for dates, the browser and further users", async () => {
    const before = process.env.TZ;
    const directory = await mkdtemp(path.join(tmpdir(), "d365-timezone-"));

    try {
        await expect(openSession({ ...DEFAULT_CONFIG, timezone: "Lima" }, { fake: true })).rejects.toThrow(/time zone "Lima" is not known/);

        const { xrm, close } = await openSession({ ...DEFAULT_CONFIG, headless, timezone: "America/Lima" }, { fake: true });

        try {
            expect(new Date(2026, 0, 1).toISOString()).toBe("2026-01-01T05:00:00.000Z");
            expect(await xrm.page.evaluate(browserTimezone)).toBe("America/Lima");

            const file = path.join(directory, "manager.json");

            await xrm.saveSession(file);
            // The time zone comes from the first user, not from the environment
            process.env.TZ = "Asia/Tokyo";
            await xrm.useSession(file);
            expect(await xrm.page.evaluate(browserTimezone)).toBe("America/Lima");
        }
        finally {
            await close();
        }
    }
    finally {
        if (before === undefined) {
            delete process.env.TZ;
        }
        else {
            process.env.TZ = before;
        }

        await rm(directory, { recursive: true, force: true });
    }
});
