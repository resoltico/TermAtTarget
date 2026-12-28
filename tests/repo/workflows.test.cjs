"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { readFile, access } = require("node:fs/promises");
const path = require("node:path");
const { parse } = require("yaml");
const pkg = require("../../package.json");

const ROOT = path.resolve(__dirname, "../..");
const read = (name) => readFile(path.join(ROOT, `.github/workflows/${name}`), "utf8");
const workflow = async (name) => parse(await read(`${name}.yml`));
const SCRIPT = /npm run (?<script>[\w:-]+)/gu;
const INSTALL = /\bnpm\s+(?:ci|install|i|exec)\b|\bnpx\b|\b(?:brew|apt-get|apt|yarn|pnpm)\s+install\b/u;
const QUALITY_SOURCES = `\${{ needs.source-quality.outputs.candidate-artifact-id }}`;
const RELEASE_SOURCES = `\${{ needs.candidate.outputs.source-id }}`;
const RELEASE_NATIVE = `\${{ needs.candidate.outputs.native-id }}`;
const ATTEMPT = `\${{ github.run_attempt }}`;
const CANDIDATE_RUN = `\${{ inputs.candidate_run_id }}`;
const PR_CACHE = `\${{ github.ref != 'refs/heads/main' }}`;
const commands = (job) => job.steps.map((step) => step.run ?? "").join("\n");
const actions = (job, action) => job.steps.filter((step) => step.uses?.startsWith(`actions/${action}@`));
function checkOrder(job, items) {
    const steps = job.steps.filter(({ if: condition }) => condition === undefined)
        .flatMap((step) => [step.run ?? "", step.uses ?? ""]).join("\n");
    const indexes = items.map((item) => steps.indexOf(item));

    assert.ok(indexes.every((index) => index >= 0), "required steps must exist and run after dependency success");
    assert.deepEqual(indexes, [...indexes].sort((left, right) => left - right), "required steps must run in order");
}

function checkCleanSetup(job) {
    assert.deepEqual(actions(job, "checkout").map(({ with: options }) => options["persist-credentials"]), [false]);
    assert.deepEqual(actions(job, "setup-node").map(({ with: options }) => options["node-version-file"]), [".node-version"]);
}

function checkReadOnly(job) {
    assert.equal(job.permissions.contents, "read", "qualification must have read-only contents permissions");
    assert.ok(Object.values(job.permissions).every((level) => level === "read"), "qualification must have no write permissions");
}

function checkNoCache(job) {
    const setups = actions(job, "setup-node").map(({ with: options }) => [options.cache, options["package-manager-cache"]]);

    assert.deepEqual(setups, [[undefined, false]], "dependency caching must be disabled");
}

function checkBootstrap(job) {
    assert.match(commands(job), /npm install --global --ignore-scripts/u, "npm bootstrap must disable lifecycle scripts");
    checkOrder(job, ["npm install --global", "npm ci --ignore-scripts"]);
}

function checkNoInstalls(job) {
    assert.doesNotMatch(commands(job), INSTALL, "this job may not install dependencies");
}

function checkRequired(job) {
    assert.equal(job.if, undefined, "the evidence job must wait for dependency success");
    assert.equal(job["continue-on-error"], undefined, "the evidence job must fail closed");
    assert.ok(job.steps.every((step) => step["continue-on-error"] === undefined), "failed evidence steps must fail the job");
}

function checkQualityMac(quality) {
    const mac = quality.jobs["macos-integration"];

    assert.equal(mac["runs-on"], "macos-15");
    assert.equal(mac.needs, "source-quality", "Mac must wait for the prepared source candidate");
    assert.deepEqual(actions(mac, "download-artifact").map(({ with: options }) => options["artifact-ids"]), [QUALITY_SOURCES],
        "Mac must use the source candidate's immutable artifact ID");
    checkRequired(mac);
    checkCleanSetup(mac);
    checkNoCache(mac);
    checkNoInstalls(mac);
    checkOrder(mac, ["actions/download-artifact@", "shasum", "node tests/integration/macos.mjs", "node tools/verify-native.mjs", "actions/upload-artifact@"]);
}

