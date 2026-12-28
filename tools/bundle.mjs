import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { build } from "esbuild";
import { read, root, metadata, artifactName, filesBelow } from "./repository.mjs";
import { dependencies, verifyGraph } from "./module-graph.mjs";

/*
 * The release artifact: the modules under src/, bundled by esbuild into one
 * script, with comments stripped and whitespace removed, behind a header that
 * says what it is, whose it is and where its source is.
 *
 * Names are kept, so an error from the field still names the function it came
 * from. Comments are stripped -- the sources they came from are at the address
 * the header gives -- except a `/*! ... *\/` notice, which esbuild keeps at the
 * end of the file: the Unicode data notice the tables must travel with.
 *
 * Safari 15.4 is the JavaScriptCore of macOS 12.3, the floor; built-ins newer
 * than that are refused separately (tools/lint/language-target.mjs), since a
 * target year adds no polyfills.
 *
 * The builder and the verifier both render through here, so they cannot
 * disagree about what the artifact should be.
 */

const ENTRY = "src/runtime/entry.js";
const GLOBAL = "__TermAtTarget";

export const BUNDLE_OPTIONS = Object.freeze({
    bundle: true,
    platform: "neutral",
    format: "iife",
    globalName: GLOBAL,
    target: "safari15.4",
    minifyWhitespace: true,
    minifyIdentifiers: false,
    legalComments: "eof",
    write: false,
    metafile: true,
    logLevel: "silent"
});

export function digestOf(text) {
    return createHash("sha256").update(text).digest("hex");
}

// The graph rules hold for every module under src/ before anything is built.
async function checkGraph(base) {
    const modules = await filesBelow("src", base);
    const unsupported = modules.filter((name) => !/^src\/(?:core|runtime)\/.+\.js$/u.test(name));
    if (unsupported.length > 0) {
        throw new Error(`Expected CommonJS .js modules in src/core or src/runtime: ${unsupported.join(", ")}`);
    }

    const sources = await Promise.all(modules.map((id) => read(id, base)));

    verifyGraph(Object.fromEntries(modules.map((id, index) => [id, dependencies(sources[index], id, modules)])));

    return modules;
}

// Every module under src/ is in the bundle, or a module nothing reaches would
// pass every check and never ship.
export function assertBundled(modules, inputs) {
    const graph = new Set(modules);
    const bundled = new Set(inputs);
    const unexpected = inputs.filter((id) => !graph.has(id));
    if (unexpected.length > 0) {
        throw new Error(`Production bundle contains inputs outside the source graph: ${unexpected.join(", ")}`);
    }

    const omitted = modules.filter((id) => !bundled.has(id));

    if (omitted.length > 0) {
        throw new Error(`Source modules the bundle does not reach: ${omitted.join(", ")}`);
    }
}

export async function renderBundle(entry, base = root) {
    const result = await build({ ...BUNDLE_OPTIONS, absWorkingDir: base, entryPoints: [entry] });
    const inputs = Object.keys(result.metafile.inputs).map((name) => path.posix.normalize(name));

    return { code: result.outputFiles[0].text, inputs };
}

const SHORT_REVISION_LENGTH = 12;

function checkoutIdentity(base, version, homepage) {
    const git = (...args) => execFileSync("git", args, { cwd: base, encoding: "utf8" }).trim();
    const commit = git("rev-parse", "HEAD");
    const dirty = git("status", "--porcelain") !== "";
    const detail = dirty ? "built from uncommitted changes" : "unreleased build";

    return { version: `${version}+dev.${commit.slice(0, SHORT_REVISION_LENGTH)}${dirty ? ".dirty" : ""}`, source: `${homepage}/tree/${commit} (${detail})` };
}

function buildIdentity(base, { version, homepage }, releaseTag) {
    const tag = `v${version}`;
    const taggedSource = `${homepage}/tree/${tag}`;

    if (releaseTag !== undefined) {
        if (releaseTag !== tag) {
            throw new Error(`TERM_AT_TARGET_RELEASE_TAG must be ${tag}, received ${JSON.stringify(releaseTag)}.`);
        }

        return { version, source: taggedSource };
    }

    if (!existsSync(path.join(base, ".git"))) {
        return { version: `${version}+dev.archive`, source: `${taggedSource} (approximate; built from a source archive)` };
    }

    return checkoutIdentity(base, version, homepage);
}

function headerFor(meta, identity) {
    return `/*
 * ${meta.title} ${identity.version}
 * ${meta.homepage}
 *
 * Copyright (c) ${meta.copyright}
 * SPDX-License-Identifier: ${meta.license}
 *
 * You may redistribute or modify this program under the GNU Affero General
 * Public License, version 3 only. It comes WITHOUT ANY WARRANTY.
 * https://www.gnu.org/licenses/agpl-3.0.html
 * Corresponding Source: ${identity.source}
 *
 * Generated file; do not edit. Comments are stripped on build: the sources
 * they came from are at the address above. The notice the Unicode data tables
 * carry is kept at the end of this file. Settings are changed by running it
 * with nothing selected. Requires macOS ${meta.minimumMacOS} or later.
 */

`;
}

export async function renderRelease(base = root, { releaseTag } = { releaseTag: process.env.TERM_AT_TARGET_RELEASE_TAG }) {
    const modules = await checkGraph(base);
    const meta = await metadata(base);
    const identity = buildIdentity(base, meta, releaseTag);
    const bundled = await renderBundle(ENTRY, base);

    assertBundled(modules, bundled.inputs);

    const payload = digestOf(bundled.code).slice(0, SHORT_REVISION_LENGTH);
    const label = `${identity.version} (payload ${payload})`;
    return `${headerFor(meta, identity)}${bundled.code}function run(input, parameters) {\n    return ${GLOBAL}.run(input, ${JSON.stringify(label)});\n}\n`;
}

export function renderManifest(artifact) {
    return `${digestOf(artifact)}  ${artifactName}\n`;
}
