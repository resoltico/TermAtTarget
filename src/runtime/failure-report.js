"use strict";

const { failureReport, offersSettings } = require("../core/failure-report.js");
const { isCancellation } = require("../core/outcomes.js");
const { answerLabel, START } = require("../core/vocabulary.js");
const { interfaceText } = require("./interface-messages.js");
const { alert, alertChoice } = require("./standard-additions.js");

function createFailureReport(app, locale, { build, openSettings, copyDiagnostics } = {}) {
    const settings = answerLabel(locale, START.SETTINGS);
    const diagnostics = interfaceText(locale, "diagnostics.review");

    function report(error) {
        const { heading, message } = failureReport(locale, error);
        const text = build === undefined ? message : `${message}\n\n${interfaceText(locale, "dialog.buildTitle", { build })}`;
        return { heading, text };
    }

    function recovery(error) {
        const actions = [];
        if (openSettings !== undefined && offersSettings(error)) {
            actions.push(settings);
        }
        if (copyDiagnostics !== undefined) {
            actions.push(diagnostics);
        }
        return actions;
    }

    function follow(chosen, error) {
        try {
            if (chosen === settings) {
                openSettings();
            } else if (chosen === diagnostics) {
                copyDiagnostics(error);
            }
        } catch (failure) {
            if (!isCancellation(failure)) {
                const next = report(failure);

                alert(app, locale, next.heading, next.text);
            }
        }
    }
    return (error) => {
        const { heading, text } = report(error);
        const actions = recovery(error);

        if (actions.length === 0) {
            alert(app, locale, heading, text);
            return;
        }

        const chosen = alertChoice(app, locale, { summary: heading, message: text, actions });
        follow(chosen, error);
    };
}

module.exports = { createFailureReport };
