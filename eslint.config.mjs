import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
    {
        ignores: ["dist/**", "docs/**", "reports/**", "node_modules/**", "fake-uci/**", "vscode/**", "desktop/**", "ui/**", "examples/playwright/test-results/**", "examples/playwright/playwright-report/**"]
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ["src/**/*.ts", "test/**/*.ts", "examples/**/*.ts"],
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname
            }
        },
        rules: {
            // The classic bug of this code base: `return promise` inside try/catch never reaches the catch block
            "@typescript-eslint/return-await": ["error", "in-try-catch"],
            "@typescript-eslint/no-floating-promises": "error",
            "@typescript-eslint/no-misused-promises": "error",
            "@typescript-eslint/await-thenable": "error",
            // Xrm objects living in the browser are largely untyped once they cross page.evaluate
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
            "quotes": ["error", "double", { avoidEscape: true }],
            "semi": ["error", "always"],
            "prefer-const": "error",
            "no-var": "error",
            "eqeqeq": ["error", "always", { null: "ignore" }]
        }
    },
    {
        files: ["**/*.mjs", "**/*.js"],
        languageOptions: {
            globals: { process: "readonly", console: "readonly" }
        }
    }
);
