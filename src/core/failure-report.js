"use strict";

const { render } = require("./messages.js");
const { isFault, isRefusal } = require("./outcomes.js");
const { OUTCOMES, generalHeading } = require("./outcome-definitions.js");
const { presentName, presentPath } = require("./present.js");
const { answerLabel } = require("./vocabulary.js");
const { SETTINGS, formatSaved, settingLabel, valueLabel } = require("./settings.js");

function externalDetail(error) {
    const text = error && typeof error.message === "string" ? error.message : String(error);

    return presentName(text);
}

function reportView(locale) {
    return {
        externalDetail, name: presentName, path: presentPath,
        say: (id, params) => render(locale, id, params),
        answer: (answer) => answerLabel(locale, answer),
        settingLabel: (key) => settingLabel(locale, key),
        valueLabel: (key, value) => valueLabel(locale, key, value),
        settingDetails(setting, saved) {
            const names = SETTINGS[setting].values.map((value) => valueLabel(locale, setting, value));

            return {
                label: settingLabel(locale, setting),
                saved: formatSaved(saved, locale),
                values: new Intl.ListFormat(locale, { type: "disjunction" }).format(names)
            };
        }
    };
}

function failureReport(locale, error) {
    const view = reportView(locale);

    if (isRefusal(error) || isFault(error)) {
        const { heading, body, remedies } = OUTCOMES[error.kind];
        const sentences = [body(view, error.params), ...remedies.map((remedy) => remedy(view, error.params))];

        return { heading: heading(view, error.params), message: sentences.filter((sentence) => sentence !== null).join(" ") };
    }

    return { heading: generalHeading(view), message: externalDetail(error) };
}

function refusalBody(locale, refusal) {
    return OUTCOMES[refusal.kind].body(reportView(locale), refusal.params);
}

module.exports = { failureReport, refusalBody };
