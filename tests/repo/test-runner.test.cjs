"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdir, mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const RUNNER = path.resolve(__dirname, "../run.mjs");
const PROPERTY = "tests/unit/example-properties.test.cjs";
const UNIT = "tests/unit/example.test.cjs";
const REPO = "tests/repo/example.test.cjs";
const PREFIX = 'const test = require("node:test");\n';
const PASS = 'test("exercises a real assertion", () => require("node:assert/strict").ok(true));\n';
const PASSING_FILE = PREFIX + PASS;

async function fixtureFile(base, [file, contents]) {
    const destination = path.join(base, file);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, contents);
}

async function fixture(context, files) {
    const base = await mkdtemp(path.join(tmpdir(), "term-at-target-test-gate-[checkout]-"));
    context.after(() => rm(base, { recursive: true, force: true }));
    await Promise.all(Object.entries(files).map((entry) => fixtureFile(base, entry)));
    await mkdir(path.join(base, "tests"), { recursive: true });
    return base;
}

function runGate(base, args, env = process.env) {
    const childEnv = { ...env };
    delete childEnv.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, [RUNNER, ...args], { cwd: base, env: childEnv, encoding: "utf8" });
    assert.equal(result.error, undefined);
    return result;
}

function rejects(base, args, message, env) {
    const { status, stderr, stdout } = runGate(base, args, env);
    assert.equal(status, 1, stderr + stdout);
    assert.match(stderr + stdout, message);
}

test("the test gate rejects unmatched suites and files outside the portable suites", async (context) => {
    const empty = await fixture(context, {});
    rejects(empty, ["unit"], /No unit test files found/u);
    rejects(empty, ["fuzz"], /No fuzz test files found/u);
    rejects(empty, ["unknown"], /Select all, unit, coverage, or fuzz/u);

    const misplaced = await fixture(context, { "tests/unknown.test.mjs": "" });
    rejects(misplaced, ["unit"], /outside tests\/unit or tests\/repo/u);
});

test("the file census rejects an empty unit file even when another file runs a real test", async (context) => {
    const base = await fixture(context, {
        [UNIT]: PASSING_FILE,
        "tests/unit/empty.test.cjs": ""
    });

    rejects(base, ["unit"], /No passing tests ran in tests\/unit\/empty\.test\.cjs/u);
});

test("a failed assertion remains red when the file also has a passing test", async (context) => {
    const base = await fixture(context, {
        [UNIT]: `${PASSING_FILE}test("fails", () => { throw new Error("test probe failure"); });\n`
    });

    rejects(base, ["unit"], /test probe failure/u);
});

test("skip, todo and only cannot turn an incomplete suite green", async (context) => {
    const disabled = await fixture(context, {
        [UNIT]: `${PASSING_FILE}test.skip("skipped", () => {});\ntest.todo("todo");\n`
    });
    rejects(disabled, ["unit"], /Skipped or todo tests/u);

    const focused = await fixture(context, {
        [UNIT]: `${PASSING_FILE}test.only("focused", () => {});\n`
    });
    rejects(focused, ["unit"], /only.*forbidden|forbid.only|only.*not allowed/iu);
});

test("fuzz replay requires a property test file, one matching test, and both selectors", async (context) => {
    const base = await fixture(context, {
        [PROPERTY]: `${PASSING_FILE}test("exercises a second case", () => {});\n`,
        [UNIT]: PASSING_FILE,
        "tests/fuzz.cjs": ""
    });

    rejects(base, ["fuzz", "--name", "unknown", PROPERTY], /No passing tests ran/u);
    rejects(base, ["fuzz", "--name", "exercises", PROPERTY], /exactly one test/u);
    rejects(base, ["fuzz", "--name", "unknown", UNIT], /Not a property test file/u);
    rejects(base, ["fuzz", "--name", "unknown"], /both --name and one property test file/u);
    rejects(base, ["fuzz"], /path requires selecting one property/u, { ...process.env, TERM_AT_TARGET_FUZZ_PATH: "0" });
    assert.equal(runGate(base, ["fuzz", "--name", "a real assertion", PROPERTY]).status, 0);
});

test("an ordinary test file cannot omit its properties from fuzzing", async (context) => {
    const cases = [
        [UNIT, 'const fc = require("fast-check");\n'],
        ["tests/unit/example.test.mjs", 'import fc from "fast-check";\n'],
        [UNIT, 'void import("fast-check");\n']
    ];

    await Promise.all(cases.map(async ([file, content]) => {
        const base = await fixture(context, { [file]: content });
        rejects(base, ["fuzz"], /Fast-check tests belong in tests\/unit/u);
    }));
});

test("coverage requires every shipped module in the actual Node coverage report", async (context) => {
    const base = await fixture(context, {
        [UNIT]: `${PASSING_FILE}require("../../src/loaded.js");\n`,
        [REPO]: PASSING_FILE,
        "src/loaded.js": "module.exports = true;\n"
    });
    const successful = runGate(base, ["coverage"]);
    assert.equal(successful.status, 0, successful.stderr + successful.stdout);

    await fixtureFile(base, ["src/missed.js", "module.exports = true;\n"]);
    rejects(base, ["coverage"], /Coverage is missing shipped files: src\/missed\.js/u);
});
