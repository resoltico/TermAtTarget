import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import vocabulary from "../src/core/vocabulary.js";

const terminalIds = vocabulary.TERMINALS.map(({ id }) => id);
const JSON_INDENT = 2;
const terminalChecks = ["coldShellCwd", "warmShellCwd", "literalPath", "directoryPermissions"];
const privacyScopes = ["desktop", "documents", "downloads", "networkVolume", "removableVolume"];
const denialResults = ["observed", "unavailable"];
const finderChecks = [
    "installation", "update", "uninstall", "file", "folder", "package", "aliasToFile", "aliasToFolder",
    "symbolicLink", "multipleSelection", "noInput", "cancel", "settingsRecovery", "diagnostics",
    "fullKeyboardAccess", "voiceOver", "appearanceAndTextSize"
];

function flags(keys, value) {
    return Object.fromEntries(keys.map((key) => [key, value]));
}

function template() {
    return {
        commit: "",
        artifactSha256: "",
        macOS: { version: "", build: "", architecture: "" },
        shortcutsVersion: "",
        shortcutsPrivacy: { scope: "", terminal: "", denial: "" },
        terminals: Object.fromEntries(terminalIds.map((id) => [id, {
            version: "",
            ...flags(terminalChecks, false),
            protectedFolder: { scope: "", allowed: false, denial: "" }
        }])),
        finder: flags(finderChecks, false)
    };
}

function exactKeys(value, keys) {
    return Boolean(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function version(value) {
    return typeof value === "string" && /^\d{1,4}(?:\.\d{1,4}){1,3}$/u.test(value);
}

function tested(value, keys) {
    return keys.every((key) => value[key] === true);
}

function verifySystem({ macOS, shortcutsVersion }) {
    if (!exactKeys(macOS, ["version", "build", "architecture"]) || !version(macOS.version) ||
        typeof macOS.build !== "string" || !/^\d{2,3}[A-Z]\d{1,6}[a-z]?$/u.test(macOS.build) ||
        !["arm64", "x86_64"].includes(macOS.architecture) || !version(shortcutsVersion)) {
        throw new Error("Finder acceptance must identify the tested macOS build, Mac architecture, and Shortcuts version.");
    }
}

function verifyShortcutsPrivacy(check) {
    if (!exactKeys(check, ["scope", "terminal", "denial"]) || !privacyScopes.includes(check.scope) ||
        !terminalIds.includes(check.terminal) || !denialResults.includes(check.denial)) {
        throw new Error("Finder acceptance must record the Shortcuts privacy test and its denial result.");
    }
}

function verifyTerminals(terminals) {
    if (!exactKeys(terminals, terminalIds)) {
        throw new Error("Finder acceptance must test every supported terminal app.");
    }

    for (const id of terminalIds) {
        const app = terminals[id];

        if (!exactKeys(app, ["version", ...terminalChecks, "protectedFolder"]) ||
            !version(app.version) || !tested(app, terminalChecks)) {
            throw new Error(`Finder acceptance must record the tested version and all required checks for ${id}.`);
        }

        const privacy = app.protectedFolder;
        if (!exactKeys(privacy, ["scope", "allowed", "denial"]) || !privacyScopes.includes(privacy.scope) ||
            privacy.allowed !== true || !denialResults.includes(privacy.denial)) {
            throw new Error(`Finder acceptance must record protected-folder access and the denial result for ${id}.`);
        }
    }
}

function verify(report, artifactSha256, commit) {
    if (!exactKeys(report, ["commit", "artifactSha256", "macOS", "shortcutsVersion", "shortcutsPrivacy", "terminals", "finder"]) ||
        !/^[\da-f]{40}$/u.test(commit) || report.commit !== commit || report.artifactSha256 !== artifactSha256) {
        throw new Error("Finder acceptance must qualify this commit and these artifact bytes.");
    }

    verifySystem(report);
    verifyShortcutsPrivacy(report.shortcutsPrivacy);
    verifyTerminals(report.terminals);

    if (!exactKeys(report.finder, finderChecks) || !tested(report.finder, finderChecks)) {
        throw new Error("Finder acceptance must pass all required logged-in checks.");
    }
}

const [, , reportFile, artifactFile, commit] = process.argv;

if (reportFile === "--template") {
    console.log(JSON.stringify(template(), null, JSON_INDENT));
} else {
    const report = JSON.parse(await readFile(reportFile, "utf8"));
    const artifactSha256 = createHash("sha256").update(await readFile(artifactFile)).digest("hex");

    verify(report, artifactSha256, commit);
    console.log(`Logged-in Finder acceptance recorded for ${artifactSha256} on macOS ${report.macOS.version} (${report.macOS.build}, ${report.macOS.architecture}).`);
}
