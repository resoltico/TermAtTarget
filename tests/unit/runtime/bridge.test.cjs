"use strict";

/*
 * The four things every native adapter shares: telling nil from a value,
 * saying an NSError in words, the file manager, and a zero-argument method.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const { isNil, fileManager, nativeFailure, filesystemFailure, perform } = require("../../../src/runtime/bridge.js");
const { fakeFoundation, box, nil, nativeError } = require("./fake-foundation.cjs");

test("null, undefined and a bridged nil are all nil", () => {
    assert.equal(isNil(null), true);
    assert.equal(isNil(undefined), true);
    assert.equal(isNil(nil), true);
});

test("a bridged value is not nil, whatever it holds", () => {
    assert.equal(isNil(box("")), false);
    assert.equal(isNil(box(0)), false);
});

test("the file manager is Foundation's shared one", () => {
    const { bridge } = fakeFoundation();

    assert.equal(fileManager(bridge), bridge.ns.NSFileManager.defaultManager);
});

test("a native failure says what failed, where, macOS's reason, and its domain and code", () => {
    const { bridge } = fakeFoundation();
    const error = nativeFailure(bridge, "readLink", "/a\nb", nativeError("No such file", "4"));

    assert.ok(error instanceof Error);
    assert.equal(error.kind, "native");
    assert.deepEqual(error.params, { operation: "readLink", path: "/a\nb", domain: "NSCocoaErrorDomain", code: 4, description: "No such file" });
});

test("the domain and code are kept on the error, the code as a number", () => {
    // The bridge hands the code over as text (measured).
    const { bridge } = fakeFoundation();
    const error = nativeFailure(bridge, "readLink", "/x", nativeError("gone", "260"));

    assert.deepEqual(error.params, { operation: "readLink", path: "/x", domain: "NSCocoaErrorDomain", code: 260, description: "gone" });
});

test("without a reason from macOS, it says there was none", () => {
    const { bridge } = fakeFoundation();

    for (const error of [nil, null, undefined]) {
        const failure = nativeFailure(bridge, "readLink", "/", error);

        assert.deepEqual(failure.params, { operation: "readLink", path: "/", domain: null, code: null, description: null });
    }
});

test("a zero-argument method is performed by reading it", () => {
    const performed = [];
    const target = {
        get waitUntilExit() {
            performed.push("waitUntilExit");
            return "result";
        }
    };

    assert.equal(perform(target, "waitUntilExit"), "result");
    assert.deepEqual(performed, ["waitUntilExit"]);
});

test("the outer Cocoa and underlying POSIX errors both identify native path limits", () => {
    const { bridge } = fakeFoundation();
    bridge.ns.NSUnderlyingErrorKey = "underlying";
    for (const [outer, underlying, kind] of [
        ["256", nil, "native"],
        ["256", nativeError("Loop", "62"), "native"],
        ["256", { ...nativeError("Other", "63"), domain: box("NSPOSIXErrorDomain") }, "native"],
        ["256", { ...nativeError("Loop", "62"), domain: box("NSPOSIXErrorDomain") }, "symlinkLoop"],
        ["257", { ...nativeError("Loop", "62"), domain: box("NSPOSIXErrorDomain") }, "permissionDenied"],
        ["258", nil, "pathInvalidName"],
        ["258", nativeError("Other", "63"), "pathInvalidName"],
        ["258", { ...nativeError("Other", "62"), domain: box("NSPOSIXErrorDomain") }, "pathInvalidName"],
        ["258", { ...nativeError("Long", "63"), domain: box("NSPOSIXErrorDomain") }, "pathLengthExceeded"]
    ]) {
        const error = {
            ...nativeError("File error", outer),
            userInfo: { objectForKey: (key) => key === "underlying" ? underlying : nil }
        };
        assert.equal(filesystemFailure(bridge, "inspect", "/item", error).kind, kind);
    }
});
