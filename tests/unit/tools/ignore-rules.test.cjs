"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const load = () => import("../../../tools/lint/ignore-rules.mjs");

const COVERED = "/node_modules/\n/reports/\n/artifacts/\n/.stryker-tmp/\n/dist/\n";
const WITHOUT_DIST = COVERED.replace("/dist/\n", "");

test("the repository ignores the toolchain outputs", async () => {
    const { checkIgnores } = await load();

    assert.equal(await checkIgnores(), 5);
});

test("comments count for nothing and a missing rule names its output", async () => {
    const { checkIgnoreRules } = await load();

    await assert.rejects(() => checkIgnoreRules(`${WITHOUT_DIST  }# dist/\n`), /must be ignored by .gitignore: dist\//u);
});

test("Git's wildcard and negation precedence determines whether outputs are ignored", async () => {
    const { checkIgnoreRules } = await load();
    const glob = `${WITHOUT_DIST  }/dis*/\n`;

    assert.equal(await checkIgnoreRules(glob), 5);
    await assert.rejects(() => checkIgnoreRules(`${glob  }!/dist/\n`), /must be ignored by .gitignore: dist\//u);
});

test("unignored output is listed even when no directory matches", async () => {
    const { checkIgnoreRules } = await load();

    await assert.rejects(() => checkIgnoreRules(""), /node_modules\/, reports\/, artifacts\/, dist\/, \.stryker-tmp\//u);
});

test("a rule for a root output must leave equally named nested sources visible", async () => {
    const { checkIgnoreRules } = await load();

    await assert.rejects(() => checkIgnoreRules(`${WITHOUT_DIST}dist/\n`), /only ignore generated directories at the repository root: src\/dist\//u);
});

test("Git failure is reported separately from an unignored path", async (context) => {
    const { ignoredPaths } = await load();
    const directory = await mkdtemp(path.join(tmpdir(), "ignore-rules-test-"));
    context.after(() => rm(directory, { recursive: true, force: true }));

    assert.throws(() => ignoredPaths(path.join(__filename, "not-a-directory")), /Git could not check/u);
    assert.throws(() => ignoredPaths(directory), /Git could not check[^\n]+fatal: not a git repository/u);
});
