"use strict";

const { SOURCE_LOCALE, render } = require("../core/messages.js");

const CATALOG = Object.freeze({
    [SOURCE_LOCALE]: Object.freeze({
        "dialog.title": "Term At Target",
        "dialog.cancel": "Cancel",
        "dialog.ok": "OK",
        "dialog.buildTitle": "Term At Target · {build}",
        "dialog.close": "Close",
        "settings.title": "Term At Target Settings",
        "settings.buildTitle": "Term At Target Settings · {build}",
        "settings.prompt": "Choose a setting to change:",
        "settings.change": "Change…",
        "settings.done": "Done",
        "settings.use": "Use",
        "settings.back": "Back",
        "diagnostics.preview": "Review the diagnostics before copying them. They contain no paths or raw saved values.",
        "diagnostics.review": "Copy Diagnostics…",
        "diagnostics.copy": "Copy"
    })
});

function interfaceText(locale, id, params = {}) {
    return render(locale, id, params, CATALOG);
}

module.exports = { CATALOG, interfaceText };
