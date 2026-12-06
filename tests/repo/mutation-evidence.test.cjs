"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");

const load = () => import("../../tools/verify-mutation.mjs");
const dummy = path.resolve(__dirname, "../../src/dummy.js");
const result = (status) => ({ status, fileName: dummy, location: { start: { line: 12 } } });
const runner = (...statuses) => ({ runMutationTest: () => Promise.resolve(statuses.map(result)) });

test("the mutation verifier reports timeouts separately from kills", async (context) => {
    const { verifyMutation } = await load();
    const { Stryker } = await import("@stryker-mutator/core");
    context.mock.method(Stryker.prototype, "runMutationTest", runner("Killed", "Timeout").runMutationTest);

    assert.equal(await verifyMutation(), "Mutation outcomes: 1 killed, 1 timed out.");
    assert.equal(await verifyMutation(runner("Killed")), "Mutation outcomes: 1 killed, 0 timed out.");
});

test("incomplete mutation results fail even when there are kills", async () => {
    const { verifyMutation } = await load();
    const statuses = ["Killed", "Survived", "NoCoverage", "RuntimeError", "CompileError", "Ignored", "Pending"];

    await assert.rejects(() => verifyMutation(runner(...statuses)), (error) => {
        for (const status of statuses.slice(1)) {
            assert.match(error.message, new RegExp(`src/dummy\\.js:12 ${status}`, "u"));
        }

        return true;
    });
});

test("a run with no test kills cannot qualify", async () => {
    const { verifyMutation } = await load();

    await assert.rejects(() => verifyMutation(runner()), /must record at least one/u);
    await assert.rejects(() => verifyMutation(runner("Timeout")), /must record at least one/u);
});
