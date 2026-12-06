"use strict";

const { SOURCE_LOCALE, render } = require("../core/messages.js");

const CATALOG = Object.freeze({
    [SOURCE_LOCALE]: Object.freeze({
        "dialog.title": "Term At Target",
        "dialog.cancel": "Cancel",
        "dialog.ok": "OK",
        "settings.title": "Term At Target Settings",
        "settings.prompt": "Choose a setting to change:",
        "settings.change": "Change…",
        "settings.done": "Done",
        "settings.use": "Use",
        "settings.back": "Back"
    })
});

function interfaceText(locale, id) {
    return render(locale, id, {}, CATALOG);
}

module.exports = { CATALOG, interfaceText };
