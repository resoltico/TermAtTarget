"use strict";

/*
 * The adapter the rest of the runtime is handed: each Foundation question with
 * the bridge already supplied. Each entry must reach its own implementation
 * with the arguments it was given.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const { createFoundation } = require("../../../src/runtime/foundation.js");
const { fakeFoundation, box } = require("./fake-foundation.cjs");

test("each filesystem question is answered through the bridge it was made with", () => {
    const { bridge } = fakeFoundation();
    const files = createFoundation(bridge);

    assert.deepEqual(files.inspect("/App.app"), { kind: "directory" });
    assert.equal(files.directoryFacts("/App.app").identity, "17:1152921500311879705");
    assert.equal(files.resolveAlias("/alias"), "/folder");
    assert.equal(files.readLink("/symlink"), "file");
    assert.equal(files.canRead("/folder"), true);
    assert.equal(files.canEnter("/folder"), true);
});

test("the filesystem adapter exposes file access and supplies package metadata", () => {
    const { bridge } = fakeFoundation();
    const files = createFoundation(bridge);

    assert.equal(files.isPackage("/App.app"), true);
    assert.equal(files.isPackage("/folder"), false);
    assert.deepEqual(Object.keys(files).sort(), [
        "canEnter", "canRead", "directoryFacts", "home", "inspect", "isPackage", "readLink", "resolveAlias"
    ]);
});

test("the home folder is Foundation's, as text", () => {
    const { bridge } = fakeFoundation();

    bridge.ns.NSHomeDirectory = () => box("/Users/you");
    assert.equal(createFoundation(bridge).home(), "/Users/you");
});
