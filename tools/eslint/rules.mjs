/*
 * Adjustments to `js.configs.all`.
 *
 * Every entry states why it does not apply here. Nothing is relaxed in bulk,
 * and the reconfigured rules stay errors rather than being switched off.
 */

const MAXIMUM_PARAMETERS = 4;

/*
 * Rules from `all` that are switched off deliberately.
 */
export const deliberateExceptions = {
    // Keep individual declarations next to the code that uses them.
    "one-var": "off",
    // Requires alphabetical object keys. Settings, geometry and argv objects
    // are ordered semantically, which carries more meaning than the alphabet.
    "sort-keys": "off",
    // Imports are grouped by their responsibility.
    "sort-imports": "off",
    // Ternaries express short either/or values; banning them outright would
    // force longer, less readable branching.
    "no-ternary": "off",
    // Comment style here is sentence-cased prose in block comments and
    // lowercase fragments inline; both are intentional.
    "capitalized-comments": "off",
    // `undefined` is compared against directly when distinguishing an absent
    // array element from a present falsy one.
    "no-undefined": "off"
};

/*
 * Rules kept as errors but tuned to this codebase.
 */
export const tunedRules = {
    // Function declarations, consistently. `all` defaults to expressions;
    // declarations read better in a concatenated script and they hoist, which
    // the bundle relies on.
    "func-style": ["error", "declaration", { allowArrowFunctions: true }],
    // 0, 1 and -1 are index arithmetic and comparator results, not magic
    // values. Every number encoding a real decision must still be named.
    "no-magic-numbers": [
        "error",
        { ignore: [-1, 0, 1], ignoreArrayIndexes: true, enforceConst: true }
    ],
    // Allow four positional arguments for bridge calls and tool inputs that
    // have no natural shared object.
    "max-params": ["error", MAXIMUM_PARAMETERS]
};
