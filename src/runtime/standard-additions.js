"use strict";

const { interfaceText } = require("./interface-messages.js");
const { cancelled, fault } = require("../core/outcomes.js");

/*
 * Standard Additions, as every question uses it: an answer is one of those
 * offered, and Cancel is the core's cancellation.
 *
 * Standard Additions says a person cancelled by throwing errorNumber -128
 * (userCanceledErr), from a dialog and from the folder chooser alike; a
 * `number` or `code` property, or the number as text, is something else. A
 * list a person cancels returns false instead of throwing. Standard
 * Additions appeared inside Shortcuts where an AppKit alert with pop-up
 * menus blocked the action without displaying a window.
 */

const USER_CANCELLED = -128;

function answered(action) {
    try {
        return action();
    } catch (error) {
        if (error && error.errorNumber === USER_CANCELLED) {
            throw cancelled();
        }

        throw error;
    }
}

/*
 * A dialog with Cancel, the alternative if there is one, and the usual answer
 * as the default, on the right, so Return takes it and Esc cancels. Three is
 * as many buttons as Standard Additions allows.
 */
function ask(app, locale, text, answers) {
    const cancel = interfaceText(locale, "dialog.cancel");
    const offered = answers.other === undefined ? [answers.usual] : [answers.other, answers.usual];
    const answer = answered(() => app.displayDialog(text, {
        withTitle: interfaceText(locale, "dialog.title"),
        buttons: [cancel, ...offered],
        defaultButton: answers.usual,
        cancelButton: cancel
    }));

    if (answer === null || typeof answer !== "object" || !offered.includes(answer.buttonReturned)) {
        throw fault("invalidAnswer", { question: "dialog" });
    }

    return answer.buttonReturned;
}

// One item from a list, or null when the person backs out of it.
function pick(app, items, options) {
    if (new Set(items).size !== items.length) {
        throw fault("duplicateLabels", {});
    }

    const answer = answered(() => app.chooseFromList(items, {
        ...options,
        multipleSelectionsAllowed: false,
        emptySelectionAllowed: false
    }));

    if (answer === false) {
        return null;
    }

    if (!Array.isArray(answer) || answer.length !== 1 || !items.includes(answer[0])) {
        throw fault("invalidAnswer", { question: "list" });
    }

    return answer[0];
}

// An alert saying what went wrong, which OK dismisses: there is nothing to decide.
function alert(app, locale, summary, message) {
    const ok = interfaceText(locale, "dialog.ok");
    app.displayAlert(summary, { message, as: "warning", buttons: [ok], defaultButton: ok });
}

function chooseFolder(app, prompt) {
    return answered(() => app.chooseFolder({ withPrompt: prompt, multipleSelectionsAllowed: false }));
}

module.exports = { ask, pick, alert, chooseFolder };
