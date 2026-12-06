"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const messages = require("../../../src/core/messages.js");

const { SOURCE_LOCALE, CATALOG } = messages;
const DETAILS = { operation: "inspect", path: "/work", domain: "TestDomain", code: 3, description: "Test detail." };
const APP = {
    displayDialog(text, options) {
        return { buttonReturned: options.defaultButton };
    },
    chooseFolder() {
        return "/work";
    },
    chooseFromList() {
        return false;
    },
    displayAlert: () => undefined
};

function outcomeSamples(operations) {
    const sample = {
        ...DETAILS, native: DETAILS, terminal: "terminal", setting: "folder", saved: "unknown",
        termination: "exit", seconds: 10, question: "start", remedy: "rerunStay", cause: null, stopped: true, pid: null, cleanup: []
    };

    return [
        sample, { ...sample, remedy: "none" }, { ...sample, remedy: "settingsStay" }, { ...sample, termination: "signal" }, { ...sample, native: { ...DETAILS, path: "/target" } },
        { ...sample, stopped: false, pid: 12 }, { ...sample, stopped: false, cause: { failure: "Lost" }, cleanup: ["Failed"] },
        ...Object.values(operations).map((operation) => ({ ...sample, operation, description: null }))
    ];
}

function renderOutcomes() {
    const { OUTCOMES } = require("../../../src/core/outcome-definitions.js");
    const { NATIVE_OPERATIONS, refuse, fault } = require("../../../src/core/outcomes.js");
    const report = require("../../../src/runtime/failure-report.js").createFailureReport(APP, SOURCE_LOCALE);

    const samples = outcomeSamples(NATIVE_OPERATIONS);

    for (const [kind, { category, parameters }] of Object.entries(OUTCOMES)) {
        const construct = category === "refusal" ? refuse : fault;

        for (const sample of samples) {
            const params = Object.fromEntries(parameters.map((name) => [name, sample[name]]));

            report(construct(kind, params));
        }
    }

    report(new Error("Unexpected."));
}

function renderLocationQuestions(dialogs) {
    const { folderQuestion, linkQuestion } = require("../../../src/core/questions.js");
    const { refuse } = require("../../../src/core/outcomes.js");
    const { LINK } = require("../../../src/core/vocabulary.js");
    const files = { home: () => "/", isPackage: (path) => path.endsWith(".app") };

    dialogs.ask(folderQuestion("/work/folder", null, "Terminal", files));
    for (const kind of ["alias", "symlink"]) {
        dialogs.ask(folderQuestion("/work/Example.app", kind, "Terminal", files));
        const asked = linkQuestion("/work/link", kind, "Terminal", files);

        dialogs.ask(asked);
        dialogs.ask({
            ...asked,
            answers: [LINK.FOLLOW],
            omission: { answer: LINK.STAY, failure: refuse("destinationNotEnterable", { path: "/work" }) }
        });
    }
}

function renderQuestions() {
    const { startQuestion } = require("../../../src/core/questions.js");
    const { SETUP } = require("../../../src/core/vocabulary.js");
    const { createQuestions } = require("../../../src/runtime/questions.js");
    const dialogs = createQuestions(APP, SOURCE_LOCALE);

    for (const setup of Object.values(SETUP)) {
        dialogs.ask(startQuestion("Terminal", setup));
    }

    dialogs.chooseFolder("Terminal");
    renderLocationQuestions(dialogs);
}

function renderSettings() {
    const { KEYS, SETTINGS } = require("../../../src/core/settings.js");
    const { createSettingsScreen } = require("../../../src/runtime/settings-screen.js");
    const screen = createSettingsScreen(APP, SOURCE_LOCALE);

    screen.pickSetting([
        ...KEYS.map((key) => ({ key, value: SETTINGS[key].initial, available: true })),
        { key: "terminal", value: "ghostty", available: false },
        { key: "folder", value: null, saved: new Date(0) },
        { key: "link", value: null, saved: new Uint8Array() }
    ]);

    for (const [key, { values, initial }] of Object.entries(SETTINGS)) {
        screen.pickValue(key, values, initial);
    }
}

test("production message owners render every declared catalog entry", ({ mock }) => {
    // Capture calls through the real renderer before importing the owners.
    const realRender = messages.render;
    const used = new Map([[CATALOG, new Set()]]);

    mock.method(messages, "render", (locale, id, params, catalog = CATALOG) => {
        const rendered = realRender(locale, id, params, catalog);

        assert.ok(rendered.trim(), `Empty message: ${id}`);
        if (!used.has(catalog)) {
            used.set(catalog, new Set());
        }
        used.get(catalog).add(id);
        return rendered;
    });

    renderOutcomes();
    renderQuestions();
    renderSettings();

    for (const [catalog, ids] of used) {
        assert.deepEqual([...ids].sort(), Object.keys(catalog[SOURCE_LOCALE]).sort());
    }
});

function assertCatalogVoice(catalog) {
    for (const entries of Object.values(catalog)) {
        for (const [id, text] of Object.entries(entries)) {
            assert.doesNotMatch(text, /\b(?:cannot|could not|directory)\b|\u2019/iu, id);
        }
    }
}

test("both message catalogs use one catalog voice", () => {
    const { CATALOG: interfaceCatalog } = require("../../../src/runtime/interface-messages.js");

    assertCatalogVoice(CATALOG);
    assertCatalogVoice(interfaceCatalog);
    for (const text of ["cannot", "could not", "directory", "can\u2019t"]) {
        assert.throws(() => assertCatalogVoice({ en: { example: text } }), { message: "example" });
    }
});
