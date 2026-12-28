"use strict";

const { interfaceText } = require("./interface-messages.js");
const { appLocation, rowLabel, settingLabel, settingPrompt, valueLabel } = require("../core/settings.js");
const { pick } = require("./standard-additions.js");

function pickSetting(app, locale, rows, { focus, title }) {
    const items = rows.map((row) => rowLabel(locale, row));
    const selected = rows.findIndex((row) => row.key === focus);
    const prompt = interfaceText(locale, "settings.prompt");
    const location = rows.map((row) => appLocation(locale, row)).find((line) => line !== null);
    const answer = pick(app, items, {
        withTitle: title,
        withPrompt: location === undefined ? prompt : `${location}\n\n${prompt}`,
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

function createSettingsScreen(app, locale, build) {
    const title = build === undefined
        ? interfaceText(locale, "settings.title")
        : interfaceText(locale, "settings.buildTitle", { build });

    return (editor) => {
        for (let key = pickSetting(app, locale, editor.rows(), { focus: null, title });
            key !== null; key = pickSetting(app, locale, editor.rows(), { focus: key, title })) {
            const choice = editor.choices(key);
            const value = pickValue(app, locale, choice);

            if (value !== null) {
                editor.save(choice, value);
            }
        }
    };
}

module.exports = { createSettingsScreen };
