"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createSettingsScreen } = require("../../../src/runtime/settings-screen.js");

const ROWS = [
    { key: "terminal", value: "ghostty", saved: "ghostty", app: { kind: "verified", path: "/Applications/Ghostty.app" } },
    { key: "folder", value: "ask", saved: null, app: null },
    { key: "link", value: "stay", saved: "stay", app: null }
];

function open(answers, { rows = ROWS, current = "inside", build } = {}) {
    const asked = [];
    const saved = [];
    const queue = [...answers];
    const app = {
        chooseFromList(items, options) {
            asked.push({ items, options });
            const index = queue.shift();
            return index === null ? false : [items[index]];
        }
    };
    createSettingsScreen(app, "en", build)({
        rows: () => rows,
        choices: (key) => ({ key, values: ["ask", "inside", "parent"], current }),
        save: (choice, value) => saved.push([choice.key, value])
    });
    return { asked, saved };
}

test("Settings shows the current app, its location and the build", () => {
    const { asked, saved } = open([null], { build: "4.0.0 (payload 123456789012)" });

    assert.deepEqual(asked[0].items, ["Terminal app: Ghostty (verified)", "When a folder is selected: Ask each time",
        "When an alias or link is selected: Open where it is"]);
    assert.equal(asked[0].options.withTitle, "Term At Target Settings · 4.0.0 (payload 123456789012)");
    assert.match(asked[0].options.withPrompt, /Terminal app location: .*Ghostty\.app/u);
    assert.deepEqual(asked[0].options.defaultItems, ["Terminal app: Ghostty (verified)"]);
    assert.deepEqual(saved, []);
});

test("Back keeps focus and only Use saves the selected value", () => {
    const { asked, saved } = open([1, null, 1, 2, null]);

    assert.equal(asked[0].options.withTitle, "Term At Target Settings");
    assert.deepEqual(asked[1], {
        items: ["Ask each time", "Open inside", "Open in parent"],
        options: {
            withTitle: "When a folder is selected", withPrompt: "When a folder is selected:",
            defaultItems: ["Open inside"], okButtonName: "Use", cancelButtonName: "Back",
            multipleSelectionsAllowed: false, emptySelectionAllowed: false
        }
    });
    assert.deepEqual(asked[2].options.defaultItems, ["When a folder is selected: Ask each time"]);
    assert.deepEqual(saved, [["folder", "parent"]]);
});

test("missing and unverified apps are distinct and an unrecognised value is visible", () => {
    for (const [app, label] of [[{ kind: "missing" }, "not installed"],
        [{ kind: "unverified", path: "/Other.app" }, "identity unverified"]]) {
        const { asked } = open([1, null, null], { rows: [{ ...ROWS[0], app },
            { key: "folder", value: null, saved: "a\u202Eb", app: null }], current: null });

        assert.equal(asked[0].items[0], `Terminal app: Ghostty (${label})`);
        assert.equal(asked[0].items[1], 'When a folder is selected: not recognised ("a\\u{202E}b")');
        if (app.kind === "missing") {
            assert.equal(asked[0].options.withPrompt, "Choose a setting to change:");
        } else {
            assert.match(asked[0].options.withPrompt, /^Terminal app location: .*Other\.app/u);
        }
        assert.deepEqual(asked[1].options.defaultItems, []);
    }
});

test("the app's location still appears when it is below other rows", () => {
    const { asked } = open([null], { rows: [ROWS[1], ROWS[0], ROWS[2]] });
    assert.match(asked[0].options.withPrompt, /^Terminal app location: .*Ghostty\.app/u);
});

test("duplicate labels fault before a list opens", () => {
    assert.throws(() => open([], { rows: [ROWS[1], { ...ROWS[1] }] }), { kind: "duplicateLabels", params: {} });
});
