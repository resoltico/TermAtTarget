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

    withGlobals(world.globals, () => action(freshly(HOST).createMacHost("4.0.0"), world));

    return world.seen;
}

test("Foundation, AppKit and signing APIs are imported, and the questions get Standard Additions", () => {
    const seen = inWorld(() => undefined);

    assert.deepEqual(seen.imports, ["Foundation", "AppKit", "Security", "CoreFoundation"]);
    assert.equal(seen.app.includeStandardAdditions, true);
});

test("the host has every port the core asks through, each with what the core calls", () => {
    inWorld((host) => {
        assert.deepEqual(Object.keys(host), ["workflow", "readSelection", "locale", "report"]);
        assert.equal(host.locale, "en");
        assert.equal(typeof host.report, "function");
        assert.equal(typeof host.readSelection, "function");
        for (const name of ["ask", "chooseFolder", "openSettings"]) {
            assert.equal(typeof host.workflow[name], "function");
        }

        const ports = {
            files: ["inspect", "directoryFacts", "isPackage", "home", "resolveAlias", "readLink", "canEnter", "canRead"],
            preferences: ["load", "save"],
            terminals: ["status", "launch"]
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
        assert.deepEqual(readSelection([{ toString: () => "/selected" }]), ["/selected"]);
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

test("an unavailable terminal is reported before handoff", () => {
    inWorld((host) => {
        assert.throws(() => host.workflow.terminals.launch({ terminal: "terminal", path: "/work" }),
            { kind: "terminalMissing", params: { terminal: "terminal" } });
    });
});

test("a submitted handoff reads the Mac's monotonic clock", () => {
    const seen = inWorld((host, world) => {
        const ns = world.globals.$;
        const url = { path: "/Terminal.app", isNil: () => false };
        Object.defineProperty(url, "URLByResolvingSymlinksInPath", { get: () => url });
        Object.assign(ns, {
            NSWorkspace: { sharedWorkspace: {
                URLForApplicationWithBundleIdentifier: () => url,
                openURLsWithApplicationAtURLConfigurationCompletionHandler(paths, recipient, config, reply) {
                    reply(null, { isNil: () => false, domain: "AppKit", code: 260 });
                }
            } },
            NSWorkspaceOpenConfiguration: { configuration: {} },
            NSRunningApplication: { runningApplicationsWithBundleIdentifier: () => ({ count: 0 }) },
            NSURL: { fileURLWithPathIsDirectory: (location) => location },
            SecRequirementCreateWithString: () => 0,
            SecStaticCodeCreateWithPath: () => 0,
            SecStaticCodeCheckValidity: () => 0,
            kSecCSCheckAllArchitectures: 1,
            CFRelease: () => undefined
        });
        assert.throws(() => host.workflow.terminals.launch({ terminal: "terminal", path: "/work" }), { kind: "launchFailed" });
    });

    assert.ok(seen.clockReads >= 2);
});

function assertDiagnosticPreview(host, app, ns) {
    const previews = [];
    ns.NSProcessInfo.processInfo.operatingSystemVersionString = "Version 27.3.1 (Build 26C91)";
    ns.NSRunningApplication = { currentApplication: { executableArchitecture: 16777228 } };
    app.displayAlert = () => ({ buttonReturned: "Copy Diagnostics…" });
    app.displayDialog = (text) => {
        previews.push(text);
        throw Object.assign(new Error("Cancelled."), { errorNumber: -128 });
    };
    host.report(new Error("Private error text."));
    assert.match(previews[0], /"build": "4\.0\.0"/u);
    assert.match(previews[0], /"outcome": "unexpected"/u);
    assert.doesNotMatch(previews[0], /Private error text/u);
}

test("the host opens both Settings routes and wires a local diagnostic preview", () => {
    inWorld((host, { seen, globals: { $: ns } }) => {
        const { refuse } = require("../../../src/core/outcomes.js");
        const lists = [];
        seen.app.chooseFromList = (items) => { lists.push(items); return false; };
        seen.app.displayAlert = () => ({ buttonReturned: "Settings…" });
        host.workflow.openSettings({ terminal: null, folder: null, link: "stay" });
        host.report(refuse("terminalMissing", { terminal: "terminal" }));
        assert.match(lists[0][2], /Open where it is/u);
        assert.match(lists[1][2], /Ask each time/u);

        assertDiagnosticPreview(host, seen.app, ns);
    });
});
