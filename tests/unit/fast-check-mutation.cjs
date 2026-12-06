"use strict";

/*
 * fast-check's settings while a mutation campaign runs, and only then.
 *
 * The ordinary test suite uses fast-check's default seed and case count.
 * The standalone fuzz campaign runs more cases and keeps shrinking enabled.
 * fast-check reports the seed, replay path and shrunk counterexample.
 *
 * A campaign is different. It runs the suite once per mutant, thousands of
 * times, and a mutant that one seed kills and another does not would make the
 * score a matter of luck. So under it the seed is fixed and the count is kept
 * small: the same inputs against every mutant, at a cost multiplied by all of
 * them. A failing input kills the mutant immediately, so the campaign needn't
 * shrink it. Stryker's tap runner loads this with `-r`.
 */

const fc = require("fast-check");

fc.configureGlobal({ seed: 20260916, numRuns: 25, endOnFailure: true });
