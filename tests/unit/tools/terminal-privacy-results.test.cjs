"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const load = () => import("../../integration/terminal-privacy/results.mjs");

const readable = { exactCwd: true, consent: null, exitCode: 0, readExactSentinel: true };
const timedOut = { exactCwd: false, consent: null, timedOut: true };
const launchUnavailable = { exactCwd: false, consent: null, launched: false };
const denied = { exactCwd: true, consent: "Don't Allow", exitCode: 1, deniedRead: true };
const allowed = { ...readable, consent: "Allow" };

test("only measured independent consent qualifies both terminal states", async () => {
    const { privacyStatus } = await load();

    assert.equal(privacyStatus({ deny: denied, allow: allowed }), "qualified");
    assert.equal(privacyStatus({ deny: readable, allow: readable }), "consentUnavailable");
    assert.equal(privacyStatus({ deny: { ...readable, consent: "Don't Allow" }, allow: allowed }), "failed");
    assert.equal(privacyStatus({ deny: denied, allow: { ...allowed, exactCwd: false } }), "failed");
});

test("a missing handoff is unavailable only if the independent macOS control also fails", async () => {
    const { needsNativeControl, privacyStatus } = await load();
    const missing = { deny: timedOut, allow: timedOut };

    assert.equal(needsNativeControl(missing), true);
    assert.equal(needsNativeControl({ deny: timedOut, allow: launchUnavailable }), true);
    assert.equal(needsNativeControl({ deny: timedOut, allow: allowed }), false);
    assert.equal(privacyStatus({ ...missing, nativeControlCwd: false }), "nativeHandoffUnavailable");
    assert.equal(privacyStatus({ ...missing, nativeControlCwd: true }), "failed");
    assert.equal(privacyStatus(missing), "failed");
    assert.equal(privacyStatus({ deny: timedOut, allow: launchUnavailable, nativeControlCwd: false }), "nativeHandoffUnavailable");
});

test("the native handoff reports pending macOS completion without accepting definitive refusals", async () => {
    const { handoffStatus } = await load();

    assert.equal(handoffStatus({ kind: "handedOff", launches: 1 }), "handedOff");
    assert.equal(handoffStatus({ kind: "refused", launches: 1, refusal: "launchUnconfirmed" }), "launchUnconfirmed");
    assert.throws(() => handoffStatus({ kind: "refused", launches: 1, refusal: "launchFailed" }), /launchFailed/u);
    assert.throws(() => handoffStatus({ kind: "refused", launches: 0, refusal: "selectionMissing" }), /selectionMissing/u);
    assert.throws(() => handoffStatus({ kind: "handedOff", launches: 2 }), /2 launch attempts/u);
});
