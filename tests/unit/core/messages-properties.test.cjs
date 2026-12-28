"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fc = require("fast-check");
const { render } = require("../../../src/core/messages.js");
const VALUE = fc.oneof(fc.string({ unit: "binary" }), fc.constantFrom("$&", "$1", "$<path>", "{terminal}", "{path}", "{code}"));

test("interpolation inserts values verbatim, even when they contain placeholders or dollar signs", async () => {
    await fc.assert(fc.property(VALUE, VALUE, (terminal, path) => {
        assert.equal(render("en", "launchFailed.message", { terminal, path, domain: "AppKit", code: 3 }),
            `macOS couldn't hand ${path} to ${terminal} (AppKit 3). Check that ${terminal} opens on its own. For a protected folder, check ${terminal}'s access in Files & Folders.`);
    }));
    assert.equal(render("en", "terminalMissing.summary", { terminal: "{terminal}$&" }), "{terminal}$& isn't installed");
});
