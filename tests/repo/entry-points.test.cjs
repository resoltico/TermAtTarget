"use strict";

/*
 * The release workflow's selection and publishing jobs install nothing.
 *
 * It holds the write and signing permissions, so the less code that runs there
 * the better. They read GitHub's candidate metadata, verify its reports,
 * and read the notes from CHANGELOG.md. The import graph establishes this, so
 * the answer does not depend on whether node_modules happens to be present.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const { parse } = require("acorn");
const { staticString, syntaxEntries } = require("../../tools/javascript.mjs");

const ROOT = path.resolve(__dirname, "../..");

const DEPENDENCY_FREE = ["tools/select-candidate.mjs", "tools/release-notes.mjs", "tools/verify-native.mjs",
    "tools/verify-finder.mjs", "tools/verify-source-candidate.mjs"];
const readSource = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");

function moduleArgument(node) {
    if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "require") {
        return node.arguments[0];
    }

    if (["ImportDeclaration", "ImportExpression", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(node.type)) {
        return node.source;
    }

    return null;
}

function importsIn(source, relative) {
    const tree = parse(source, { ecmaVersion: "latest", sourceType: relative.endsWith(".mjs") ? "module" : "commonjs" });

    return [...syntaxEntries(tree)].flatMap(({ node }) => {
        const argument = moduleArgument(node);
        if (argument === null) {
            return [];
        }
        const specifier = argument === undefined ? null : staticString(argument);
        assert.notEqual(specifier, null, `${relative} must use a static module specifier`);
        return specifier.startsWith("node:") ? [] : [specifier];
    });
}

function packagesReached(entry, read = readSource) {
    const seen = new Set([entry]);
    const bare = new Map();

    for (const relative of seen) {
        for (const specifier of importsIn(read(relative), relative)) {
            if (specifier.startsWith("./") || specifier.startsWith("../")) {
                const target = path.posix.normalize(path.posix.join(path.posix.dirname(relative), specifier));
                assert.ok(!target.startsWith("../"), `${relative} imports a file outside the repository`);
                seen.add(target);
            } else {
                bare.set(specifier, relative);
            }
        }
    }

    return { seen, bare };
}

test("the release selector and publishing entry points reach no installed package", () => {
    for (const entry of DEPENDENCY_FREE) {
        const { seen, bare } = packagesReached(entry);

        assert.deepEqual([...bare].map(([specifier, from]) => `${specifier} (from ${from})`), [],
            `${entry} must run without node_modules`);
        assert.ok(seen.has(entry), `${entry} was inspected`);
    }
});

test("the graph walk sees a package when there is one", () => {
    // Otherwise the assertion above passes because nothing was looked at.
    const { bare } = packagesReached("tools/lint.mjs");

    assert.ok([...bare.keys()].includes("acorn"), `the gate does reach acorn: ${[...bare.keys()]}`);
});

test("the finder verifier reaches the core catalogue's CommonJS dependencies", () => {
    const { seen } = packagesReached("tools/verify-finder.mjs");

    assert.ok(seen.has("src/core/vocabulary.js"));
    assert.ok(seen.has("src/core/messages.js"));
});

test("side-effect imports, re-exports and deferred module imports are checked", () => {
    const modules = {
        "entry.mjs": "import './side-effect.mjs'; export * from './exports.mjs'; import('./deferred.cjs');",
        "side-effect.mjs": "import 'side-effect-package';",
        "exports.mjs": "export { helper } from 're-exported-package';",
        "deferred.cjs": "/* require('comment') */ require ( 'deferred-package' );"
    };
    const { bare } = packagesReached("entry.mjs", (name) => modules[name]);

    assert.deepEqual([...bare.keys()], ["side-effect-package", "re-exported-package", "deferred-package"]);
    assert.throws(() => packagesReached("entry.mjs", () => "import(process.argv[2]);"), /must use a static module specifier/u);
});
