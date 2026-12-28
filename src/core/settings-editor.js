"use strict";

const { refuse, fault } = require("./outcomes.js");
const { SETTINGS, KEYS, knownSetting } = require("./settings.js");

function settingFor(key) {
    if (!Object.hasOwn(SETTINGS, key)) {
        throw fault("invalidAnswer", { question: "setting" });
    }

    return SETTINGS[key];
}

function requireVerifiedApp(terminals, terminal) {
    const app = terminals.status(terminal);

    if (app.kind === "missing") {
        throw refuse("terminalMissing", { terminal });
    }
    if (app.kind === "unverified") {
        throw refuse("terminalUnverified", { terminal, appPath: app.path });
    }
}

/* The editor supplies current values and available choices. The interface owns
 * focus, navigation and Back. A terminal is verified again at the time of save.
 */
function settingsEditor(saved, preferences, terminals) {
    const current = { ...saved };

    function rows() {
        return KEYS.map((key) => {
            const value = knownSetting(key, current[key]);
            const app = value !== null && SETTINGS[key].requiresVerifiedApp ? terminals.status(value) : null;

            return { key, value, saved: current[key], app };
        });
    }

    function choices(key) {
        const setting = settingFor(key);
        const values = setting.requiresVerifiedApp
            ? setting.values.filter((id) => terminals.status(id).kind === "verified")
            : setting.values;

        if (values.length === 0) {
            throw refuse("noTerminalInstalled");
        }

        return { key, values, current: knownSetting(key, current[key]) };
    }

    function save(choice, value) {
        const { key, values } = choice;
        const setting = settingFor(key);

        if (!values.includes(value) || !setting.values.includes(value)) {
            throw fault("invalidAnswer", { question: "settingValue" });
        }

        if (setting.requiresVerifiedApp) {
            requireVerifiedApp(terminals, value);
        }

        preferences.save(key, value);
        current[key] = value;
    }

    return { rows, choices, save };
}

module.exports = { settingsEditor };
