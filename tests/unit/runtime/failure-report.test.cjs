"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createFailureReport } = require("../../../src/runtime/failure-report.js");
const { failureReport: renderReport } = require("../../../src/core/failure-report.js");
const { refuse, fault, cancelled } = require("../../../src/core/outcomes.js");

const failureReport = (error) => renderReport("en", error);
const GENERAL = "Term At Target couldn't finish";
const HINT = "Run Term At Target with nothing selected to change its settings.";
const DETAILS = {
    operation: "inspect", path: "/x", domain: "TestDomain", code: 3, description: "Folder missing"
};

function reported(error) {
    const seen = [];

    createFailureReport({ displayAlert: (summary, options) => seen.push([summary, options.message]) }, "en")(error);
    return seen;
}

test("a refusal is headed by its own summary", () => {
    assert.deepEqual(reported(refuse("multipleSelection")),
        [["Select files in one folder", "Select ordinary files with the same containing folder, or select one item."]]);
});

test("other failures are headed by the general summary", () => {
    assert.deepEqual(reported(new Error("Unexpected failure.")), [[GENERAL, "\u{2068}Unexpected failure.\u{2069}"]]);
    assert.deepEqual(reported("native text"), [[GENERAL, "\u{2068}native text\u{2069}"]]);
    assert.deepEqual(reported(null), [[GENERAL, "\u{2068}null\u{2069}"]]);
    assert.deepEqual(reported({ message: 0 }), [[GENERAL, "\u{2068}[object Object]\u{2069}"]]);
});

test("full paths in an actual alert expose bidi controls that JSON spelling keeps invisible", () => {
    const path = "/Users/test/\u202Etxt.exe/";
    const refusal = refuse("slashedFile", { path });
    const expected = '"/\u{2068}Users\u{2069}/\u{2068}test\u{2069}/\u{2068}\\u{202E}txt.exe\u{2069}/" ends in "/", but it names a file, not a folder.';

    assert.deepEqual(reported(refusal), [["The selected path names a file", expected]]);
    assert.equal(refusal.params.path, path);
    assert.throws(() => assert.equal(`${JSON.stringify(path)} ends in "/", but it names a file, not a folder.`, expected),
        { code: "ERR_ASSERTION" });
});

test("unrecognised settings report the labels and how to change the value", () => {
    assert.deepEqual(failureReport(refuse("settingUnrecognised", { setting: "link", saved: "unknown" })), {
        heading: "The saved value of “When an alias or link is selected” isn't recognised",
        message: `It's saved as "unknown", which isn't one of Ask each time, Follow it, or Open where it is. ${HINT}`
    });
    assert.equal(failureReport(refuse("settingUnrecognised", { setting: "link", saved: 123 })).message,
        `It's saved as 123, which isn't one of Ask each time, Follow it, or Open where it is. ${HINT}`);
});

test("a relative path alert asks for an absolute replacement", () => {
    assert.deepEqual(reported(refuse("pathRelative")), [[
        "Use an absolute path",
        "Relative paths and ~ are not expanded. Replace them with an absolute POSIX path or a local file URL."
    ]]);
});

test("native faults keep their specific operation and present path text safely", () => {
    const details = { ...DETAILS, path: "/a\u202Etxt", description: "Bad \u202Etxt" };

    assert.deepEqual(failureReport(fault("native", details)), {
        heading: GENERAL,
        message: 'macOS couldn\'t inspect "/\u{2068}a\\u{202E}txt\u{2069}".\n\nDetails from macOS: \u{2068}"Bad \\u{202E}txt"\u{2069} (\u{2068}TestDomain\u{2069} 3).'
    });
    assert.deepEqual(failureReport(fault("native", { ...DETAILS, description: null, domain: null, code: null })),
        { heading: GENERAL, message: "macOS couldn't inspect /\u{2068}x\u{2069}.\n\nmacOS did not provide further details." });
});

test("an unconfirmed launch warns that a terminal may still appear", () => {
    const params = { terminal: "iterm2", path: "/work", seconds: 10 };
    const message = (reason) => failureReport(refuse("launchUnconfirmed", { ...params, reason })).message;

    const warning = " The window may still appear. Check before running Term At Target again.";
    assert.equal(message("timeout"), `macOS hadn't confirmed the request to open /\u{2068}work\u{2069} in iTerm2 after 10 seconds.${warning}`);
    assert.equal(message("completion"), `Term At Target couldn't confirm the request to open /\u{2068}work\u{2069} in iTerm2.${warning}`);
});

