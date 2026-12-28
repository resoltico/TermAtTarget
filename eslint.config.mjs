/*
 * ESLint configuration for the bundle, Node tooling, and native tests.
 *
 * The bundle source and Node tooling use `js.configs.all`. That preset can
 * enable new rules when ESLint is updated, so the version is pinned and
 * updated with review.
 *
 * The globals and the rule adjustments live in tools/eslint/; this file only
 * assembles them per area of the tree.
 */
import js from "@eslint/js";
import { generatedDirectories } from "./tools/repository.mjs";
import {
    nodeGlobals,
    commonjsGlobals,
    jxaGlobals
} from "./tools/eslint/globals.mjs";
import { deliberateExceptions, tunedRules } from "./tools/eslint/rules.mjs";

/*
 * src/ runs in JavaScriptCore under osascript, not in Node. Its syntax is
 * pinned to what macOS 12.3's engine (Safari 15.4) supports; tools and tests
 * run on Node 26 and are not constrained.
 *
 * No ECMAScript year maps exactly onto a Safari release, so this is the coarse
 * half of the check. tools/lint/language-target.mjs is the precise half.
 */
const JXA_ECMA_VERSION = 2022;
const bundledGlobals = { ...commonjsGlobals, __dirname: "off", __filename: "off" };
const nativeModes = ["launchEvidence", "terminalMode", "runningTerminals", "dialogsMode", "preferencesMode", "presentMode"];

export default [
    {
        ignores: ["!**/node_modules/", ...generatedDirectories.map((directory) => `${directory}/`)]
    },

    { linterOptions: { noInlineConfig: true } },
    {
        ...js.configs.all,
        files: ["**/*.{js,mjs,cjs}"],
        rules: { ...js.configs.all.rules, ...deliberateExceptions, ...tunedRules }
    },

    {
        // Portable planning core: CommonJS for Node, concatenated for JXA.
        files: ["src/core/**/*.js"],
        languageOptions: {
            ecmaVersion: JXA_ECMA_VERSION,
            sourceType: "commonjs",
            globals: bundledGlobals
        }
    },

    {
        // macOS host layer: the same, plus the JavaScriptCore globals.
        files: ["src/runtime/**/*.js"],
        languageOptions: {
            ecmaVersion: JXA_ECMA_VERSION,
            sourceType: "commonjs",
            globals: { ...bundledGlobals, ...jxaGlobals }
        },
        rules: {
            // JXA supplies this one-character Objective-C namespace.
            "id-length": ["error", { exceptions: ["$"] }],
            // Foundation and Launch Services provide these capitalized methods.
            "new-cap": ["error", { capIsNewExceptions: [
                "NSHomeDirectory", "URLWithString", "URLByResolvingBookmarkDataOptionsRelativeToURLBookmarkDataIsStaleError",
                "URLForApplicationWithBundleIdentifier"
            ] }]
        }
    },

    {
        files: ["src/runtime/terminal-signing.js"],
        rules: { "new-cap": ["error", { capIsNewExceptions: [
            "CFRelease", "SecStaticCodeCreateWithPath", "SecStaticCodeCheckValidity",
            "SecCodeCopyGuestWithAttributes", "SecCodeCheckValidity", "SecRequirementCreateWithString"
        ] }] }
    },
    {
        /*
         * Foundation's option sets are bit masks -- the alias-resolution
         * options are combined with |, as Foundation combines them. Spelling
         * them any other way would hide what they are.
         */
        files: ["src/runtime/links.js"],
        rules: { "no-bitwise": "off" }
    },
    {
        files: ["tests/unit/runtime/fake-jxa.cjs", "tools/eslint/globals.mjs"],
        // These files declare or stand in for the same JXA namespace.
        rules: { "id-length": ["error", { exceptions: ["$"] }] }
    },

    {
        // Build and QA tooling: ESM on Node.
        files: ["tools/**/*.mjs", "eslint.config.mjs"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: nodeGlobals
        },
        rules: {
            // The gate reports its progress on stdout.
            "no-console": "off"
        }
    },

    {
        // The native harness drives osascript from Node, as ESM.
        files: ["tests/**/*.mjs"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: nodeGlobals
        },
        rules: {
            "no-console": "off",
            "no-magic-numbers": "off"
        }
    },
    {
        files: [
            "tools/lint.mjs",
            "tests/integration/fixtures.mjs",
            "tests/integration/shortcuts/alert.mjs",
            "tests/integration/shortcuts/route.mjs",
            "tests/integration/terminal-check.mjs",
            "tests/integration/terminal-privacy/qualify.mjs",
            "tests/integration/terminal-cwd.mjs"
        ],
        // Stop at the first source or fixture failure. Interactive checks
        // share Finder, Shortcuts and terminal state, or poll for a result.
        rules: { "no-await-in-loop": "off" }
    },

    {
        files: ["tests/**/*.cjs"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "commonjs",
            globals: { ...nodeGlobals, ...commonjsGlobals }
        },
        rules: {
            // Test fixtures are literal on purpose: naming 2480 as a constant
            // derived from the same source as the code under test would make
            // the assertion tautological.
            "no-magic-numbers": "off"
        }
    },

    {
        // These are JXA scripts stitched together or loaded by Shortcuts.
        // Apply ESLint's correctness rules alongside the source and native gates.
        ...js.configs.recommended,
        files: ["tests/integration/**/*.jxa"],
        languageOptions: { ecmaVersion: JXA_ECMA_VERSION, sourceType: "script", globals: jxaGlobals }
    },
    {
        files: ["tests/integration/native-*.jxa"],
        languageOptions: { globals: { __TermAtTarget: "readonly" } }
    },
    {
        files: ["tests/integration/native-body.jxa"],
        languageOptions: {
            globals: { NATIVE_FIXTURES: "readonly", ...Object.fromEntries(nativeModes.map((name) => [name, "readonly"])) }
        }
    },
    {
        files: ["tests/integration/native-modes.jxa"],
        // The companion script invokes these functions after concatenation.
        rules: { "no-unused-vars": ["error", { varsIgnorePattern: `^(${nativeModes.join("|")})$` }] }
    },
    {
        files: ["tests/integration/native-body.jxa", "tests/integration/shortcuts/loader.jxa"],
        // osascript and Shortcuts invoke this entry point.
        rules: { "no-unused-vars": ["error", { varsIgnorePattern: "^run$" }] }
    }
];
