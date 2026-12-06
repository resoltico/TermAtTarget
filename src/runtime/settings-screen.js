"use strict";

const { interfaceText } = require("./interface-messages.js");
const { rowLabel, settingLabel, settingPrompt, valueLabel } = require("../core/settings.js");
const { pick } = require("./standard-additions.js");

function pickSetting(app, locale, rows, focus) {
    const items = rows.map((row) => rowLabel(locale, row));
    const selected = rows.findIndex((row) => row.key === focus);
    const answer = pick(app, items, {
        withTitle: interfaceText(locale, "settings.title"),
        withPrompt: interfaceText(locale, "settings.prompt"),
        defaultItems: [items[Math.max(selected, 0)]],
        okButtonName: interfaceText(locale, "settings.change"),
        cancelButtonName: interfaceText(locale, "settings.done")
    });

    return answer === null ? null : rows[items.indexOf(answer)].key;
}

function pickValue(app, locale, { key, values, current }) {
    const items = values.map((value) => valueLabel(locale, key, value));
    const answer = pick(app, items, {
        withTitle: settingLabel(locale, key),
        withPrompt: settingPrompt(locale, key),
        defaultItems: values.includes(current) ? [valueLabel(locale, key, current)] : [],
        okButtonName: interfaceText(locale, "settings.use"),
        cancelButtonName: interfaceText(locale, "settings.back")
    });

    return answer === null ? null : values[items.indexOf(answer)];
}

function createSettingsScreen(app, locale) {
    return {
        pickSetting: (rows, focus) => pickSetting(app, locale, rows, focus),
        pickValue: (key, values, current) => pickValue(app, locale, { key, values, current })
    };
}

module.exports = { createSettingsScreen };