test("missing-file recovery identifies the item and only the link target differs", () => {
    const native = { ...DETAILS, path: "/target", code: 260 };

    for (const [kind, heading, recovery, extra] of [
        ["selectionMissing", "The selected item can't be found", "Select an existing item", {}],
        ["linkTargetMissing", "The link target is missing", "Fix the link or select another item.", { remedy: "none" }],
        ["destinationMissing", "The destination can't be found", "Choose an existing folder", {}]
    ]) {
        const report = failureReport(refuse(kind, { path: "/received", native, ...extra }));

        assert.equal(report.heading, heading);
        assert.ok(report.message.includes("/\u{2068}received\u{2069}"), report.message);
        assert.ok(report.message.includes(recovery), report.message);
        assert.doesNotMatch(report.message, /Details from macOS|Folder missing/u);
        assert.equal(report.message.includes("/\u{2068}target\u{2069}"), kind === "linkTargetMissing");
    }
});

test("AppKit failures identify the native status and terminal permission remedy", () => {
    const report = failureReport(refuse("launchFailed", { terminal: "terminal", path: "/work", domain: "NSCocoaErrorDomain", code: 260 }));
    assert.match(report.message, /NSCocoaErrorDomain\u{2069} 260/u);
    assert.match(report.message, /check Terminal's access in Files & Folders/u);
});

test("an inaccessible location suggests checking permissions and Shortcuts access", () => {
    assert.deepEqual(failureReport(refuse("locationUnreadable", { path: "/work" })), {
        heading: "Term At Target can't read this location",
        message: "macOS denied access to /\u{2068}work\u{2069}. " +
            "Check its permissions in Finder's Get Info window, or choose another item. If it's in a folder macOS protects, such as Desktop or Documents, also check the access Shortcuts has been given."
    });
});

function actions(answer, { openSettings, copyDiagnostics, error }) {
    const seen = [];
    const app = {
        displayAlert(heading, options) {
            seen.push({ heading, options });
            if (options.buttons.includes("Close")) {
                if (typeof answer === "number") {
                    throw Object.assign(new Error("Cancelled."), { errorNumber: answer });
                }
                return { buttonReturned: answer };
            }
            return undefined;
        }
    };
    createFailureReport(app, "en", { build: "4.0.0", openSettings, copyDiagnostics })(error);
    return seen;
}

test("setup refusal opens Settings directly only when chosen", () => {
    const error = refuse("terminalUnverified", { terminal: "terminal", appPath: "/Applications/Terminal.app" });
    const picked = [];
    const options = { error, openSettings: () => picked.push("settings"), copyDiagnostics: (value) => picked.push(value) };
    const sent = actions("Settings…", options);

    assert.deepEqual(sent[0].options.buttons, ["Settings…", "Copy Diagnostics…", "Close"]);
    assert.equal(sent[0].options.defaultButton, "Close");
    assert.match(sent[0].options.message, /Term At Target · 4.0.0/u);
    assert.deepEqual(picked, ["settings"]);
});

test("dismissal performs no action and copying receives the current failure", () => {
    const error = refuse("terminalMissing", { terminal: "terminal" });
    const picked = [];
    const options = { error, copyDiagnostics: (value) => picked.push(value) };

    actions("Close", options);
    actions(-128, options);
    actions("Copy Diagnostics…", options);
    assert.deepEqual(picked, [error]);
    assert.throws(() => actions("unknown", options), { kind: "invalidAnswer" });
});

test("an invalid saved choice also offers direct setup recovery", () => {
    const error = refuse("settingUnrecognised", { setting: "folder", saved: "/private" });
    const sent = actions("Close", { error, openSettings: assert.fail, copyDiagnostics: assert.fail });
    assert.deepEqual(sent[0].options.buttons, ["Settings…", "Copy Diagnostics…", "Close"]);
});

test("ordinary refusals offer diagnostics only and recovery errors stay visible", () => {
    const error = refuse("pathRelative");
    const sent = actions("Copy Diagnostics…", { error, openSettings: assert.fail,
        copyDiagnostics() { throw fault("clipboardUnavailable", {}); } });

    assert.deepEqual(sent[0].options.buttons, ["Copy Diagnostics…", "Close"]);
    assert.match(sent[1].options.message, /couldn't copy diagnostics/u);
    assert.equal(actions("Copy Diagnostics…", { error, copyDiagnostics() { throw cancelled(); } }).length, 1);
});
