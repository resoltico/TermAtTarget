"use strict";

const { LINK, terminalApp } = require("./vocabulary.js");

const showPath = ({ path }, view) => ({ path: view.path(path) });
const showTerminal = ({ terminal }) => ({ terminal: terminalApp(terminal).name });
const showLocation = (params, view) => ({ ...showTerminal(params), ...showPath(params, view) });

function nativeBody(view, { operation, path, domain, code, description }) {
    const { say, name } = view;
    const message = say(`native.${operation}.message`, showPath({ path }, view));
    const detail = description === null
        ? say("native.noDetails")
        : say("native.detail", { domain: name(domain), code, description: name(description) });

    return `${message}\n\n${detail}`;
}

function launchPending(view, { terminal, path, seconds, reason }) {
    const { say } = view;
    const location = showLocation({ terminal, path }, view);
    const opening = reason === "timeout"
        ? say("launchUnconfirmed.deadline", { ...location, seconds })
        : say("launchUnconfirmed.message", location);
    return [opening, say("launchUnconfirmed.warning")].join(" ");
}

const message = (id, values) => values === undefined
    ? (view) => view.say(id)
    : (view, params) => view.say(id, values(params, view));
const changeSettings = message("settings.changeHint");
const MISSING_TARGET_REMEDY = Object.freeze({ RERUN_STAY: "rerunStay", SETTINGS_STAY: "settingsStay", NONE: "none" });
const missingTargetRemedy = (fixMessage) => (view, { remedy }) => {
    switch (remedy) {
        case MISSING_TARGET_REMEDY.RERUN_STAY:
            return view.say("missingTarget.rerunStay", { action: view.answer(LINK.STAY) });
        case MISSING_TARGET_REMEDY.SETTINGS_STAY:
            return view.say("missingTarget.settingsStay", {
                label: view.settingLabel("link"), option: view.valueLabel("link", LINK.STAY)
            });
        case MISSING_TARGET_REMEDY.NONE:
            return view.say(fixMessage);
        default:
            throw new RangeError(`Unknown missing target remedy: ${remedy}`);
    }
};

const NATIVE_DETAILS = ["operation", "path", "domain", "code", "description"];
const generalHeading = message("failure.heading");

const refusal = (parameters, heading, body, ...remedies) => ({
    category: "refusal", parameters, heading, body, remedies
});
const fault = (parameters, body) => ({
    category: "fault", parameters, heading: generalHeading, body, remedies: []
});

const pathRefusal = (kind) => refusal(["path"], message(`${kind}.summary`), message(`${kind}.message`, showPath));
const simpleRefusal = (kind) => refusal([], message(`${kind}.summary`), message(`${kind}.message`));

