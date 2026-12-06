"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createFailureReport } = require("../../../src/runtime/failure-report.js");
const { failureReport: renderReport } = require("../../../src/core/failure-report.js");
const { NATIVE_OPERATIONS, refuse, fault } = require("../../../src/core/outcomes.js");
const { OUTCOMES } = require("../../../src/core/outcome-definitions.js");
const { CATALOG, SOURCE_LOCALE, render } = require("../../../src/core/messages.js");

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
        [["Select one item at a time", "Term At Target opens one selected item at a time. Select one file or folder and run it again."]]);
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
        message: `The saved value of “When an alias or link is selected”, "unknown", isn't one of Ask each time, Follow it, or Open where it is. ${HINT}`
    });
    assert.equal(failureReport(refuse("settingUnrecognised", { setting: "link", saved: 123 })).message,
        `The saved value of “When an alias or link is selected”, 123, isn't one of Ask each time, Follow it, or Open where it is. ${HINT}`);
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
        message: 'macOS could not inspect "/\u{2068}a\\u{202E}txt\u{2069}".\n\nDetails from macOS: \u{2068}"Bad \\u{202E}txt"\u{2069} (\u{2068}TestDomain\u{2069} 3).'
    });
    assert.deepEqual(failureReport(fault("native", { ...DETAILS, description: null, domain: null, code: null })),
        { heading: GENERAL, message: "macOS could not inspect /\u{2068}x\u{2069}.\n\nmacOS did not provide further details." });
    assert.deepEqual(failureReport(refuse("aliasTargetMissing", { native: { ...DETAILS, operation: "resolveAlias" }, stayOffered: true })), {
        heading: "The alias's original can't be found",
        message: "Set “When an alias or link is selected” to Open where it is in Settings to open the folder containing the alias. " +
            `Run Term At Target again and choose Open Where It Is to open the folder containing the link. ${HINT}`
    });
});

test("a pending launch reports deadline, lost observation, and cleanup separately", () => {
    const params = { terminal: "iterm2", path: "/work", seconds: 10, cause: null, stopped: true, pid: 12, cleanup: [] };
    const message = (changes) => failureReport(refuse("launchUnconfirmed", { ...params, ...changes })).message;
    const start = "iTerm2 was asked to open /\u{2068}work\u{2069}";
    const deadline = "but hadn't confirmed after 10 seconds.";
    const warning = "The window may still appear. Check before running Term At Target again.";

    assert.equal(message({}), `${start} ${deadline} ${warning}`);
    assert.equal(message({ stopped: false }), `${start} ${deadline} ${warning} open (process 12) was told to stop, but may still be running.`);
    assert.equal(message({ stopped: false, pid: null, cause: { failure: new Error("Lost.") }, cleanup: [new Error("Gone.")] }),
        `${start}. ${warning} The status of open could not be read. \u{2068}Lost.\u{2069} open was told to stop, but may still be running. ` +
        "Stopping open also failed. \u{2068}Gone.\u{2069}");
});

function checkDeclarations(view, sample, variants) {
    for (const [kind, declaration] of Object.entries(OUTCOMES)) {
        const { category, parameters, heading, body, remedies } = declaration;
        const construct = category === "refusal" ? refuse : fault;
        const params = Object.fromEntries(parameters.map((name) => [name, sample[name]]));
        assert.ok(failureReport(construct(kind, params)).message.trim(), kind);
        for (const variant of variants) {
            assert.ok(heading(view, variant).trim(), kind);
            assert.ok(body(view, variant).trim(), kind);
            for (const remedy of remedies) {
                remedy(view, variant);
            }
        }
    }
}

test("every declared outcome names real catalog messages and the catalog has no unused entries", () => {
    const ids = new Set([
        "saved.date", "saved.opaque", "start.ready", "start.missing", "start.unrecognised", "chooseFolder.prompt",
        "folder.question", "folder.folder", "folder.package", "folder.via.alias", "folder.via.symlink", "link.alias", "link.symlink",
        ...["settings", "choose", "inside", "parent", "stay", "follow.alias", "follow.symlink"].map((name) => `answer.${name}.action`),
        ...["inside", "parent", "stay", "follow", "ask"].map((name) => `answer.${name}.option`),
        ...["terminal", "folder", "link"].flatMap((name) => [`settings.${name}.label`, `settings.${name}.prompt`]),
        "link.alias.followOnly", "link.symlink.followOnly", "question.unavailable",
        "settings.row", "settings.unrecognised", "settings.notInstalled"
    ]);
    const view = {
        say(id, params) {
            ids.add(id);
            return render("en", id, params);
        },
        path: (path) => path, name: (name) => name, externalDetail: String,
        answer: (name) => name,
        settingLabel: (name) => name,
        valueLabel: (key, value) => value,
        settingDetails: () => ({ label: "Label", saved: '"x"', values: "Yes or No" })
    };
    const sample = {
        ...DETAILS, native: DETAILS, domain: "test", terminal: "terminal", setting: "folder", saved: "bad",
        termination: "exit", seconds: 10, question: "start", stayOffered: true, cause: null, stopped: true, pid: null, cleanup: []
    };
    const variants = [
        sample, { ...sample, termination: "signal" }, { ...sample, native: { ...DETAILS, path: "/target" } },
        { ...sample, stopped: false, pid: 12 }, { ...sample, stopped: false, cause: { failure: "Lost" }, cleanup: ["Failed"] },
        ...Object.values(NATIVE_OPERATIONS).map((operation) => ({ ...sample, operation, description: null }))
    ];

    checkDeclarations(view, sample, variants);

    assert.deepEqual([...ids].sort(), Object.keys(CATALOG[SOURCE_LOCALE]).sort());
});

test("a fixed alias uses Settings and an offered link button requires a rerun", () => {
    const alias = failureReport(refuse("aliasTargetMissing", {
        native: { ...DETAILS, operation: "resolveAlias" }, stayOffered: false
    }));
    const typed = (stayOffered) => failureReport(refuse("linkTargetMissing", { path: "/link", native: DETAILS, stayOffered }));

    assert.doesNotMatch(alias.message, /choose Open Where It Is/iu);
    assert.match(alias.message, /Set “When an alias or link is selected” to Open where it is in Settings/u);
    assert.match(typed(true).message, /Run Term At Target again and choose Open Where It Is/u);
    assert.equal(typed(false).message, "While following the link at /\u{2068}link\u{2069}, Term At Target couldn't find /\u{2068}x\u{2069}. " +
        "Select the link’s containing folder or choose an existing target.");
});

test("missing-file recovery identifies the item and only the link target differs", () => {
    const native = { ...DETAILS, path: "/target", code: 260 };

    for (const [kind, heading, recovery, extra] of [
        ["selectionMissing", "The selected item can't be found", "Select an existing item", {}],
        ["linkTargetMissing", "The link target is missing", "Select the link’s containing folder", { stayOffered: false }],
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

test("signal reports identify the signal number", () => {
    const report = failureReport(refuse("launchFailed", { terminal: "terminal", path: "/work", termination: "signal", code: 11 }));
    assert.match(report.message, /open stopped with signal 11\./u);
});

test("an inaccessible location suggests checking privacy access", () => {
    assert.deepEqual(failureReport(refuse("locationUnreadable", { path: "/work" })), {
        heading: "Term At Target can't read this location",
        message: "macOS denied access to /\u{2068}work\u{2069}. " +
            "Check that Term At Target is allowed to read it in System Settings › Privacy & Security, or choose another item."
    });
});
