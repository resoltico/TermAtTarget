"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const load = () => import("../../integration/terminal-cwd.mjs");

test("lsof names preserve literal Unicode and decode escaped UTF-8 bytes", async () => {
    const { decodeLsofName } = await load();
    assert.equal(decodeLsofName("/work/😀"), "/work/😀");
    assert.equal(decodeLsofName(String.raw`/work/\xf0\x9f\x98\x80`), "/work/😀");
    assert.equal(decodeLsofName(String.raw`/work/😀 \x41`), "/work/😀 A");
    assert.equal(decodeLsofName("/work/é"), "/work/é");
});

test("lsof names distinguish literal escape-like spellings from escaped controls", async () => {
    const { decodeLsofName } = await load();
    assert.equal(decodeLsofName(String.raw`/work/\\x20`), String.raw`/work/\x20`);
    assert.equal(decodeLsofName(String.raw`/work/line\nbreak\tspace`), "/work/line\nbreak\tspace");
    assert.equal(decodeLsofName(String.raw`/work/\\n`), String.raw`/work/\n`);
});
