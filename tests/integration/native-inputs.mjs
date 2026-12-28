import { readFile } from "node:fs/promises";
import path from "node:path";
import { artifactName, read } from "../../tools/repository.mjs";
import { NATIVE_FIXTURES } from "./headless-cases.mjs";

export const NATIVE_HARNESS = "native-test.jxa";

export async function renderNativeHarness() {
    const { renderBundle } = await import("../../tools/bundle.mjs");
    const [native, modes, body] = await Promise.all([
        renderBundle("tests/integration/entry.cjs"), read("tests/integration/native-modes.jxa"), read("tests/integration/native-body.jxa")
    ]);
    return `${native.code}\nconst NATIVE_FIXTURES = ${JSON.stringify(NATIVE_FIXTURES)};\n${modes}\n${body}`;
}

export async function readNativeInputs(directory) {
    if (directory !== undefined) {
        return Promise.all([artifactName, NATIVE_HARNESS].map((name) => readFile(path.join(directory, name), "utf8")));
    }

    const { renderRelease } = await import("../../tools/bundle.mjs");
    return Promise.all([renderRelease(), renderNativeHarness()]);
}
