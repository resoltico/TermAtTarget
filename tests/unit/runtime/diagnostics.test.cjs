"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { refuse, fault } = require("../../../src/core/outcomes.js");

// Load the subject within each execution so an import-time defect fails the
// test in TAP rather than aborting the runner before it can report a result.
const copyDiagnostics = (...args) => require("../../../src/runtime/diagnostics.js").copyDiagnostics(...args);

function usingClipboard(error, { cancel = false, write = true, architecture = 16777228, alternate = false, localOnly = 1 } = {}) {
    const calls = [];
    const app = {
        displayDialog(text, options) {
            calls.push(["preview", text, options]);
            if (cancel) {
                throw Object.assign(new Error("Cancelled."), { errorNumber: -128 });
            }
            return { buttonReturned: alternate ? "Unexpected" : options.defaultButton };
        }
    };
    const bridge = {
        objc: { unwrap: (value) => value },
        ns: {
            NSProcessInfo: { processInfo: { operatingSystemVersionString: "Version 27.3.1 (Build 26C91)" } },
            NSRunningApplication: { currentApplication: { executableArchitecture: architecture } },
            NSPasteboardContentsCurrentHostOnly: localOnly,
            NSPasteboardTypeString: "text",
            NSPasteboard: { generalPasteboard: {
                prepareForNewContentsWithOptions: (flags) => calls.push(["prepare", flags]),
                setStringForType(text, type) {
                    calls.push(["copy", text, type]);
                    return write;
                }
            } }
        }
    };
    return { calls, copy: () => copyDiagnostics(app, bridge, { locale: "en", build: "4.0.0" }, error) };
}

test("previews an allowlist and copies the same data to a local-only pasteboard", () => {
    const error = refuse("terminalUnverified", { terminal: "kitty", appPath: "/private/Foo.app" });
    const { calls, copy } = usingClipboard(error);

    copy();
    const [, , [, text, type]] = calls;
    assert.deepEqual(JSON.parse(text), { build: "4.0.0", os: "Version 27.3.1 (Build 26C91)", architecture: "arm64",
        outcome: "terminalUnverified", terminal: "kitty" });
    assert.ok(calls[0][1].endsWith(text));
    assert.deepEqual(calls[0][2].buttons, ["Cancel", "Copy"]);
    assert.equal(calls[0][2].defaultButton, "Copy");
    assert.deepEqual(calls[1], ["prepare", 1]);
    assert.equal(type, "text");
});

test("unexpected errors, native descriptions and raw saved data do not enter the preview", () => {
    const errors = [new Error("PRIVATE"), refuse("settingUnrecognised", { setting: "folder", saved: "PRIVATE" }), fault("native", {
        operation: "inspect", domain: "PRIVATE", code: 99, description: "PRIVATE", path: "/PRIVATE"
    })];
    for (const [index, error] of errors.entries()) {
        const { calls, copy } = usingClipboard(error, { cancel: true, architecture: 16777223 });

        copy();
        assert.equal(calls.length, 1);
        assert.doesNotMatch(calls[0][1], /PRIVATE/u);
        assert.match(calls[0][1], /"architecture": "x86_64"/u);
        assert.ok(calls[0][1].includes(`"outcome": "${["unexpected", "settingUnrecognised", "native"][index]}"`));
    }
});

test("unexpected replies and a rejected clipboard write fail visibly", () => {
    const error = refuse("pathRelative");
    assert.throws(usingClipboard(error, { alternate: true }).copy, { kind: "invalidAnswer" });
    assert.throws(usingClipboard(error, { write: false }).copy, { kind: "clipboardUnavailable" });
});

test("a missing local-only pasteboard option leaves the clipboard untouched", () => {
    const { copy, calls } = usingClipboard(refuse("pathRelative"), { localOnly: 0, architecture: -1 });

    assert.throws(copy, { kind: "clipboardUnavailable" });
    assert.deepEqual(calls.map(([action]) => action), ["preview"]);
    assert.match(calls[0][1], /"architecture": "unknown"/u);
});
