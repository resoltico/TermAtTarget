import path from "node:path";
import { finished } from "node:stream/promises";
import { run } from "node:test";
import { spec } from "node:test/reporters";
import { parseArgs } from "node:util";
import { generatedDirectories } from "../tools/repository.mjs";
import { coveredSourceFiles, selectTests, testInventory } from "../tools/test-inventory.mjs";

const SUITES = new Set(["all", "unit", "coverage", "fuzz"]);
const COVERAGE_PERCENT = 100;
const FUZZ_TIMEOUT_MS = 30_000;
const ENTRY_ARGUMENTS = 2;

function testSelection(argv) {
    const { values, positionals } = parseArgs({
        args: argv,
        allowPositionals: true,
        options: { name: { type: "string" } }
    });
    const [suite, file, ...extra] = positionals;
    const { name } = values;

    if (!SUITES.has(suite) || extra.length > 0 || (suite !== "fuzz" && (file !== undefined || name !== undefined))) {
        throw new Error("Select all, unit, coverage, or fuzz. A fuzz replay takes --name and one property test file.");
    }

    if ((file === undefined) !== (name === undefined) || name === "") {
        throw new Error("Select a fuzz replay by providing both --name and one property test file.");
    }

    if (process.env.TERM_AT_TARGET_FUZZ_PATH !== undefined && suite === "fuzz" && name === undefined) {
        throw new Error("A fuzz replay path requires selecting one property by name and file.");
    }

    return { suite, file, name };
}

function selectedFiles(files, file) {
    if (file === undefined) {
        return files;
    }

    const selected = path.relative(process.cwd(), path.resolve(file)).split(path.sep).join("/");

    if (!files.includes(selected)) {
        throw new Error(`Not a property test file: ${file}`);
    }

    return [selected];
}

const coverage = {
    coverage: true,
    // Match paths relative to the checkout without interpreting its name as
    // glob syntax. Include nested sources even if named like a root output.
    coverageIncludeGlobs: ["?*", "?*/**"],
    coverageExcludeGlobs: ["tests", ...generatedDirectories].map((directory) => `${directory}/**`),
    lineCoverage: COVERAGE_PERCENT,
    branchCoverage: COVERAGE_PERCENT,
    functionCoverage: COVERAGE_PERCENT
};

function testOptions(selection, files) {
    const options = { files, forbidOnly: true, concurrency: true };

    if (selection.suite === "coverage") {
        return { ...options, ...coverage };
    }

    if (selection.suite === "fuzz") {
        return {
            ...options, timeout: FUZZ_TIMEOUT_MS,
            execArgv: ["--require", "./tests/fuzz.cjs"],
            testNamePatterns: selection.name
        };
    }

    return options;
}

function checkTestFile(file, result, replay) {
    if (result === undefined || result.tests === 0 || result.passed === 0) {
        throw new Error(`No passing tests ran in ${file}.`);
    }

    if (result.skipped > 0 || result.todo > 0) {
        throw new Error(`Skipped or todo tests are not allowed in ${file}.`);
    }

    if (replay && result.tests !== 1) {
        throw new Error(`A fuzz replay must select exactly one test in ${file}.`);
    }
}

function checkCoverage(expected, reported) {
    const missing = expected.filter((file) => !reported.has(path.resolve(file)));

    if (missing.length > 0) {
        throw new Error(`Coverage is missing shipped files: ${missing.join(", ")}`);
    }
}

function collectResults(stream) {
    const entries = new Map();
    const covered = new Set();
    stream.on("test:summary", ({ entryFile, counts, success }) => {
        if (entryFile !== undefined) {
            entries.set(entryFile, counts);
        }

        if (!success) {
            process.exitCode = 1;
        }
    });
    stream.on("test:coverage", ({ summary }) => {
        summary.files.forEach((file) => covered.add(file.path));
    });

    return { entries, covered };
}

const selection = testSelection(process.argv.slice(ENTRY_ARGUMENTS));
const inventory = await testInventory(process.cwd());
const files = selectedFiles(selectTests(inventory, selection.suite), selection.file);
const expectedCoverage = selection.suite === "coverage" ? await coveredSourceFiles(process.cwd()) : [];
const stream = run(testOptions(selection, files));
const { entries, covered } = collectResults(stream);
const reporter = stream.compose(spec);
reporter.pipe(process.stdout, { end: false });
await finished(reporter);
files.forEach((file) => checkTestFile(file, entries.get(path.resolve(file)), selection.name !== undefined));
checkCoverage(expectedCoverage, covered);
