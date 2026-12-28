import { parse } from "acorn";
import { isIdentifierValue, memberName, syntaxEntries } from "../javascript.mjs";

// Reserved names in shipped code. Matching identifier values leaves prose and
// unrelated property names alone. Native access through the JXA names belongs
// exclusively to the runtime layer.
const EXTERNAL_NAMES = new Map([
    ["eval", "eval"], ["Function", "Function"], ["fetch", "fetch"],
    ["process", "Node's process"], ["Buffer", "Node's Buffer"]
]);
const HOST_GLOBALS = new Set(["ObjC", "Application", "Ref", "Path", "Progress", "Library", "$", "globalThis"]);
const WRITE_NAMES = /^(?:mkdir|rmdir|unlink|fchmod|chmod|flock|rename|writeToFile\w*|writeToURL\w*|createFileAtPath\w*|createDirectoryAtPath\w*|createDirectoryAtURL\w*|createSymbolicLink\w*|removeItemAt\w*|moveItemAt\w*|copyItemAt\w*|linkItemAt\w*|setAttributes\w*|trashItemAt\w*|fileHandleForWriting\w*|fileHandleForUpdating\w*)$/u;
const PREFERENCES = "NSUserDefaults";
const PREFERENCES_MODULE = "src/runtime/preferences.js";

function externalAccess(entry) {
    const { node, parent } = entry;
    if (node.type === "ImportExpression") {
        return "dynamic import";
    }

    if (node.name === "Function" && parent?.type === "NewExpression" && parent.callee === node) {
        return "new Function";
    }

    return isIdentifierValue(entry) ? EXTERNAL_NAMES.get(node.name) ?? null : null;
}

function writeAccess({ node }) {
    const name = node.type === "CallExpression" && node.callee.type === "Identifier" ? node.callee.name : memberName(node);

    return name !== null && WRITE_NAMES.test(name) ? name : null;
}

function preferencesAccess(entry) {
    return memberName(entry.node) === PREFERENCES || (isIdentifierValue(entry) && entry.node.name === PREFERENCES);
}

function entriesIn(content) {
    return [...syntaxEntries(parse(content, { ecmaVersion: "latest", sourceType: "commonjs" }))];
}

function externalUses(entries) {
    const names = entries.map(externalAccess).filter((name) => name !== null);

    return [...new Set(names)];
}

function firstWrite(entries) {
    return entries.map(writeAccess).find((name) => name !== null) ?? null;
}

export function forbiddenIn(content) {
    return externalUses(entriesIn(content));
}

export function writesIn(content) {
    return firstWrite(entriesIn(content));
}

function checkLoads(relativePath, entries) {
    const found = externalUses(entries);

    if (found.length > 0) {
        throw new Error(
            `${relativePath}: uses ${found.join(", ")}; the artifact runs ` +
            "under osascript and loads nothing it does not carry"
        );
    }
}

function checkWrites(relativePath, entries) {
    const write = firstWrite(entries);

    if (write !== null) {
        throw new Error(
            `${relativePath}: calls ${write}; the action writes no file, ` +
            "and INSTALL.txt tells people its settings are all there is to remove"
        );
    }

    if (relativePath !== PREFERENCES_MODULE && entries.some(preferencesAccess)) {
        throw new Error(
            `${relativePath}: names NSUserDefaults; the saved settings are written ` +
            `only by ${PREFERENCES_MODULE}, so what the action writes is in one place`
        );
    }
}

function checkPortable(relativePath, entries) {
    if (!relativePath.startsWith("src/core/")) {
        return;
    }

    const native = entries.find((entry) => isIdentifierValue(entry) && HOST_GLOBALS.has(entry.node.name));

    if (native !== undefined) {
        throw new Error(
            `${relativePath}: uses ${native.node.name}; the core is portable, and ` +
            "everything that touches macOS belongs in src/runtime/"
        );
    }
}

export function checkBoundaries(relativePath, content) {
    if (!relativePath.startsWith("src/")) {
        return;
    }

    const entries = entriesIn(content);
    checkLoads(relativePath, entries);
    checkWrites(relativePath, entries);
    checkPortable(relativePath, entries);
}
