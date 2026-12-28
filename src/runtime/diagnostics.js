"use strict";

const { fault, isCancellation } = require("../core/outcomes.js");
const { failureDiagnostics } = require("../core/failure-report.js");
const { interfaceText } = require("./interface-messages.js");
const { ask } = require("./standard-additions.js");

// Mach CPU types for the running Shortcuts host, when AppKit can identify it.
const ARCHITECTURES = Object.freeze({ 16777228: "arm64", 16777223: "x86_64" });
const JSON_INDENT = 2;

function diagnosticsText(bridge, build, error) {
    const { ns, objc } = bridge;
    const os = String(objc.unwrap(ns.NSProcessInfo.processInfo.operatingSystemVersionString));
    const architecture = ARCHITECTURES[ns.NSRunningApplication.currentApplication.executableArchitecture] ?? "unknown";
    return JSON.stringify({ build, os, architecture, ...failureDiagnostics(error) }, null, JSON_INDENT);
}

function writeClipboard(ns, text) {
    const options = Number(ns.NSPasteboardContentsCurrentHostOnly);
    if (!options) {
        throw fault("clipboardUnavailable", {});
    }

    const clipboard = ns.NSPasteboard.generalPasteboard;
    clipboard.prepareForNewContentsWithOptions(options);
    if (!clipboard.setStringForType(text, ns.NSPasteboardTypeString)) {
        throw fault("clipboardUnavailable", {});
    }
}

function copyDiagnostics(app, bridge, { locale, build }, error) {
    const text = diagnosticsText(bridge, build, error);
    const preview = interfaceText(locale, "diagnostics.preview");
    const copy = interfaceText(locale, "diagnostics.copy");

    try {
        ask(app, locale, `${preview}\n\n${text}`, { usual: copy });
    } catch (failure) {
        if (isCancellation(failure)) {
            return;
        }

        throw failure;
    }

    writeClipboard(bridge.ns, text);
}

module.exports = { copyDiagnostics };
