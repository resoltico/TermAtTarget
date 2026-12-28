import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { completeHeadlessCases } from "../tests/integration/headless-cases.mjs";
import { EXPECTED_INPUTS, NAMES } from "../tests/integration/presentation-corpus.mjs";

const [, , reportFile, artifactFile, commit] = process.argv;
const report = JSON.parse(await readFile(reportFile, "utf8"));
const artifactSha256 = createHash("sha256").update(await readFile(artifactFile)).digest("hex");

if (!/^[\da-f]{40}$/u.test(commit) || report.source?.commit !== commit ||
    report.source?.clean !== true || report.artifactSha256 !== artifactSha256) {
    throw new Error("Native evidence must qualify this commit and these artifact bytes from a clean checkout.");
}

function verifiedLauncher(launcher) {
    const failure = launcher?.absentApplication;

    return launcher?.terminalIdentity === "verified" && launcher.wrongIdentityRejected === true &&
        typeof failure?.domain === "string" && failure.domain.trim().length > 0 &&
        Number.isSafeInteger(failure.code) && failure.code !== 0;
}

function verifiedPresentation(presentation) {
    return presentation?.paritySamples === NAMES.length && presentation.expectedSamples === EXPECTED_INPUTS.length &&
        isDeepStrictEqual(presentation.parityInputs, NAMES) &&
        isDeepStrictEqual(presentation.expectedInputs, EXPECTED_INPUTS);
}

if (report.result !== "passed" || report.architecture !== "arm64" ||
    !/^Version 15\.\d+(?:\.\d+)? \(Build \w+\)$/u.test(report.os) ||
    !Array.isArray(report.scope) || !report.scope.includes("headless") ||
    !completeHeadlessCases(report.passed, report.count)) {
    throw new Error("Native evidence must record a passed headless suite on the expected macOS 15 ARM64 runner.");
}

if (report.compiled !== true || report.aliasVolumeStayedDetached !== true || report.preferences !== true ||
    report.overlappingPreferences !== true ||
    !verifiedPresentation(report.presentation) || !verifiedLauncher(report.launcher)) {
    throw new Error("Native evidence must include compilation, alias volume, preferences, presentation and launcher results.");
}

console.log(`Qualified ${artifactSha256} on ${report.os} (${report.architecture}).`);
