"use strict";

/*
 * The real host, assembled from the JXA globals: every port the core asks
 * through, each wired to the adapter that gives it.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const { jxaWorld, withGlobals, freshly } = require("./fake-jxa.cjs");

const HOST = path.resolve(__dirname, "../../../src/runtime/host.js");

/*
 * The host reads $ when a call makes an out-parameter, not when it is
 * assembled, so everything a test does with it happens inside the world.
 */
function inWorld(action) {
    const world = jxaWorld();

    withGlobals(world.globals, () => action(freshly(HOST).createMacHost()));

    return world.seen;
}

test("Foundation and AppKit are imported, and the questions get Standard Additions", () => {
    const seen = inWorld(() => undefined);

    assert.deepEqual(seen.imports, ["Foundation", "AppKit"]);
    assert.equal(seen.app.includeStandardAdditions, true);
});

test("the host has every port the core asks through, each with what the core calls", () => {
    inWorld((host) => {
        assert.deepEqual(Object.keys(host), ["workflow", "readSelection", "locale", "report"]);
        assert.equal(host.locale, "en");
        assert.equal(typeof host.report, "function");
        assert.equal(typeof host.readSelection, "function");
        assert.equal(typeof host.workflow.ask, "function");
        assert.equal(typeof host.workflow.chooseFolder, "function");

        const ports = {
            files: ["inspect", "isPackage", "home", "resolveAlias", "readLink", "canEnter", "canRead"],
            preferences: ["load", "save"],
            terminals: ["isInstalled", "launch"],
            settingsScreen: ["pickSetting", "pickValue"]
        };
        for (const [port, names] of Object.entries(ports)) {
            for (const name of names) {
                assert.equal(typeof host.workflow[port][name], "function", `${port}.${name}`);
            }
        }
    });
});

test("the settings are read from the action's own preferences domain", () => {
    const seen = inWorld((host) => {
        assert.deepEqual(host.workflow.preferences.load(), { terminal: null, folder: null, link: null });
    });

    assert.deepEqual(seen.domains, ["com.resoltico.TermAtTarget"]);
});

test("the workflow receives path text from Shortcuts and the native folder chooser", () => {
    const world = jxaWorld();

    withGlobals(world.globals, () => {
        const { workflow, readSelection } = freshly(HOST).createMacHost();

        world.seen.app.chooseFolder = () => ({ toString: () => "/chosen" });
        assert.equal(workflow.chooseFolder("Terminal"), "/chosen");
        assert.equal(readSelection([{ toString: () => "/selected" }]), "/selected");
    });
});

test("an out-parameter is made with $(), never Ref()", () => {
    // Measured on macOS: an NSError read back out of a Ref() crashes osascript.
    const seen = inWorld((host) => {
        assert.throws(() => host.workflow.files.inspect("/nowhere"), { kind: "native", params: { operation: "inspect", path: "/nowhere", domain: null, code: null, description: null } });
    });

    assert.equal(seen.attributesError, seen.outParameters[0], "the error went to a $() placeholder");
});

test("each call makes its own out-parameter", () => {
    const seen = inWorld((host) => {
        assert.throws(() => host.workflow.files.inspect("/a"), { kind: "native", params: { operation: "inspect", path: "/a", domain: null, code: null, description: null } });
        assert.throws(() => host.workflow.files.inspect("/b"), { kind: "native", params: { operation: "inspect", path: "/b", domain: null, code: null, description: null } });
    });

    assert.equal(seen.outParameters.length, 2);
    assert.notEqual(seen.outParameters[0], seen.outParameters[1]);
});

test("a launch is timed on the Mac's uptime clock, and a refused launch says so", () => {
    // Uptime is monotonic: no change to the wall clock can move a deadline.
    const seen = inWorld((host) => {
        assert.throws(
            () => host.workflow.terminals.launch({ terminal: "terminal", path: "/work" }),
            { kind: "native", params: { operation: "launch", path: "/work", domain: null, code: null, description: null } }
        );
    });

    assert.equal(seen.clockReads, 1, "the deadline was fixed before the launch");
});
