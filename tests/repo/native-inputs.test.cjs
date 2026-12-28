"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "../..");
const load = () => import("../../tests/integration/native-inputs.mjs");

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
