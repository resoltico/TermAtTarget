import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import path from "node:path";
import { generatedDirectories } from "../repository.mjs";
import { readFromDisk } from "./consistency.mjs";

const generated = generatedDirectories.map((name) => `${name}/`);
const nested = generated.map((target) => `src/${target}`);

export function ignoredPaths(directory) {
    const result = spawnSync("git", [
        `--git-dir=${path.join(directory, ".git")}`, `--work-tree=${directory}`,
        "-c", `core.excludesFile=${devNull}`, "check-ignore", "--no-index", "--stdin"
    ], {
        cwd: directory, input: `${[...generated, ...nested].join("\n")}\n`, encoding: "utf8"
    });

    if (result.status !== 0 && result.status !== 1) {
        throw new Error(`Git could not check the generated output paths: ${result.error ?? result.stderr}`);
    }

    return new Set(result.stdout.trim().split("\n"));
}

function validateIgnoreRules(ignored) {
    const uncovered = generated.filter((target) => !ignored.has(target));
    if (uncovered.length > 0) {
        throw new Error(`The generated directories must be ignored by .gitignore: ${uncovered.join(", ")}`);
    }

    const hidden = nested.filter((target) => ignored.has(target));
    if (hidden.length > 0) {
        throw new Error(`.gitignore must only ignore generated directories at the repository root: ${hidden.join(", ")}`);
    }
}

// Use Git's matching rules in a checkout with no personal excludes or index.
export async function checkIgnoreRules(text) {
    const directory = await mkdtemp(path.join(tmpdir(), "term-at-target-ignore-"));

    try {
        execFileSync("git", [`--git-dir=${path.join(directory, ".git")}`, "init", "--quiet", "--template="], { cwd: directory });
        await writeFile(path.join(directory, ".gitignore"), text);
        validateIgnoreRules(ignoredPaths(directory));
        return generated.length;
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

export async function checkIgnores(read = readFromDisk) {
    return checkIgnoreRules(await read(".gitignore"));
}