function checkQualityCandidate(quality) {
    const source = quality.jobs["source-quality"];
    const [upload] = actions(source, "upload-artifact").filter((step) => step.id === "candidate");

    assert.equal(source["runs-on"], "ubuntu-latest");
    assert.equal(source.outputs["candidate-artifact-id"], `\${{ steps.candidate.outputs.artifact-id }}`);
    assert.deepEqual([upload.with.name, upload.with["if-no-files-found"]], [`source-candidate-attempt-${ATTEMPT}`, "error"]);
    assert.deepEqual(upload.with.path.trim().split("\n").sort(), ["INSTALL.txt", "LICENSE", "artifacts/", "dist/"]);
    const identity = source.steps.find((step) => step.run?.includes("TERM_AT_TARGET_RELEASE_TAG"));
    assert.equal(identity.if, "github.ref == 'refs/heads/main'");
    checkOrder(source, ["npm ci --ignore-scripts", "bash tools/install-actionlint.sh", "npm run quality", "npm run package"]);
    assert.ok(source.steps.indexOf(upload) > source.steps.findIndex((step) => step.run?.includes("npm run package")));
}

function checkQualityScheduling(quality) {
    assert.equal(quality.concurrency.group, `quality-\${{ github.event_name }}-\${{ github.event.pull_request.number || github.run_id }}`);
    assert.equal(quality.concurrency["cancel-in-progress"], `\${{ github.event_name == 'pull_request' }}`);
}

function checkQualitySetup(source) {
    const [{ with: options }] = actions(source, "setup-node");

    assert.deepEqual([options.cache, options["package-manager-cache"]], [undefined, PR_CACHE],
        "the main release candidate must avoid the Actions package cache");
    checkCleanSetup(source);
    checkBootstrap(source);
}

test("every npm script the workflows run exists", async () => {
    const files = await Promise.all(["quality", "release"].map(workflow));

    for (const file of files) {
        for (const job of Object.values(file.jobs)) {
            for (const match of commands(job).matchAll(SCRIPT)) {
                assert.ok(Object.hasOwn(pkg.scripts, match.groups.script), `unknown script: ${match.groups.script}`);
            }
        }
    }
});

test("Quality builds the retained candidate on Linux, and the Mac qualifies those exact staged bytes", async () => {
    const quality = await workflow("quality");
    const [native] = actions(quality.jobs["macos-integration"], "upload-artifact");

    checkQualityScheduling(quality);
    checkQualityCandidate(quality);
    checkQualitySetup(quality.jobs["source-quality"]);
    checkQualityMac(quality);
    assert.equal(native.with.name, `native-macos-evidence-attempt-${ATTEMPT}`);
    assert.match(native.with.path, /reports\/native-macos\.json$/u);
    assert.equal(native.with["if-no-files-found"], "error");
});

test("reject accidental package caching for the main candidate and lifecycle scripts during bootstrap", async () => {
    const { jobs: { "source-quality": source } } = await workflow("quality");
    const [{ with: options }] = actions(source, "setup-node");
    const bootstrap = source.steps.find((step) => step.run?.includes("npm install --global"));

    options.cache = "npm";
    assert.throws(() => checkQualitySetup(source), /must avoid the Actions package cache/u);
    delete options.cache;
    bootstrap.run = bootstrap.run.replace(" --ignore-scripts", "");
    assert.throws(() => checkQualitySetup(source), /disable lifecycle scripts/u);
});

test("reject a Mac job that bypasses Linux preparation", async () => {
    const quality = await workflow("quality");

    delete quality.jobs["macos-integration"].needs;
    assert.throws(() => checkQualityMac(quality), /must wait for the prepared source candidate/u);
});

