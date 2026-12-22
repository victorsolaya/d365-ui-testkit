import * as path from "node:path";
import { defineScenarios } from "d365-ui-testkit/playwright";

// Every scenario of every *.d365.md file in the folder becomes a Playwright test, every sentence a step of its report.
// Tags work as usual: npx playwright test --grep @smoke
defineScenarios(path.join(__dirname, "..", "..", "scenarios", "en"));
