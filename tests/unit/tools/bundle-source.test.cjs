"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { execFileSync } = require("node:child_process");
const { cp, mkdir, mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { version, homepage } = require("../../../package.json");

const load = () => import("../../../tools/bundle.mjs");
const sourceRoot = path.resolve(__dirname, "../../..");
const git = (base, ...args) => execFileSync("git", args, { cwd: base, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function sourceCopy(context) {
    const base = await mkdtemp(path.join(tmpdir(), "term-at-target-build-"));
    context.after(() => rm(base, { recursive: true, force: true }));
    await Promise.all(["src", "package.json"].map((file) => cp(path.join(sourceRoot, file), path.join(base, file), { recursive: true })));
    return base;
}

test("a differently named file in production source is not silently left out of the bundle", async (context) => {
    const { renderRelease } = await load();
    const base = await sourceCopy(context);
    await writeFile(path.join(base, "src/core/unreachable.mjs"), "export const probe = true;\n");

    await assert.rejects(() => renderRelease(base, {}),
        /Expected CommonJS .js modules in src\/core or src\/runtime: src\/core\/unreachable\.mjs/u);
});

test("a production directory named after build output is included in reachability", async (context) => {
    const { renderRelease } = await load();
    const base = await sourceCopy(context);
    await mkdir(path.join(base, "src/core/dist"));
    await writeFile(path.join(base, "src/core/dist/unreachable.js"), "module.exports = true;\n");

    await assert.rejects(() => renderRelease(base, {}),
        /Source modules the bundle does not reach: src\/core\/dist\/unreachable\.js/u);
});

test("a source archive header marks the version tag as approximate", async (context) => {
    const { renderRelease } = await load();
    const artifact = await renderRelease(await sourceCopy(context), {});

    assert.ok(artifact.startsWith(`/*\n * Term At Target ${version}+dev.archive\n`));
    assert.ok(artifact.includes(`Corresponding Source: ${homepage}/tree/v${version} (approximate; built from a source archive)`));
});

async function gitSourceCopy(context) {
    const base = await sourceCopy(context);

    git(base, "init", "-q");
    git(base, "add", "src", "package.json");
    git(base, "-c", "user.name=Build Test", "-c", "user.email=build-test$example.invalid",
        "-c", "core.hooksPath=/dev/null", "commit", "-qm", "Fixture", "--no-gpg-sign");

    return { base, sha: git(base, "rev-parse", "HEAD") };
}

test("a clean development build identifies its exact source commit", async (context) => {
    const { renderRelease } = await load();
    const { base, sha } = await gitSourceCopy(context);
    const artifact = await renderRelease(base, {});

    assert.ok(artifact.startsWith(`/*\n * Term At Target ${version}+dev.${sha.slice(0, 12)}\n`));
    assert.ok(artifact.includes(`Corresponding Source: ${homepage}/tree/${sha} (unreleased build)`));
});

test("a dirty build identifies the base commit and calls out the uncommitted changes", async (context) => {
    const { renderRelease } = await load();
    const { base, sha } = await gitSourceCopy(context);
    await writeFile(path.join(base, "untracked.txt"), "Uncommitted.");
    const artifact = await renderRelease(base, {});

    assert.ok(artifact.startsWith(`/*\n * Term At Target ${version}+dev.${sha.slice(0, 12)}.dirty\n`));
    assert.ok(artifact.includes(`Corresponding Source: ${homepage}/tree/${sha} (built from uncommitted changes)`));
});

test("an explicit release tag must match the package version", async () => {
    const { renderRelease } = await load();

    await assert.rejects(() => renderRelease(undefined, { releaseTag: "v0.0.0" }), /TERM_AT_TARGET_RELEASE_TAG must be v.+received "v0\.0\.0"/u);
});
