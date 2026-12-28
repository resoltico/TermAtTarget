"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { mkdtemp, writeFile, rm } = require("node:fs/promises");
const path = require("node:path");
const { tmpdir } = require("node:os");

const verifier = path.resolve(__dirname, "../../tools/verify-finder.mjs");
const commit = "05c5604e28447f43e1613d5d66ab6f65c262c20c";
const terminal = {
    version: "1.4.0", coldShellCwd: true, warmShellCwd: true, literalPath: true, directoryPermissions: true,
    protectedFolder: { scope: "networkVolume", allowed: true, denial: "observed" }
};
const evidence = {
    commit,
    artifactSha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    macOS: { version: "27.3.1", build: "26C91", architecture: "arm64" },
    shortcutsVersion: "10.0",
    shortcutsPrivacy: { scope: "downloads", terminal: "terminal", denial: "observed" },
    terminals: { terminal, ghostty: terminal, iterm2: terminal, kitty: terminal },
    finder: {
        installation: true, update: true, uninstall: true, file: true, folder: true, package: true,
        aliasToFile: true, aliasToFolder: true, symbolicLink: true, multipleSelection: true, noInput: true,
        cancel: true, settingsRecovery: true, diagnostics: true, fullKeyboardAccess: true, voiceOver: true, appearanceAndTextSize: true
    }
};

test("the template has the acceptance inventory and starts with no asserted passes", () => {
    const output = spawnSync(process.execPath, [verifier, "--template"], { encoding: "utf8" });

    assert.equal(output.status, 0, output.stderr);
    const template = JSON.parse(output.stdout);

    assert.deepEqual(Object.keys(template.finder), Object.keys(evidence.finder));
    assert.ok(Object.values(template.finder).every((pass) => pass === false));
    assert.deepEqual(Object.keys(template.terminals), Object.keys(evidence.terminals));
    assert.deepEqual(template.shortcutsPrivacy, { scope: "", terminal: "", denial: "" });
    assert.deepEqual(template.terminals.ghostty, {
        version: "", coldShellCwd: false, warmShellCwd: false, literalPath: false, directoryPermissions: false,
        protectedFolder: { scope: "", allowed: false, denial: "" }
    });
});

const unavailable = {
    ...evidence,
    shortcutsPrivacy: { ...evidence.shortcutsPrivacy, denial: "unavailable" },
    terminals: {
        ...evidence.terminals,
        kitty: { ...terminal, protectedFolder: { ...terminal.protectedFolder, denial: "unavailable" } }
    }
};

const invalid = [
    [null, /these artifact bytes/u],
    [{ ...evidence, commit: "0".repeat(40) }, /these artifact bytes/u],
    [{ ...evidence, artifactSha256: "0".repeat(64) }, /these artifact bytes/u],
    [{ ...evidence, path: "/Users/example" }, /these artifact bytes/u],
    [{ ...evidence, macOS: null }, /macOS build/u],
    [{ ...evidence, macOS: { ...evidence.macOS, version: 27 } }, /macOS build/u],
    [{ ...evidence, macOS: { ...evidence.macOS, build: null } }, /macOS build/u],
    [{ ...evidence, macOS: { ...evidence.macOS, build: "unknown" } }, /macOS build/u],
    [{ ...evidence, macOS: { ...evidence.macOS, architecture: "unknown" } }, /macOS build/u],
    [{ ...evidence, shortcutsVersion: "" }, /Shortcuts version/u],
    [{ ...evidence, shortcutsPrivacy: {} }, /Shortcuts privacy test/u],
    [{ ...evidence, shortcutsPrivacy: { ...evidence.shortcutsPrivacy, terminal: "unknown" } }, /Shortcuts privacy test/u],
    [{ ...evidence, shortcutsPrivacy: { ...evidence.shortcutsPrivacy, denial: "failed" } }, /Shortcuts privacy test/u],
    [{ ...evidence, terminals: {} }, /every supported terminal/u],
    [{ ...evidence, terminals: { ...evidence.terminals, ghostty: { version: "1.4.0" } } }, /checks for ghostty/u],
    [{ ...evidence, terminals: { ...evidence.terminals, ghostty: { ...terminal, version: "" } } }, /checks for ghostty/u],
    [{ ...evidence, terminals: { ...evidence.terminals, ghostty: { ...terminal, warmShellCwd: false } } }, /checks for ghostty/u],
    [{ ...evidence, terminals: { ...evidence.terminals, ghostty: { ...terminal, protectedFolder: true } } }, /protected-folder access/u],
    [{
        ...evidence,
        terminals: {
            ...evidence.terminals,
            ghostty: { ...terminal, protectedFolder: { ...terminal.protectedFolder, allowed: false, denial: "unavailable" } }
        }
    }, /protected-folder access/u],
    [{
        ...evidence,
        terminals: { ...evidence.terminals, ghostty: { ...terminal, protectedFolder: { ...terminal.protectedFolder, denial: "failed" } } }
    }, /protected-folder access/u],
    [{ ...evidence, finder: {} }, /all required logged-in checks/u],
    [{ ...evidence, finder: { ...evidence.finder, voiceOver: false } }, /all required logged-in checks/u]
];

test("publication verifies the same artifact and each required element of human acceptance", async (context) => {
    const temp = await mkdtemp(path.join(tmpdir(), "term-at-target-finder-evidence-"));
    const artifact = path.join(temp, "artifact");
    const run = (report, expected = commit) => spawnSync(process.execPath, [verifier, report, artifact, expected], { encoding: "utf8" });

    context.after(() => rm(temp, { recursive: true, force: true }));
    await writeFile(artifact, "hello");
    await Promise.all([evidence, unavailable].map(async (report, index) => {
        const accepted = path.join(temp, `accepted-${index}.json`);
        await writeFile(accepted, JSON.stringify(report));
        const result = run(accepted);
        assert.equal(result.status, 0, result.stderr);
        assert.notEqual(run(accepted, "").status, 0, "an expected source commit is necessary");
    }));
    await Promise.all(invalid.map(async ([invalidReport, diagnostic], index) => {
        const report = path.join(temp, `invalid-${index}.json`);

        await writeFile(report, JSON.stringify(invalidReport));
        const result = run(report);

        assert.notEqual(result.status, 0);
        assert.match(result.stderr, diagnostic);
    }));
});