test("reject Mac jobs that use a mutable name or tolerate a failure", async () => {
    const quality = await workflow("quality");
    const mac = quality.jobs["macos-integration"];
    const [download] = actions(mac, "download-artifact");

    delete download.with["artifact-ids"];
    download.with.name = `source-candidate-attempt-${ATTEMPT}`;
    assert.throws(() => checkQualityMac(quality), /immutable artifact ID/u);
    download.with["artifact-ids"] = QUALITY_SOURCES;
    mac["continue-on-error"] = true;
    assert.throws(() => checkQualityMac(quality), /must fail closed/u);
});

function checkReleaseCandidate(release) {
    const { candidate } = release.jobs;

    assert.match(candidate["runs-on"], /^ubuntu-/u);
    assert.ok(candidate.outputs["source-id"], "candidate validation must return a source artifact ID");
    assert.ok(candidate.outputs["native-id"], "candidate validation must return a native evidence artifact ID");
    checkOrder(candidate, ["refs/tags/$TERM_AT_TARGET_RELEASE_TAG", "node tools/release-notes.mjs", "node tools/select-candidate.mjs"]);
    checkRequired(candidate);
    checkCleanSetup(candidate);
    checkNoCache(candidate);
    checkNoInstalls(candidate);
}

function checkReproduction(release) {
    const { reproduce } = release.jobs;

    assert.equal(reproduce.needs, "candidate");
    assert.equal(reproduce["runs-on"], "ubuntu-24.04-arm");
    assert.equal(actions(reproduce, "download-artifact")[0].with["artifact-ids"], RELEASE_SOURCES);
    checkRequired(reproduce);
    checkReadOnly(reproduce);
    checkCleanSetup(reproduce);
    checkNoCache(reproduce);
    checkBootstrap(reproduce);
    checkOrder(reproduce, ["npm ci --ignore-scripts", "npm run build", "cmp dist/Term-At-Target.jxa", "cmp dist/SHA256SUMS"]);
}

function checkPublicationInputs(publish) {
    const downloads = actions(publish, "download-artifact");

    assert.deepEqual(downloads.map(({ with: options }) => [options["run-id"], options["artifact-ids"]]),
        [[CANDIDATE_RUN, RELEASE_SOURCES], [CANDIDATE_RUN, RELEASE_NATIVE]], "release inputs must come from the selected Quality run by immutable ID");
}

function checkPublication(release) {
    const { publish } = release.jobs;

    assert.deepEqual(publish.needs, ["candidate", "reproduce"], "publication depends on validated evidence and reproduction");
    checkPublicationInputs(publish);
    assert.match(commands(publish), /gh release create[\s\S]+finder-acceptance\.json/u);
    checkRequired(publish);
    checkCleanSetup(publish);
    checkNoCache(publish);
    checkNoInstalls(publish);
}

function checkReleaseGate(release) {
    const { candidate, publish } = release.jobs;
    const subjects = actions(publish, "attest")[0].with["subject-path"];

    assert.deepEqual(Object.keys(release.on), ["workflow_dispatch"], "publication must require manual dispatch");
    assert.match(commands(candidate), /refs\/tags\/\$TERM_AT_TARGET_RELEASE_TAG/u, "only the release tag can publish");
    assert.doesNotMatch(subjects, /dist\/\*|native-test\.jxa/u, "the native harness is not a release subject");
    assert.doesNotMatch(commands(publish), /--generate-notes|--clobber/u);
    checkOrder(publish, ["node tools/verify-native.mjs", "node tools/verify-finder.mjs", "node tools/release-notes.mjs",
        "actions/attest@", "gh attestation verify", "gh release create"]);
}

test("Release uses trusted Quality evidence and read-only reproduction before publication, without a Mac", async () => {
    const release = await workflow("release");

    assert.ok(Object.values(release.jobs).every((job) => job["runs-on"].startsWith("ubuntu-")));
    checkReleaseCandidate(release);
    checkReproduction(release);
    checkPublication(release);
    checkReleaseGate(release);
});

