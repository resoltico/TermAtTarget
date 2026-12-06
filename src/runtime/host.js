"use strict";

const { createFoundation } = require("./foundation.js");
const { SOURCE_LOCALE } = require("../core/messages.js");
const { createQuestions } = require("./questions.js");
const { createSettingsScreen } = require("./settings-screen.js");
const { createPreferences } = require("./preferences.js");
const { createTerminalApps } = require("./terminal-apps.js");
const { createFailureReport } = require("./failure-report.js");
const { PREFERENCES_DOMAIN } = require("./executables.js");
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

function createMacHost() {
    ObjC.import("Foundation");
    ObjC.import("AppKit");

    const app = Application.currentApplication();

    app.includeStandardAdditions = true;

    const bridge = { ns: $, objc: ObjC, outParameter, now };
    const locale = SOURCE_LOCALE;
    const readPath = (value) => pathOf(bridge, value);
    const { ask, chooseFolder } = createQuestions(app, locale);

    return {
        workflow: {
            files: createFoundation(bridge),
            preferences: createPreferences(bridge, PREFERENCES_DOMAIN),
            terminals: createTerminalApps(bridge),
            ask,
            chooseFolder: (terminal) => readPath(chooseFolder(terminal)),
            settingsScreen: createSettingsScreen(app, locale)
        },
        readSelection: (input) => readSelection(input, readPath),
        locale,
        report: createFailureReport(app, locale)
    };
}

module.exports = { createMacHost };
