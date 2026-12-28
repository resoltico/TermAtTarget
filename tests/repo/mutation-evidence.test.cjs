"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");

const load = () => import("../../tools/verify-mutation.mjs");
const SOURCE = "src/dummy.js";
const OTHER = "src/other.js";
const dummy = path.resolve(__dirname, "../..", SOURCE);
const result = (status, statusReason) => ({ status, statusReason, fileName: dummy, location: { start: { line: 12 } } });
const runner = (...results) => ({ runMutationTest: () => Promise.resolve(results) });

test("the mutation verifier reports execution hit limits separately from kills", async (context) => {
    const { verifyMutation } = await load();
    const { Stryker } = await import("@stryker-mutator/core");
    const attempt = runner(result("Killed"), result("Timeout", "Hit limit reached (12/10)"));
    context.mock.method(Stryker.prototype, "runMutationTest", attempt.runMutationTest);

    assert.equal(await verifyMutation(undefined, [SOURCE]), "Mutation outcomes: 1 killed, 1 exceeded the execution hit limit.");
    assert.equal(await verifyMutation(runner(result("Killed")), [SOURCE]), "Mutation outcomes: 1 killed, 0 exceeded the execution hit limit.");
});

test("incomplete mutation results fail even when there are kills", async () => {
    const { verifyMutation } = await load();
    const statuses = ["Killed", "Survived", "NoCoverage", "RuntimeError", "CompileError", "Ignored", "Pending", "Timeout"];
    const results = statuses.map((status) => result(status));

    await assert.rejects(() => verifyMutation(runner(...results), [SOURCE]), (error) => {
        for (const status of statuses.slice(1)) {
            assert.match(error.message, new RegExp(`src/dummy\\.js:12 ${status}`, "u"));
        }

        return true;
    });
});

test("a run with no test kills cannot qualify", async () => {
    const { verifyMutation } = await load();

    await assert.rejects(() => verifyMutation(runner(), [SOURCE]), /must record at least one/u);
    await assert.rejects(() => verifyMutation(runner(result("Timeout", "Hit limit reached (4/3)")), [SOURCE]), /must record at least one/u);
});

test("a timeout must record that execution exceeded its hit limit", async () => {
    const { verifyMutation } = await load();

    await assert.rejects(
        () => verifyMutation(runner(result("Killed"), result("Timeout", "Hit limit reached (3/3)")), [SOURCE]),
        /src\/dummy\.js:12 Timeout/u
    );
});

test("a successful mutation result needs an outcome for every eligible file and no out-of-scope file", async () => {
    const { verifyMutation } = await load();
    const first = result("Killed");
    const otherResult = { ...first, fileName: path.resolve(OTHER) };

    await assert.rejects(() => verifyMutation(runner(first), [SOURCE, OTHER]), /Missing: src\/other\.js/u);
    await assert.rejects(() => verifyMutation(runner(first, otherResult), [SOURCE]), /Unexpected: src\/other\.js/u);
    await assert.rejects(() => verifyMutation(runner(first)), /Missing: src\/core\//u);
});
