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
        reason: "timeout", seconds: 10, question: "start", remedy: "rerunStay", appPath: "/Applications/Terminal.app"
    };

    return [
        sample, { ...sample, remedy: "none" }, { ...sample, remedy: "settingsStay" }, { ...sample, reason: "completion" }, { ...sample, native: { ...DETAILS, path: "/target" } },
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
    const { FOLDER, LINK } = require("../../../src/core/vocabulary.js");
    const files = { home: () => "/", isPackage: (path) => path.endsWith(".app") };

    dialogs.ask({ ...folderQuestion("/work/folder", null, "Terminal", files),
        previews: [{ answer: FOLDER.INSIDE, path: "/physical" }] });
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
    const { startQuestion, groupQuestion } = require("../../../src/core/questions.js");
    const { SETUP } = require("../../../src/core/vocabulary.js");
    const { createQuestions } = require("../../../src/runtime/questions.js");
    const dialogs = createQuestions(APP, SOURCE_LOCALE, "4.0.0");

    for (const setup of Object.values(SETUP)) {
        dialogs.ask(startQuestion("Terminal", setup));
    }

    dialogs.chooseFolder("Terminal");
    dialogs.ask(groupQuestion("/work", "Terminal", "/"));
    renderLocationQuestions(dialogs);
}

function renderSettings() {
    const { SETTINGS } = require("../../../src/core/settings.js");
    const { createSettingsScreen } = require("../../../src/runtime/settings-screen.js");
    const spareRows = [{ key: "terminal", value: "ghostty", app: { kind: "missing" } },
        { key: "terminal", value: "kitty", app: { kind: "unverified", path: "/Applications/kitty.app" } },
        { key: "folder", value: null, saved: new Date(0), app: null },
        { key: "link", value: null, saved: new Uint8Array(), app: null }];

    for (const [key, { values, initial }] of Object.entries(SETTINGS)) {
        const app = { ...APP, chooseFromList(items) { return items.length > 4 ? [items[0]] : false; } };
        let once = true;
        const appStatus = key === "terminal" ? { kind: "verified", path: "/Applications/Terminal.app" } : null;
        const launch = createSettingsScreen(app, SOURCE_LOCALE, "4.0.0");

        launch({ rows() {
            const first = once;
            once = false;
            return first ? [{ key, value: initial, app: appStatus }, ...spareRows] : [{ key, value: initial, app: appStatus }];
        }, choices: () => ({ key, values, current: initial }) });
    }

    createSettingsScreen(APP, SOURCE_LOCALE)({ rows: () => [{ key: "link", value: "ask", app: null }] });
}

function renderDiagnostics() {
    const { createFailureReport } = require("../../../src/runtime/failure-report.js");
    const { copyDiagnostics } = require("../../../src/runtime/diagnostics.js");
    const report = createFailureReport({ ...APP, displayAlert: () => ({ buttonReturned: "Copy Diagnostics…" }) }, SOURCE_LOCALE, {
        build: "4.0.0",
        copyDiagnostics(error) {
            const ns = {
                NSProcessInfo: { processInfo: { operatingSystemVersionString: "27.3.1" } },
                NSRunningApplication: { currentApplication: { executableArchitecture: 16777228 } },
                NSPasteboardContentsCurrentHostOnly: 1,
                NSPasteboard: { generalPasteboard: { prepareForNewContentsWithOptions: () => undefined, setStringForType: () => true } }
            };
            copyDiagnostics(APP, { ns, objc: { unwrap: (value) => value } }, { locale: SOURCE_LOCALE, build: "4.0.0" }, error);
        }
    });
    report(new Error("Unexpected."));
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
    renderDiagnostics();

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
