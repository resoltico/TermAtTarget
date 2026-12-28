"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { mkdir, mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const load = () => import("../../../tools/source-candidate.mjs");
const { version } = require("../../../package.json");
const PREFIX = `term-at-target-${version}/`;
const ARCHIVE = `term-at-target-${version}.tar.gz`;
const SCRIPT = "Term-At-Target.jxa";

async function writeWithManifest(directory, asset, manifest, bytes) {
    const digest = createHash("sha256").update(bytes).digest("hex");

    await Promise.all([
        writeFile(path.join(directory, asset), bytes),
        writeFile(path.join(directory, manifest), `${digest}  ${asset}\n`)
    ]);
}

async function checkout(directory) {
    const base = path.join(directory, "checkout");
    const git = (...args) => execFileSync("git", args, { cwd: base });

    await mkdir(base);
    git("init", "--quiet");
    await writeFile(path.join(base, "package.json"), `${JSON.stringify({ version })}\n`);

    const commit = async (value) => {
        await writeFile(path.join(base, "source.txt"), value);
        git("add", "package.json", "source.txt");
        git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
            "-c", "commit.gpgsign=false", "-c", `core.hooksPath=${path.join(base, "fixture-hooks")}`, "commit", "--quiet", "-m", value);

        return git("rev-parse", "HEAD").toString("utf8").trim();
    };
    const stale = await commit("stale");
    const current = await commit("fresh");

    return { base, stale, current, archive: (revision) => git("archive", "--format=tar.gz", `--prefix=${PREFIX}`, revision) };
}

async function stage(context) {
    const base = await mkdtemp(path.join(tmpdir(), "term-at-target-source-candidate-"));
    context.after(() => rm(base, { recursive: true, force: true }));
    const dist = path.join(base, "dist");
    const artifacts = path.join(base, "artifacts");
    const source = await checkout(base);

    await Promise.all([mkdir(dist), mkdir(artifacts)]);
    await Promise.all([
        writeWithManifest(dist, SCRIPT, "SHA256SUMS", "function run() {}\n"),
        writeWithManifest(artifacts, ARCHIVE, `${ARCHIVE}.sha256`, source.archive(source.current)),
        writeFile(path.join(dist, "native-test.jxa"), "function run() {}\n"),
        writeFile(path.join(base, "INSTALL.txt"), "installation guide\n"),
        writeFile(path.join(base, "LICENSE"), "license\n")
    ]);

    return { directory: base, dist, artifacts, ...source };
}

test("the source candidate preflight requires a staged native harness", async (context) => {
    const { verifySourceCandidate } = await load();
    const { directory, dist, base } = await stage(context);

    await verifySourceCandidate(directory, { base });
    await writeFile(path.join(dist, "native-test.jxa"), "");
    await assert.rejects(() => verifySourceCandidate(directory, { base }), /empty native-test\.jxa/u);
});

test("the source candidate preflight verifies both exact manifests", async (context) => {
    const { verifySourceCandidate } = await load();
    const { directory, dist, artifacts, base } = await stage(context);

    await writeFile(path.join(dist, "SHA256SUMS"), "a checksum for another file\n");
    await assert.rejects(() => verifySourceCandidate(directory, { base }), /SHA256SUMS must identify the exact/u);
    await writeWithManifest(dist, SCRIPT, "SHA256SUMS", "function run() {}\n");
    await writeFile(path.join(artifacts, ARCHIVE), "unexpected archive bytes\n");
    await assert.rejects(() => verifySourceCandidate(directory, { base }), /tar\.gz\.sha256 must identify the exact/u);
});

test("a valid checksum for a stale source archive does not qualify the tagged checkout", async (context) => {
    const { verifySourceCandidate } = await load();
    const { directory, artifacts, base, current, stale, archive } = await stage(context);

    await verifySourceCandidate(directory, { base, commit: current });
    await assert.rejects(() => verifySourceCandidate(directory, { base, commit: "HEAD" }), /full source commit/u);
    await writeWithManifest(artifacts, ARCHIVE, `${ARCHIVE}.sha256`, archive(stale));
    await verifySourceCandidate(directory, { base });
    await assert.rejects(() => verifySourceCandidate(directory, { base, commit: current }),
        /archive does not match the tagged checkout/u);
});

test("the workflow entry point verifies a staged directory", async (context) => {
    const { directory } = await stage(context);
    const entry = path.resolve(__dirname, "../../../tools/verify-source-candidate.mjs");
    const result = execFileSync(process.execPath, [entry, directory], { encoding: "utf8" });

    assert.match(result, /source candidate files passed verification/u);
});
