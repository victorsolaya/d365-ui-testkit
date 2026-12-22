import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["test/**/*.test.ts"],
        // Integration tests drive a real browser against the bundled fake UCI
        testTimeout: 60_000,
        hookTimeout: 60_000,
        // One browser per file is plenty, keep CI memory usage predictable
        fileParallelism: false,
        reporters: process.env.CI ? ["default", "junit"] : ["default"],
        outputFile: { junit: "reports/junit_unit.xml" }
    }
});
