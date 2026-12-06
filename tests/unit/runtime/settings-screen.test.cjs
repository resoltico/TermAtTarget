"use strict";

/*
 * The settings as lists: every setting with what it is set to, then the
 * picked one's values with the current one selected; Done and Back leave
 * without an answer. Every value the core can offer has words here.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const { createSettingsScreen } = require("../../../src/runtime/settings-screen.js");

// Standard Additions' list, answering with the item at `index`, or backing out.
function lists(index = 0) {
    const asked = [];

    return {
        asked,
        chooseFromList(items, options) {
            asked.push({ items, options });
            return index === null ? false : [items[index]];
        }
    };
}

const ROWS = [
    { key: "terminal", value: "ghostty", saved: "ghostty", available: true },
    { key: "folder", value: "ask", saved: null, available: true },
    { key: "link", value: "stay", saved: "stay", available: true }
];

test("the list shows each setting with what it is set to, the first one selected", () => {
    const app = lists(1);

    assert.equal(createSettingsScreen(app, "en").pickSetting(ROWS), "folder");
    assert.deepEqual(app.asked[0], {
        items: ["Terminal app: Ghostty", "When a folder is selected: Ask each time", "When an alias or link is selected: Open where it is"],
        options: {
            withTitle: "Term At Target Settings",
            withPrompt: "Choose a setting to change:",
            defaultItems: ["Terminal app: Ghostty"],
            okButtonName: "Change…",
            cancelButtonName: "Done",
            multipleSelectionsAllowed: false,
            emptySelectionAllowed: false
        }
    });
});

test("a saved value that is not recognised is shown as that, escaped like any name", () => {
    const app = lists();

    createSettingsScreen(app, "en").pickSetting([
        { key: "terminal", value: null, saved: "xterm", available: true },
        { key: "folder", value: null, saved: new Date("2026-01-01T00:00:00Z"), available: true },
        { key: "link", value: null, saved: "a\u202Eb", available: true }
    ]);
    assert.deepEqual(app.asked[0].items, [
        "Terminal app: not recognised (\"xterm\")",
        "When a folder is selected: not recognised (a date, 2026-01-01T00:00:00.000Z)",
        "When an alias or link is selected: not recognised (\"a\\u{202E}b\")"
    ]);
});

test("the setting picked last stays selected, and an unknown one selects the first", () => {
    const app = lists(null);
    const screen = createSettingsScreen(app, "en");

    screen.pickSetting(ROWS, "link");
    screen.pickSetting(ROWS, "nothing");
    assert.deepEqual(app.asked.map(({ options }) => options.defaultItems), [
        ["When an alias or link is selected: Open where it is"], ["Terminal app: Ghostty"]
    ]);
});

test("a terminal app that is not installed says so in its row", () => {
    const app = lists(null);

    createSettingsScreen(app, "en").pickSetting([{ ...ROWS[0], value: "iterm2", saved: "iterm2", available: false }, ...ROWS.slice(1)]);
    assert.equal(app.asked[0].items[0], "Terminal app: iTerm2 (not installed)");
});

test("Done is no setting", () => {
    assert.equal(createSettingsScreen(lists(null), "en").pickSetting(ROWS), null);
});

test("a setting's values are listed in its words, the current one selected", () => {
    const app = lists(2);

    assert.equal(createSettingsScreen(app, "en").pickValue("folder", ["ask", "inside", "parent"], "inside"), "parent");
    assert.deepEqual(app.asked[0], {
        items: ["Ask each time", "Open inside", "Open in parent"],
        options: {
            withTitle: "When a folder is selected",
            withPrompt: "When a folder is selected:",
            defaultItems: ["Open inside"],
            okButtonName: "Use",
            cancelButtonName: "Back",
            multipleSelectionsAllowed: false,
            emptySelectionAllowed: false
        }
    });
});

test("terminal apps are listed by name, and a link's values in a link's words", () => {
    const terminal = lists(1);
    const link = lists(0);
    const screen = createSettingsScreen(terminal, "en");

    assert.equal(screen.pickValue("terminal", ["terminal", "ghostty"], "terminal"), "ghostty");
    assert.deepEqual(terminal.asked[0].items, ["Terminal", "Ghostty"]);
    assert.equal(terminal.asked[0].options.withPrompt, "Open folders in:");
    assert.equal(createSettingsScreen(link, "en").pickValue("link", ["ask", "follow", "stay"], "ask"), "ask");
    assert.deepEqual(link.asked[0].items, ["Ask each time", "Follow it", "Open where it is"]);
    assert.equal(link.asked[0].options.withPrompt, "When an alias or link is selected:");
});

test("with no current value among those offered, nothing is selected", () => {
    const app = lists(0);

    createSettingsScreen(app, "en").pickValue("terminal", ["terminal"], "ghostty");
    createSettingsScreen(app, "en").pickValue("link", ["ask", "follow", "stay"], null);
    assert.deepEqual(app.asked.map(({ options }) => options.defaultItems), [[], []]);
});

test("Back is no value", () => {
    assert.equal(createSettingsScreen(lists(null), "en").pickValue("folder", ["ask"], "ask"), null);
});

test("duplicate labels fault before a setting or value list opens", () => {
    const app = lists();
    const screen = createSettingsScreen(app, "en");
    const unrecognised = { key: "folder", value: null, saved: "???", available: true };

    assert.throws(() => screen.pickSetting([unrecognised, { ...unrecognised }]), { kind: "duplicateLabels", params: {} });
    assert.throws(() => screen.pickValue("folder", ["ask", "ask"], "ask"), { kind: "duplicateLabels", params: {} });
    assert.deepEqual(app.asked, []);
});
