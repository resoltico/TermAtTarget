"use strict";

const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "../..");
const load = () => import("../../tests/integration/native-inputs.mjs");

test("the native entry point rejects a mistyped mode before running a suite", () => {
    const result = spawnSync(process.execPath, ["tests/integration/macos.mjs", "--dialgos"], { cwd: root, encoding: "utf8" });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Unknown option '--dialgos'/u);
});

test("the dialog verifier rejects missing, extra and incorrect results", async () => {
    const { checkDialogs } = await import("../../tests/integration/dialog-check.mjs");
    const questions = { start: "invalidAnswer", folder: "invalidAnswer", link: "invalidAnswer", group: "invalidAnswer" };
    const expected = { ...questions, alert: null };

    for (const result of [{}, questions, { ...expected, extra: null }, { ...expected, group: null }]) {
        assert.throws(() => checkDialogs(() => result), /must show every declared question/u);
    }
    assert.deepEqual(checkDialogs((mode) => {
        assert.equal(mode, "dialogs");
        return expected;
    }), expected);
});

test("the staged native run reads its explicit candidate and harness and refuses missing inputs", async (context) => {
    const directory = await mkdtemp(path.join(tmpdir(), "term-at-target-inputs-"));
    context.after(() => rm(directory, { recursive: true, force: true }));
    const { readNativeInputs } = await load();
    const candidate = "// candidate\n";
    await writeFile(path.join(directory, "Term-At-Target.jxa"), candidate);
    await assert.rejects(() => readNativeInputs(directory), { code: "ENOENT" });
    const harness = "// native harness\n";
    await writeFile(path.join(directory, "native-test.jxa"), harness);
    assert.deepEqual(await readNativeInputs(directory), [candidate, harness]);
});

test("the Linux preparation entry point builds the same native harness as a local run", async (context) => {
    const directory = await mkdtemp(path.join(tmpdir(), "term-at-target-prepare-"));
    context.after(() => rm(directory, { recursive: true, force: true }));
    const { readNativeInputs } = await load();
    const [production, harness] = await readNativeInputs();
    assert.match(production, /Corresponding Source/u);
    assert.match(harness, /const NATIVE_FIXTURES = /u);
    const prepare = path.join(root, "tools/prepare-native.mjs");
    execFileSync(process.execPath, [prepare, path.join(directory, "native-test.jxa")], { cwd: root });
    await writeFile(path.join(directory, "Term-At-Target.jxa"), production);
    assert.deepEqual(await readNativeInputs(directory), [production, harness]);
});
