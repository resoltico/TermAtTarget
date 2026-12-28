import { fileURLToPath } from "node:url";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/*
 * Where this repository is, what is in it, and what it says about itself.
 *
 * Every tool that reads the tree reads it through here, with the base as a
 * parameter, so each can be pointed at a copy of the repository in a test and
 * shown to fail rather than only observed passing on a tree already in order.
 */

export const root = fileURLToPath(new URL("../", import.meta.url));

export const generatedDirectories = Object.freeze(["node_modules", "reports", "artifacts", "dist", ".stryker-tmp"]);
const rootExclusions = new Set([".git", ...generatedDirectories]);

export const artifactName = "Term-At-Target.jxa";
export const sourceArchivePrefix = (version) => `term-at-target-${version}`;

const RELEASE_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;

export function read(relative, base = root) {
    return readFile(path.join(base, relative), "utf8");
}

/*
 * A symbolic link is refused so the source walk stays inside the repository.
 */
function isDirectory(entry, name) {
    if (entry.isSymbolicLink()) {
        throw new Error(`Repository sources may not contain symlinks: ${name}`);
    }

    if (!entry.isDirectory() && !entry.isFile()) {
        throw new Error(`Unsupported repository entry: ${name}`);
    }

    return entry.isDirectory();
}

function ignoredEntry(name, relative) {
    return name === ".DS_Store" || (relative === "" && rootExclusions.has(name));
}

export async function filesBelow(relative = "", base = root) {
    const entries = await readdir(path.join(base, relative), { withFileTypes: true });
    const found = await Promise.all(entries
        .filter((entry) => !ignoredEntry(entry.name, relative))
        .map((entry) => {
            const name = relative ? `${relative}/${entry.name}` : entry.name;

            return isDirectory(entry, name) ? filesBelow(name, base) : [name];
        }));

    return found.flat().sort();
}

export function parseMetadata(text) {
    const pkg = JSON.parse(text);

    if (!RELEASE_VERSION.test(pkg.version)) {
        throw new Error("package.json must provide a valid release version.");
    }

    return { ...pkg.termAtTarget, version: pkg.version, license: pkg.license, copyright: pkg.copyright, homepage: pkg.homepage };
}

export async function metadata(base = root) {
    return parseMetadata(await read("package.json", base));
}
