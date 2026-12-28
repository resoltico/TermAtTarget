"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { settingsEditor } = require("../../../src/core/settings-editor.js");

const NOTHING_SAVED = { terminal: null, folder: null, link: null };
const VERIFIED = { kind: "verified", path: "/Applications/Terminal.app" };
const UNVERIFIED = { kind: "unverified", path: "/Applications/Other.app" };
const MISSING = { kind: "missing" };

function editor(saved = NOTHING_SAVED, status = () => VERIFIED) {
    const writes = [];
    const model = settingsEditor(saved, { save: (...args) => writes.push(args) }, { status });

    return { ...model, writes };
}

test("lists current settings and the selected app's verification status", () => {
    const model = editor({ terminal: "ghostty", folder: null, link: "LINK" }, () => UNVERIFIED);

    assert.deepEqual(model.rows(), [
        { key: "terminal", value: "ghostty", saved: "ghostty", app: UNVERIFIED },
        { key: "folder", value: "ask", saved: null, app: null },
        { key: "link", value: null, saved: "LINK", app: null }
    ]);
    assert.equal(editor({ ...NOTHING_SAVED, terminal: "unknown" }).rows()[0].app, null);
});

test("only verified apps are offered and other settings do not depend on apps", () => {
    const model = editor(NOTHING_SAVED, (id) => id === "ghostty" ? VERIFIED : MISSING);

    assert.deepEqual(model.choices("terminal"), { key: "terminal", values: ["ghostty"], current: "terminal" });
    assert.deepEqual(model.choices("link"), { key: "link", values: ["ask", "follow", "stay"], current: "ask" });
    assert.throws(() => editor(NOTHING_SAVED, () => MISSING).choices("terminal"), { kind: "noTerminalInstalled" });
});

test("saving a folder or link preference updates the value without consulting terminals", () => {
    const saved = { ...NOTHING_SAVED, link: "LINK" };
    const model = editor(saved, assert.fail);
    const choice = model.choices("link");

    assert.equal(choice.current, null);
    model.save(choice, "stay");
    assert.deepEqual(model.writes, [["link", "stay"]]);
    assert.equal(model.choices("link").current, "stay");
    assert.equal(saved.link, "LINK");
});

test("validates keys and accepts only known values that were offered", () => {
    const model = editor(NOTHING_SAVED, (id) => id === "terminal" ? VERIFIED : MISSING);

    assert.throws(() => model.choices("constructor"), { kind: "invalidAnswer", params: { question: "setting" } });
    const invalidValue = { kind: "invalidAnswer", params: { question: "settingValue" } };
    assert.throws(() => model.save(model.choices("terminal"), "ghostty"), invalidValue);
    assert.throws(() => model.save({ key: "link", values: ["parent"] }, "parent"), invalidValue);
    assert.deepEqual(model.writes, []);
});

test("a terminal must still be verified when the setting is saved", () => {
    const expected = [[MISSING, { kind: "terminalMissing", params: { terminal: "terminal" } }],
        [UNVERIFIED, { kind: "terminalUnverified", params: { terminal: "terminal", appPath: UNVERIFIED.path } }]];

    for (const [changed, error] of expected) {
        let status = VERIFIED;
        const model = editor(NOTHING_SAVED, () => status);
        const choice = model.choices("terminal");

        status = changed;
        assert.throws(() => model.save(choice, "terminal"), error);
        assert.deepEqual(model.writes, []);
    }

});

test("saving a verified app records the stable app identifier", () => {
    const model = editor();
    model.save(model.choices("terminal"), "iterm2");
    assert.deepEqual(model.writes, [["terminal", "iterm2"]]);
});
