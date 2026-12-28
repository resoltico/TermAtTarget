import path from "node:path";
import { filesBelow, root } from "../repository.mjs";

/*
 * JavaScript in every form this repository writes it: the runtime modules,
 * ESM tools, CommonJS tests, and the JXA body the native suite hands to
 * osascript, which is JavaScript under another name.
 */
const SOURCE_EXTENSIONS = /\.(?:js|mjs|cjs|jxa)$/u;

export function isSourceFile(name) {
    return SOURCE_EXTENSIONS.test(name);
}

export async function walk(directory, base = root, wanted = isSourceFile) {
    const files = await filesBelow(directory, base);

    return files.filter((file) => wanted(path.basename(file)));
}

/*
 * Every file the gate is responsible for.
 *
 * Discovered rather than listed, and recursive, so a new module or a new
 * subdirectory cannot quietly escape the checks. Root-level configuration is
 * discovered using the same rules as other JavaScript.
 */
export function lintableFiles() {
    return walk("");
}