const OUTCOMES = Object.freeze({
    pathNotText: simpleRefusal("pathNotText"),
    pathNotLocalURL: simpleRefusal("pathNotLocalURL"),
    pathEncodedSeparator: simpleRefusal("pathEncodedSeparator"),
    pathBadEncoding: simpleRefusal("pathBadEncoding"),
    pathTooLong: pathRefusal("pathTooLong"),
    pathRelative: simpleRefusal("pathRelative"),
    pathDotComponent: simpleRefusal("pathDotComponent"),
    multipleSelection: simpleRefusal("multipleSelection"),
    slashedFile: pathRefusal("slashedFile"),
    slashedLinkToFile: pathRefusal("slashedLinkToFile"),
    tooManyLinks: pathRefusal("tooManyLinks"),
    linkThroughFile: pathRefusal("linkThroughFile"),
    settingUnrecognised: refusal(["setting", "saved"],
        message("settingUnrecognised.summary", ({ setting }, view) => ({ label: view.settingLabel(setting) })),
        message("settingUnrecognised.message", ({ setting, saved }, view) => view.settingDetails(setting, saved)), changeSettings),
    noTerminalInstalled: simpleRefusal("noTerminalInstalled"),
    terminalMissing: refusal(["terminal"], message("terminalMissing.summary", showTerminal),
        message("terminalMissing.message", showTerminal), changeSettings),
    terminalUnverified: refusal(["terminal", "appPath"], message("terminalUnverified.summary", showTerminal),
        message("terminalUnverified.message", ({ terminal, appPath }, view) => ({
            ...showTerminal({ terminal }), appPath: view.path(appPath)
        })), changeSettings),
    terminalReadsVariables: refusal(["terminal", "path"],
        message("terminalReadsVariables.summary", showTerminal), message("terminalReadsVariables.message", showLocation),
        changeSettings),
    terminalNeedsReadableFolder: refusal(["terminal", "path"],
        message("terminalNeedsReadableFolder.summary", showTerminal), message("terminalNeedsReadableFolder.message", showLocation),
        changeSettings),
    selectionMissing: refusal(["path", "native"], message("selectedItemMissing.summary"), message("selectionMissing.message", showPath)),
    linkTargetMissing: refusal(["path", "native", "remedy"], message("linkTargetMissing.summary"),
        (view, { path, native }) => path === native.path
            ? view.say("linkTargetMissing.message", showPath({ path }, view))
            : view.say("linkTargetMissing.missingPath", { ...showPath({ path }, view), missing: view.path(native.path) }), missingTargetRemedy("linkTargetMissing.fix")),
    destinationMissing: refusal(["path", "native"], message("destinationMissing.summary"), message("destinationMissing.message", showPath)),
    itemGone: refusal([], message("selectedItemMissing.summary"), message("itemGone.message")),
    unusableInput: simpleRefusal("unusableInput"),
    aliasTargetMissing: refusal(["path", "native", "remedy"], message("aliasTargetMissing.summary"),
        message("aliasTargetMissing.originalMissing", showPath), missingTargetRemedy("aliasTargetMissing.fix")),
    locationUnreadable: refusal(["path"],
        message("locationUnreadable.summary"), message("locationUnreadable.message", showPath), message("locationUnreadable.permissions")),
    aliasTargetNotLocal: pathRefusal("aliasTargetNotLocal"),
    destinationGone: pathRefusal("destinationGone"),
    destinationChanged: pathRefusal("destinationChanged"),
    destinationIdentityUnavailable: pathRefusal("destinationIdentityUnavailable"),
    destinationNotEnterable: pathRefusal("destinationNotEnterable"),
    launchUnconfirmed: refusal(["terminal", "path", "seconds", "reason"],
        message("launchUnconfirmed.summary"), launchPending),
    launchFailed: refusal(["terminal", "path", "domain", "code"], message("launchFailed.summary", showTerminal),
        (view, params) => view.say("launchFailed.message", {
            ...showLocation(params, view), domain: view.name(params.domain), code: params.code
        })),
    invalidAnswer: fault(["question"], message("invalidAnswer.message")),
    tooManyAnswers: fault(["question"], message("tooManyAnswers.message")),
    duplicateLabels: fault([], message("duplicateLabels.message")),
    unknownItemKind: fault(["path"], message("unknownItemKind.message", showPath)),
    relativeResolutionPath: fault(["path"], message("relativeResolutionPath.message", showPath)),
    native: fault(NATIVE_DETAILS, nativeBody),
    permissionDenied: fault(NATIVE_DETAILS, nativeBody),
    pathInvalidName: fault(NATIVE_DETAILS, nativeBody),
    pathLengthExceeded: fault(NATIVE_DETAILS, nativeBody),
    symlinkLoop: fault(NATIVE_DETAILS, nativeBody),
    fileMissing: fault(NATIVE_DETAILS, nativeBody),
    aliasUnresolved: fault(NATIVE_DETAILS, nativeBody),
    preferencesUnavailable: fault(["domain"], message("preferencesUnavailable.message", ({ domain }) => ({ domain }))),
    clipboardUnavailable: fault([], message("clipboardUnavailable.message")),
    missingFileType: fault(["path"], message("missingFileType.message", showPath)),
    missingResourceValue: fault(["path"], message("missingResourceValue.message", showPath)),
    shortcutsInput: fault([], message("shortcutsInput.message"))
});

module.exports = { OUTCOMES, generalHeading, MISSING_TARGET_REMEDY };
