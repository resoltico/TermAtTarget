/*
 * The name presentation as osascript's engine runs it, against Node's. The
 * rule relies on Unicode properties and on each engine's own set of
 * recommended emoji; the names here are the ones where a difference would
 * show.
 */
import { createRequire } from "node:module";
import { EXPECTED, EXPECTED_PATHS, EXPECTED_INPUTS, NAMES } from "./presentation-corpus.mjs";

const require = createRequire(import.meta.url);
const { presentName, presentPath } = require("../../src/core/present.js");
function checkExpected(invoke, mode, corpus, present) {
    const inputs = corpus.map(([input]) => input);
    const native = invoke(mode, JSON.stringify(inputs));

    for (const [index, [name, expected]] of corpus.entries()) {
        if (native[index] !== expected || present(name) !== expected) {
            throw new Error(`Unexpected rendered name or path for ${JSON.stringify(name)}. Expected ${JSON.stringify(expected)}.`);
        }
    }
}

function checkSettingOptions(invoke) {
    if (!invoke("present-setting").message.includes("Ask each time, Open inside, or Open in parent.")) {
        throw new Error("osascript did not render the saved setting with a disjunctive label list.");
    }
    console.log("PASS: osascript formats the setting options as a disjunctive list.");
}

export function checkPresentation(invoke) {
    const native = invoke("present", JSON.stringify(NAMES));
    const node = NAMES.map(presentName);
    const differ = NAMES.filter((name, index) => native[index] !== node[index]);

    if (differ.length > 0) {
        throw new Error(`osascript's engine presents names differently from Node's: ${JSON.stringify(differ)}`);
    }

    console.log(`PASS: ${NAMES.length} names presented identically by osascript's engine and Node's.`);

    checkSettingOptions(invoke);
    checkExpected(invoke, "present", EXPECTED, presentName);
    checkExpected(invoke, "present-path", EXPECTED_PATHS, presentPath);

    return {
        paritySamples: native.length,
        expectedSamples: EXPECTED_INPUTS.length,
        parityInputs: NAMES,
        expectedInputs: EXPECTED_INPUTS
    };
}
