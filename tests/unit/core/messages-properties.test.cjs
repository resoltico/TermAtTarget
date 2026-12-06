"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fc = require("fast-check");
const { render } = require("../../../src/core/messages.js");
const VALUE = fc.oneof(fc.string({ unit: "binary" }), fc.constantFrom("$&", "$1", "$<path>", "{terminal}", "{path}", "{code}"));

test("interpolation inserts values verbatim, even when they contain placeholders or dollar signs", () => {
    fc.assert(fc.property(VALUE, VALUE, (terminal, path) => {
        assert.equal(render("en", "launchFailed.exit", { terminal, path, code: 3 }),
            `${terminal} couldn't be opened at ${path}. The open command exited with status 3. Check that ${terminal} opens on its own.`);
    }));
    assert.equal(render("en", "terminalMissing.summary", { terminal: "{terminal}$&" }), "{terminal}$& isn't installed");
});
