import { mutationTargets, selectTests, testInventory } from "./tools/test-inventory.mjs";

const SCORE = 100;
const TIMEOUT_MS = 20_000;

export default {
    packageManager: "npm",
    testRunner: "tap",
    coverageAnalysis: "perTest",
    // Release outputs do not run in the sandbox. Stryker excludes its own
    // sandbox and reports.
    ignorePatterns: ["/artifacts", "/dist", ".DS_Store"],
    mutate: await mutationTargets(),
    reporters: ["html", "json", "clear-text", "progress"],
    htmlReporter: { fileName: "reports/mutation/index.html" },
    jsonReporter: { fileName: "reports/mutation/report.json" },
    clearTextReporter: { maxTestsToLog: 0 },
    incremental: false,
    thresholds: { high: SCORE, low: SCORE, break: SCORE },
    tempDirName: ".stryker-tmp",
    timeoutMS: TIMEOUT_MS,
    tap: {
        // A single Node process per file lets the TAP runner see instrumentation
        // events from the test, including failures at import time.
        nodeArgs: [
            "-r", "./tests/unit/fast-check-mutation.cjs",
            "--test", "--test-isolation=none", "--test-forbid-only", "--test-reporter=tap"
        ],
        testFiles: selectTests(await testInventory(), "unit")
    }
};
