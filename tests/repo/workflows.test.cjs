"use strict";

/*
 * The release qualifies and reproduces the artifact before publication. Pinning and syntax are the gate's (tools/lint/workflow-rules.mjs);
 * this is the order of the steps, which no linter knows to care about.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const { readFile, access } = require("node:fs/promises");
const path = require("node:path");
const pkg = require("../../package.json");

const ROOT = path.resolve(__dirname, "../..");
const read = (name) => readFile(path.join(ROOT, `.github/workflows/${name}`), "utf8");
const SCRIPT = /npm run (?<script>[\w:-]+)/gu;

test("every script a workflow runs exists", async () => {
    const workflows = await Promise.all(["quality.yml", "release.yml"].map(read));

    for (const workflow of workflows) {
        for (const match of workflow.matchAll(SCRIPT)) {
            assert.ok(Object.hasOwn(pkg.scripts, match.groups.script), `unknown script: ${match.groups.script}`);
        }
    }
});

test("both workflows check out without credentials, on the pinned Node, and run the native suite", async () => {
    const workflows = await Promise.all(["quality.yml", "release.yml"].map(read));

    for (const workflow of workflows) {
        assert.match(workflow, /persist-credentials: false/u);
        assert.match(workflow, /node-version-file: \.node-version/u);
        assert.match(workflow, /runs-on: macos-15/u);
        assert.match(workflow, /npm run test:integration:macos/u);
    }
});

function job(workflow, name) {
    const section = workflow.split(/^ {2}(?=[a-z][a-z-]*:$)/mu).find((part) => part.startsWith(`${name}:\n`));

    assert.ok(section, name);
    return section;
}

function checkReleaseJobs(release) {
    const reproduce = job(release, "reproduce");
    const publish = job(release, "publish");
    const permissions = reproduce.match(/^ {4}permissions:\n(?<scope>(?: {6}[^\n]+\n)+)/mu);

    assert.equal(permissions?.groups.scope.trim(), "contents: read", "reproduce must have read-only contents permissions");
    assert.doesNotMatch(publish, /\bnpm\s+(?:ci|install|i|exec)\b|\bnpx\b|\b(?:brew|apt-get|apt|yarn|pnpm)\s+install\b/u,
        "publish must perform no dependency installation");
}

test("qualification builds and tests native evidence before it uploads", async () => {
    const qualify = job(await read("release.yml"), "qualify");
    const steps = ["npm run build", "npm run test:integration:macos", "node tools/verify-native.mjs", "npm run package", "actions/upload-artifact"];
    const locations = steps.map((step) => qualify.indexOf(step));

    assert.ok(locations.every((location) => location >= 0));
    assert.deepEqual(locations, [...locations].sort((left, right) => left - right));
});

test("a minimal Linux job rebuilds the same commit and compares both macOS artifacts", async () => {
    const release = await read("release.yml");
    const reproduce = job(release, "reproduce");

    checkReleaseJobs(release);
    assert.match(reproduce, /needs: qualify/u);
    assert.match(reproduce, /runs-on: ubuntu-latest/u);
    assert.match(reproduce, /ref: \$\{\{ github.sha \}\}/u);
    assert.match(reproduce, /npm ci --ignore-scripts/u);
    assert.match(reproduce, /npm run build/u);
    assert.match(reproduce, /name: qualified-release/u);
    assert.ok(["Term-At-Target.jxa", "SHA256SUMS"].every((name) => reproduce.includes(`cmp dist/${name} qualified/dist/${name}`)),
        "both files are compared");
});

test("the release job checks reject write access for reproduction and installs during publish", async () => {
    const release = await read("release.yml");
    const writeGrant = release.replace("    permissions:\n      contents: read", "    permissions:\n      contents: write");
    const installs = release.replace("      - name: Verify downloaded bytes", "      - run: npm ci --ignore-scripts\n      - name: Verify downloaded bytes");

    assert.throws(() => checkReleaseJobs(writeGrant), /reproduce must have read-only contents permissions/u);
    assert.throws(() => checkReleaseJobs(installs), /publish must perform no dependency installation/u);
});

function requireNativeQualification(release) {
    const publish = job(release, "publish");

    assert.match(publish, /needs: \[source-quality, qualify, reproduce\]/u, "native success is required");
    assert.match(publish, /^ {4}if: inputs\.publish$/mu, "publish requires the explicit input and dependency success");
    assert.match(publish, /node tools\/verify-native\.mjs/u, "an absent report blocks publish");
}

test("reject release workflows that could publish after missing, failed or cancelled native qualification", async () => {
    const release = await read("release.yml");
    const needs = "    needs: [source-quality, qualify, reproduce]";
    const bypass = release.replace("if: inputs.publish", "if: always()");
    const omittedJob = release.replace(needs, "    needs: [source-quality, reproduce]");
    const omittedReport = release.replace(/^ {10}node tools\/verify-native.mjs .*$/mu, "");

    requireNativeQualification(release);
    assert.throws(() => requireNativeQualification(bypass), /dependency success/u);
    assert.throws(() => requireNativeQualification(omittedJob), /native success is required/u);
    assert.throws(() => requireNativeQualification(omittedReport), /absent report/u);
});

function requireFinderQualification(release) {
    const publish = job(release, "publish");
    const verify = publish.indexOf("node tools/verify-finder.mjs");
    const attest = publish.indexOf("actions/attest@");

    assert.match(release, /^on:\n {2}workflow_dispatch:/mu, "release must require manual dispatch");
    assert.doesNotMatch(release, /^ {2}push:/mu, "pushing a tag must not publish");
    assert.match(publish, /test "\$GITHUB_REF" = "refs\/tags\/\$TERM_AT_TARGET_RELEASE_TAG"/u, "only the release tag can publish");
    assert.ok(verify >= 0 && attest > verify, "verify the Finder acceptance before attestation");
    assert.match(publish, /gh release create[\s\S]+release-files\/reports\/finder-acceptance\.json/u,
        "publish the separate human acceptance record");
}

test("publication uses the matching tag and requires logged-in Finder acceptance", async () => {
    const release = await read("release.yml");

    requireFinderQualification(release);
    assert.throws(() => requireFinderQualification(release.replace("node tools/verify-finder.mjs", "true")), /Finder acceptance/u);
    assert.throws(() => requireFinderQualification(release.replace('test "$GITHUB_REF"', 'test "$GITHUB_REF_NAME"')), /release tag/u);
    assert.throws(() => requireFinderQualification(release.replace("  workflow_dispatch:", "  push:")), /manual dispatch/u);
});

test("publication waits for qualification, verifies what it publishes, and writes its own notes", async () => {
    const publish = job(await read("release.yml"), "publish");

    assert.match(publish, /needs: \[source-quality, qualify, reproduce\]/u);
    assert.match(publish, /node tools\/verify-native\.mjs/u);
    assert.match(publish, /gh attestation verify/u);
    assert.match(publish, /node tools\/release-notes\.mjs/u);
    assert.doesNotMatch(publish, /--generate-notes|--clobber/u);
});

test("there is no second copy of the release notes", async () => {
    await assert.rejects(access(path.join(ROOT, ".github/release-notes")));
});

test("portable quality and workflow lint run once on Linux per workflow", async () => {
    const workflows = await Promise.all(["quality.yml", "release.yml"].map(read));

    for (const workflow of workflows) {
        const portable = job(workflow, "source-quality");

        assert.match(portable, /runs-on: ubuntu-latest/u);
        assert.match(portable, /bash tools\/install-actionlint\.sh/u);
        assert.match(portable, /npm run quality/u);
        assert.equal([...workflow.matchAll(/npm run quality/gu)].length, 1);
        assert.doesNotMatch(workflow, /continue-on-error|if: always\(\)[\s\S]*?name: Extract notes/u);
    }
});

test("the scheduled audit examines the whole lockfile and preserves its report", async () => {
    const portable = job(await read("quality.yml"), "source-quality");

    assert.match(portable, /github\.event_name == 'schedule'/u);
    assert.match(portable, /npm audit --audit --json > reports\/npm-audit\.json/u);
    assert.match(portable, /if: always\(\)[\s\S]+reports\//u);
});

test("the larger fuzz campaign runs for scheduled and manual Quality jobs", async () => {
    const portable = job(await read("quality.yml"), "source-quality");

    assert.match(portable, /if: github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\s+run: npm run test:fuzz/u);
});

const TAG_PIN = `TERM_AT_TARGET_RELEASE_TAG: \${{ inputs.release_tag }}`;

test("candidate and release builds derive one workflow-wide identity from the same input", async () => {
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
