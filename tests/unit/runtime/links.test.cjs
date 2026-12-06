"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { resolveAlias, readLink, canEnter, canRead } = require("../../../src/runtime/links.js");
const { fakeFoundation, nativeError, box, nil } = require("./fake-foundation.cjs");

/*
 * Where an alias or a symbolic link points, read without side effects: no
 * volume mounted, no dialog shown, and a link's target kept as it is spelled.
 */

test("an alias resolves to its target's path", () => {
    const { bridge } = fakeFoundation();

    assert.equal(resolveAlias(bridge, "/alias"), "/folder");
});

test("bookmark resolution uses both quiet options and a null staleness pointer", () => {
    const { bridge, calls, made } = fakeFoundation();

    resolveAlias(bridge, "/alias");
    // NSURLBookmarkResolutionWithoutUI (256) and WithoutMounting (512), together.
    assert.deepEqual(calls, [["bookmark", "/alias"], ["resolve", "/alias", 768, made[2], null, made[1]]]);
    assert.equal(new Set(made).size, made.length);
});

test("an alias whose original cannot be found says so, and what would work instead", () => {
    const { bridge } = fakeFoundation({ "/alias": { targetError: true } });

    assert.throws(() => resolveAlias(bridge, "/alias"), { kind: "aliasUnresolved", params: { operation: "resolveAlias", path: "/alias", domain: "NSCocoaErrorDomain", code: 4, description: "target error" } });
});

test("a missing alias file stops at the bookmark read", () => {
    const { bridge, calls } = fakeFoundation({ "/alias": { bookmarkError: "260" } });

    assert.throws(() => resolveAlias(bridge, "/alias"), {
        kind: "fileMissing", params: { operation: "resolveAlias", path: "/alias", domain: "NSCocoaErrorDomain", code: 260, description: "bookmark error" }
    });
    assert.deepEqual(calls, [["bookmark", "/alias"]]);
});

test("Cocoa 513 while reading the bookmark classifies an alias read denial", () => {
    const { bridge, calls } = fakeFoundation({ "/alias": { bookmarkError: "513" } });

    assert.throws(() => resolveAlias(bridge, "/alias"), { kind: "permissionDenied", params: {
        operation: "resolveAlias", path: "/alias", domain: "NSCocoaErrorDomain", code: 513, description: "bookmark error"
    } });
    assert.deepEqual(calls, [["bookmark", "/alias"]]);
});

test("Cocoa 513 during resolution keeps its native classification", () => {
    const { bridge } = fakeFoundation({ "/alias": { targetError: true, targetErrorCode: "513" } });

    assert.throws(() => resolveAlias(bridge, "/alias"), { kind: "native", params: {
        operation: "resolveAlias", path: "/alias", domain: "NSCocoaErrorDomain", code: 513, description: "target error"
    } });
});

test("513 in a different domain stays native when reading an alias bookmark", () => {
    const { bridge } = fakeFoundation();
    bridge.ns.NSURL.bookmarkDataWithContentsOfURLError = (url, error) => {
        Object.assign(error, nativeError("bookmark error", "513"), { domain: box("TestDomain") });
        return nil;
    };

    assert.throws(() => resolveAlias(bridge, "/alias"), { kind: "native", params: {
        operation: "resolveAlias", path: "/alias", domain: "TestDomain", code: 513, description: "bookmark error"
    } });
});

test("Cocoa 260 during bookmark resolution retains its missing-file classification", () => {
    const { bridge } = fakeFoundation({ "/alias": { targetError: true, targetErrorCode: "260" } });

    assert.throws(() => resolveAlias(bridge, "/alias"), { kind: "fileMissing", params: {
        operation: "resolveAlias", path: "/alias", domain: "NSCocoaErrorDomain", code: 260, description: "target error"
    } });
});

test("an alias to something that is not a local file is refused", () => {
    const { bridge } = fakeFoundation({ "/alias": { remote: true, target: "/x" } });

    assert.throws(() => resolveAlias(bridge, "/alias"), { kind: "aliasTargetNotLocal", params: { path: "/alias" } });
});

test("a link's target is returned as spelled, relative or not", () => {
    const { bridge } = fakeFoundation({ "/up": { target: "../x" } });

    assert.equal(readLink(bridge, "/symlink"), "file");
    assert.equal(readLink(bridge, "/up"), "../x");
});

test("a link that cannot be read says why", () => {
    const { bridge } = fakeFoundation({ "/symlink": { linkError: true } });

    assert.throws(() => readLink(bridge, "/symlink"), { kind: "fileMissing", params: { operation: "readLink", path: "/symlink", domain: "NSCocoaErrorDomain", code: 260, description: "link error" } });
});

test("search permission is checked on the spelling it is given", () => {
    const { bridge, calls } = fakeFoundation({ "/locked": { type: "directory", noSearch: true } });

    assert.equal(canEnter(bridge, "/folder"), true);
    assert.equal(canEnter(bridge, "/locked"), false);
    assert.deepEqual(calls.at(-1), ["searchable", "/locked"]);
});

test("an alias resolution permission failure uses the filesystem classification", () => {
    const { bridge } = fakeFoundation({ "/alias": { targetError: true, targetErrorCode: "257" } });

    assert.throws(() => resolveAlias(bridge, "/alias"), {
        kind: "permissionDenied", params: { operation: "resolveAlias", path: "/alias", domain: "NSCocoaErrorDomain", code: 257, description: "target error" }
    });
});

test("read access is checked on the spelling it is given", () => {
    const { bridge, calls } = fakeFoundation({ "/entry": { readable: false } });

    assert.equal(canRead(bridge, "/entry"), false);
    assert.deepEqual(calls.at(-1), ["readable", "/entry"]);
});
