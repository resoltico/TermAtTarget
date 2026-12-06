"use strict";

const fc = require("fast-check");

const RUNS = 1000;
const MIN_SEED = -0x80000000;
const MAX_SEED = 0x7FFFFFFF;
const { TERM_AT_TARGET_FUZZ_SEED: seed, TERM_AT_TARGET_FUZZ_PATH: path } = process.env;

if (seed !== undefined && (!/^-?\d+$/u.test(seed) || Number(seed) < MIN_SEED || Number(seed) > MAX_SEED)) {
    throw new Error("TERM_AT_TARGET_FUZZ_SEED must be a signed 32-bit integer.");
}

if (path !== undefined && (seed === undefined || !/^\d+(?::\d+)*$/u.test(path))) {
    throw new Error("TERM_AT_TARGET_FUZZ_PATH requires a replay path and TERM_AT_TARGET_FUZZ_SEED.");
}

fc.configureGlobal({ numRuns: RUNS, ...(seed === undefined ? {} : { seed: Number(seed), path }) });
