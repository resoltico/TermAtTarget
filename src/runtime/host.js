"use strict";

const { createFoundation } = require("./foundation.js");
const { SOURCE_LOCALE: locale } = require("../core/messages.js");
const { settingsEditor } = require("../core/settings-editor.js");
const { createQuestions } = require("./questions.js");
const { createSettingsScreen } = require("./settings-screen.js");
const { createPreferences, PREFERENCES_DOMAIN } = require("./preferences.js");
const { createTerminalApps } = require("./terminal-apps.js");
const { createFailureReport } = require("./failure-report.js");
const { copyDiagnostics } = require("./diagnostics.js");
const { pathOf } = require("./given-path.js");
const { readSelection } = require("./shortcuts-input.js");

/*
 * Assemble the workflow's ports and the Shortcuts entry points once per run.
 * AppKit supplies NSWorkspace for checking whether a terminal is installed.
 */

// A fresh Objective-C out-parameter. Why this is $() and not Ref() is in
// bridge.js: the Ref() form crashes osascript on macOS.
function outParameter() {
    return $();
}

// Seconds since the Mac started: a clock no wall-clock change can move.
function now() {
    return $.NSProcessInfo.processInfo.systemUptime;
}

function openBridge() {
    ObjC.import("Foundation");
    ObjC.import("AppKit");
    ObjC.import("Security");
    ObjC.import("CoreFoundation");

    return { ns: $, objc: ObjC, outParameter, now };
}

function createMacHost(build) {
    const bridge = openBridge();
    const app = Application.currentApplication();

    app.includeStandardAdditions = true;

    const readPath = (value) => pathOf(bridge, value);
    const { ask, chooseFolder } = createQuestions(app, locale, build);
    const preferences = createPreferences(bridge, PREFERENCES_DOMAIN);
    const terminals = createTerminalApps(bridge);
    const settingsScreen = createSettingsScreen(app, locale, build);
    const openSettings = (saved) => settingsScreen(settingsEditor(saved, preferences, terminals));

    return {
        workflow: {
            files: createFoundation(bridge),
            preferences,
            terminals,
            ask,
            chooseFolder: (terminal) => readPath(chooseFolder(terminal)),
            openSettings
        },
        readSelection: (input) => readSelection(input, readPath),
        locale,
        report: createFailureReport(app, locale, {
            build,
            openSettings: () => openSettings(preferences.load()),
            copyDiagnostics: (error) => copyDiagnostics(app, bridge, { locale, build }, error)
        })
    };
}

module.exports = { createMacHost };