test("reject a publication job that bypasses reproduction", async () => {
    const release = await workflow("release");

    release.jobs.publish.needs = ["candidate"];
    assert.throws(() => checkPublication(release), /depends on validated evidence and reproduction/u);
});

test("reject a publication job that uses a mutable report name or restores dependencies", async () => {
    const release = await workflow("release");
    const { publish } = release.jobs;
    const [, native] = actions(publish, "download-artifact");

    native.with["artifact-ids"] = "";
    assert.throws(() => checkPublication(release), { code: "ERR_ASSERTION" });
    native.with["artifact-ids"] = RELEASE_NATIVE;
    publish.steps.push({ run: "npm ci --ignore-scripts" });
    assert.throws(() => checkPublication(release), /may not install dependencies/u);
});

test("reject an event or missing report verification that could bypass Finder acceptance", async () => {
    const release = await workflow("release");
    const { publish, reproduce } = release.jobs;
    const verify = publish.steps.find((step) => step.run?.includes("node tools/verify-finder.mjs"));

    release.on.push = {};
    assert.throws(() => checkReleaseGate(release), /manual dispatch/u);
    delete release.on.push;
    verify.run = verify.run.replace("node tools/verify-finder.mjs", "true");
    assert.throws(() => checkReleaseGate(release), /required steps must exist/u);
    reproduce.permissions.contents = "write";
    assert.throws(() => checkReproduction(release), /read-only contents permissions/u);
});

test("there is no second copy of the release notes", async () => {
    await assert.rejects(access(path.join(ROOT, ".github/release-notes")));
});

test("scheduled and manual Quality audit the entire lockfile and retain reports and run the larger fuzz suite", async () => {
    const { jobs: { "source-quality": source } } = await workflow("quality");
    const audit = source.steps.find((step) => step.run?.includes("npm audit --audit --json"));
    const fuzz = source.steps.find((step) => step.run === "npm run test:fuzz");

    for (const { if: condition } of [audit, fuzz]) {
        assert.match(condition, /github\.event_name == 'schedule'/u);
        assert.match(condition, /github\.event_name == 'workflow_dispatch'/u);
    }
    assert.match(audit.run, /> reports\/npm-audit\.json/u);
    assert.ok(actions(source, "upload-artifact").some(({ with: options }) => options.path.includes("reports/")));
});

const TAG_PIN = `TERM_AT_TARGET_RELEASE_TAG: \${{ inputs.release_tag }}`;
test("publication rebuilds with the release identity from the same input", async () => {
    const { assertReleaseIdentity } = await import("../../tools/lint/workflow-rules.mjs");
    const release = await read("release.yml");

    assert.doesNotThrow(() => assertReleaseIdentity(release));
    assert.throws(() => assertReleaseIdentity(release.replace(TAG_PIN, "UNUSED: value")), /must set TERM_AT_TARGET_RELEASE_TAG/u);
    assert.throws(() => assertReleaseIdentity(release.replace(TAG_PIN, TAG_PIN.replace("inputs.release_tag", "github.ref_name"))),
        /must set TERM_AT_TARGET_RELEASE_TAG/u);
    assert.doesNotThrow(() => assertReleaseIdentity(`env: { ${TAG_PIN.replace(": ", ': "')}"}\njobs: {delegate: {uses: ./.github/workflows/build.yml}}`));
});

test("jobs and steps cannot override the release identity", async () => {
    const { assertReleaseIdentity } = await import("../../tools/lint/workflow-rules.mjs");
    const prefix = `env:\n  ${TAG_PIN}\njobs:\n  candidate:\n`;

    assert.throws(() => assertReleaseIdentity(`${prefix}    env:\n      ${TAG_PIN}\n    steps:\n      - run: npm run build\n`),
        /candidate must inherit TERM_AT_TARGET_RELEASE_TAG/u);
    assert.throws(() => assertReleaseIdentity(`${prefix}    steps:\n      - run: npm run build\n        env:\n          ${TAG_PIN}\n`),
        /candidate must inherit TERM_AT_TARGET_RELEASE_TAG/u);
});
