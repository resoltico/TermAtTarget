"use strict";

const { failureReport } = require("../core/failure-report.js");
const { execute } = require("../core/workflow.js");
const { createMacHost } = require("./host.js");

const QUIET_OUTCOMES = new Set(["handedOff", "cancelled", "settingsClosed"]);

function finish(outcome) {
    if (outcome.kind === "refused") {
        throw outcome.refusal;
    }

    if (!QUIET_OUTCOMES.has(outcome.kind)) {
        throw new TypeError(`Unrecognised workflow outcome: ${outcome.kind}.`);
    }
}

function shortcutError(locale, error) {
    try {
        const { heading, message } = failureReport(locale, error);

        return new Error(`${heading}\n\n${message}`);
    } catch {
        return error;
    }
}

/*
 * A run that fails is told in an alert and then ends, so Shortcuts has
 * nothing more to say about it. If the alert cannot be shown, the failure is
 * rendered as text for Shortcuts to show instead.
 */
function run(input, build) {
    const host = createMacHost(build);

    try {
        finish(execute(host.readSelection(input), host.workflow));
    } catch (error) {
        try {
            host.report(error);
        } catch {
            throw shortcutError(host.locale, error);
        }
    }

    return [];
}

module.exports = { run };
