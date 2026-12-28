import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { artifactName, metadata, root, sourceArchivePrefix } from "./repository.mjs";

async function readAsset(directory, name) {
    const bytes = await readFile(path.join(directory, name));
    if (bytes.length === 0) {
        throw new Error(`The source candidate contains an empty ${name}.`);
    }

    return bytes;
}

async function checkManifest(directory, asset, manifest) {
    const [bytes, declaration] = await Promise.all([readAsset(directory, asset), readAsset(directory, manifest)]);
    const digest = createHash("sha256").update(bytes).digest("hex");

    if (declaration.toString("utf8") !== `${digest}  ${asset}\n`) {
        throw new Error(`${manifest} must identify the exact ${asset} bytes.`);
    }

    return bytes;
}

function checkArchive(bytes, commit, prefix, base) {
    if (!/^[\da-f]{40}$/u.test(commit)) {
        throw new Error("Provide the full source commit to verify the source archive.");
    }

    // Compare the Git tar stream, since gzip encoders can produce different
    // bytes from the same source. The candidate's own manifest checks its gzip.
    const actual = gunzipSync(bytes);
    const expected = execFileSync("git", ["archive", "--format=tar", `--prefix=${prefix}/`, commit], {
        cwd: base, maxBuffer: actual.length
    });

    if (!expected.equals(actual)) {
        throw new Error("The source candidate archive does not match the tagged checkout.");
    }
}

export async function verifySourceCandidate(directory, { base = root, commit } = {}) {
    const { version } = await metadata(base);
    const prefix = sourceArchivePrefix(version);
    const dist = path.join(directory, "dist");
    const artifacts = path.join(directory, "artifacts");
    const archive = `${prefix}.tar.gz`;
    const [bytes] = await Promise.all([
        checkManifest(artifacts, archive, `${archive}.sha256`),
        checkManifest(dist, artifactName, "SHA256SUMS"),
        readAsset(dist, "native-test.jxa"),
        readAsset(directory, "INSTALL.txt"),
        readAsset(directory, "LICENSE")
    ]);

    if (commit !== undefined) {
        checkArchive(bytes, commit, prefix, base);
    }
}
