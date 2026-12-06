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
    assert.deepEqual(reported(new Error("Unexpected failure.")), [[GENERAL, "Unexpected failure."]]);
    assert.deepEqual(reported("native text"), [[GENERAL, "native text"]]);
    assert.deepEqual(reported(null), [[GENERAL, "null"]]);
    assert.deepEqual(reported({ message: 0 }), [[GENERAL, "[object Object]"]]);
});

test("full paths in an actual alert expose bidi controls that JSON spelling keeps invisible", () => {
    const path = "/Users/test/\u202Etxt.exe/";
    const refusal = refuse("slashedFile", { path });
    const expected = '"/Users/test/\\u{202E}txt.exe/" ends in "/", but it names a file, not a folder.';

    assert.deepEqual(reported(refusal), [["The selected path names a file", expected]]);
    assert.equal(refusal.params.path, path);
    assert.throws(() => assert.equal(`${JSON.stringify(path)} ends in "/", but it names a file, not a folder.`, expected),
        { code: "ERR_ASSERTION" });
});

test("the settings hint and parent remedy follow the declared remedies", () => {
    const report = (parentOfferedAndUsable) => failureReport(refuse("terminalReadsVariables", {
        terminal: "kitty", path: "/some/$folder", parentOfferedAndUsable
    }));
    const base = 'kitty reads "$" in a folder\'s path as the start of a variable, so it would open somewhere other than /some/$folder. ' +
        "Choose another terminal app for this folder.";

    assert.deepEqual(report(true), {
        heading: "kitty can't open this folder",
        message: `${base} The parent folder is available to kitty. Run Term At Target again and choose Open in Parent. ${HINT}`
    });
    assert.deepEqual(report(false), { heading: "kitty can't open this folder", message: `${base} ${HINT}` });
    assert.deepEqual(failureReport(refuse("settingUnrecognised", { setting: "link", saved: "unknown" })), {
        heading: "The saved value of “When a Finder alias is selected” isn't recognised",
        message: `The saved value of “When a Finder alias is selected”, "unknown", isn't one of Ask each time, Follow the alias, or Open where it is. ${HINT}`
    });
    assert.equal(failureReport(refuse("settingUnrecognised", { setting: "link", saved: 123 })).message,
        `The saved value of “When a Finder alias is selected”, 123, isn't one of Ask each time, Follow the alias, or Open where it is. ${HINT}`);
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
        message: 'macOS could not inspect "/a\\u{202E}txt".\n\nDetails from macOS: "Bad \\u{202E}txt" (TestDomain 3).'
    });
    assert.deepEqual(failureReport(fault("native", { ...DETAILS, description: null, domain: null, code: null })),
        { heading: GENERAL, message: "macOS could not inspect /x.\n\nmacOS did not provide further details." });
    assert.deepEqual(failureReport(refuse("aliasTargetMissing", { native: { ...DETAILS, operation: "resolveAlias" }, stayOffered: true })), {
        heading: "The alias's original can't be found",
        message: "Set Finder aliases to Open where it is in the settings to open the folder containing the alias. " +
            `Run Term At Target again and choose Open Where It Is to open the folder containing the link. ${HINT}`
    });
});

test("a pending launch reports deadline, lost observation, and cleanup separately", () => {
    const params = { terminal: "iterm2", path: "/work", cause: null, stopped: true, pid: 12, cleanup: [] };
    const message = (changes) => failureReport(refuse("launchUnconfirmed", { ...params, ...changes })).message;
    const start = "iTerm2 was asked to open /work. The window may still appear. Term At Target made one attempt.";
    const deadline = "The request was still pending at the deadline.";

    assert.equal(message({}), `${start} ${deadline}`);
    assert.equal(message({ stopped: false }), `${start} ${deadline} open (process 12) was told to stop, but may still be running.`);
    assert.equal(message({ stopped: false, pid: null, cause: { failure: new Error("Lost.") }, cleanup: [new Error("Gone.")] }),
        `${start} The status of open could not be read. Lost. open was told to stop, but may still be running. Stopping open also failed. Gone.`);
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
        status: 1, question: "start", stayOffered: true, parentOfferedAndUsable: true, cause: null, stopped: true, pid: null, cleanup: []
    };
    const variants = [
        sample, { ...sample, native: { ...DETAILS, path: "/target" } },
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
    assert.match(alias.message, /Set Finder aliases to Open where it is in the settings/u);
    assert.match(typed(true).message, /Run Term At Target again and choose Open Where It Is/u);
    assert.doesNotMatch(typed(false).message, /choose Open Where It Is/iu);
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
        assert.ok(report.message.includes("/received"), report.message);
        assert.ok(report.message.includes(recovery), report.message);
        assert.doesNotMatch(report.message, /Details from macOS|Folder missing/u);
        assert.equal(report.message.includes("/target"), kind === "linkTargetMissing");
    }
});
