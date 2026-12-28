"use strict";

const { selectedPath } = require("./paths.js");
const { isCancellation, isFault, isRefusal, refuse } = require("./outcomes.js");
const { askAnswer, startQuestion } = require("./questions.js");
const { destination, commonDestination } = require("./plan.js");
const { START, SETUP, terminalApp } = require("./vocabulary.js");
const { KEYS, knownSetting, settingsFrom } = require("./settings.js");

/*
 * One run: read what was selected and the saved settings, decide where the
 * terminal app opens, check it is still a folder that can be entered, and ask
 * the app to open there. A run given nothing first asks whether to choose a
 * folder or change the settings -- or, when a saved setting is not recognised
 * or the chosen app is not installed, says so and offers only the settings,
 * which is how either is put right.
 *
 * The host is a set of ports: `files`, the filesystem; `preferences`, the
 * saved settings; `terminals`, the apps; `ask` and `chooseFolder`, the questions; and
 * `openSettings`, the settings editor.
 *
 * Runs are independent apart from the settings: nothing else is written and
 * no state is kept. A cancelled question ends the run quietly; anything else
 * thrown is thrown on as itself, even a value that is falsy.
 */

function setupOf(saved, terminals) {
    if (KEYS.some((key) => knownSetting(key, saved[key]) === null)) {
        return SETUP.UNRECOGNISED;
    }

    const { kind } = terminals.status(knownSetting("terminal", saved.terminal));
    if (kind === "verified") {
        return SETUP.READY;
    }

    return kind === "missing" ? SETUP.MISSING : SETUP.UNVERIFIED;
}

function wantsSettings(saved, host) {
    const setup = setupOf(saved, host.terminals);
    const terminal = terminalApp(knownSetting("terminal", saved.terminal));
    return askAnswer(startQuestion(terminal?.name ?? null, setup), host.ask) === START.SETTINGS;
}

function verifiedTerminal(id, terminals) {
    const terminal = terminalApp(id);
    const { kind, path } = terminals.status(id);
    if (kind === "missing") {
        throw refuse("terminalMissing", { terminal: id });
    }

    if (kind !== "verified") {
        throw refuse("terminalUnverified", { terminal: id, appPath: path });
    }

    return terminal;
}

function open(selections, saved, host) {
    const settings = settingsFrom(saved);
    const terminal = verifiedTerminal(settings.terminal, host.terminals);
    const request = { ask: host.ask, chooseFolder: () => host.chooseFolder(terminal.name) };
    const path = selections.length > 1
        ? commonDestination(selections, terminal, host.files, request.ask)
        : destination(selections[0] ?? null, settings, host.files, request);
    const openRequest = { terminal: terminal.id, path };
    host.terminals.launch(openRequest);
    return { kind: "handedOff", ...openRequest };
}

function runSelection(input, host) {
    const selections = input.map(selectedPath);
    const saved = host.preferences.load();

    if (selections.length === 0 && wantsSettings(saved, host)) {
        host.openSettings(saved);
        return { kind: "settingsClosed" };
    }

    return open(selections, saved, host);
}

function filesystemRefusal(error) {
    if (!isFault(error)) {
        return null;
    }

    switch (error.kind) {
        case "permissionDenied":
            return refuse("locationUnreadable", { path: error.params.path });
        case "pathInvalidName":
        case "pathLengthExceeded":
            return refuse("pathTooLong", { path: error.params.path });
        default:
            return null;
    }
}

function execute(input, host) {
    try {
        return runSelection(input, host);
    } catch (error) {
        if (isCancellation(error)) {
            return { kind: "cancelled" };
        }

        const refusal = isRefusal(error) ? error : filesystemRefusal(error);

        if (refusal !== null) {
            return { kind: "refused", refusal };
        }

        throw error;
    }
}

module.exports = { execute };
