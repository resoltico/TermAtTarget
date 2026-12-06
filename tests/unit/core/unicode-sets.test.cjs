"use strict";

/*
 * The encoded Unicode tables, decoded and searched. The encoder that writes
 * them is tools/unicode/ranges.mjs; the two are tested against each other.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const sets = require("../../../src/core/unicode-sets.js");

test("an empty table is empty, and a table of one point is that point", () => {
    assert.deepEqual(sets.decode(""), []);
    assert.deepEqual(sets.decode("0"), [[0, 0]]);
    assert.deepEqual(sets.decode("a.2,3"), [[10, 12], [16, 16]]);
});

test("search finds each range's ends and nothing either side", () => {
    const ranges = [[10, 12], [16, 16], [100, 200]];

    for (const point of [10, 11, 12, 16, 100, 150, 200]) {
        assert.equal(sets.contains(ranges, point), true, String(point));
    }

    for (const point of [0, 9, 13, 15, 17, 99, 201]) {
        assert.equal(sets.contains(ranges, point), false, String(point));
    }

    assert.equal(sets.contains([], 0), false);
    assert.equal(sets.contains(ranges, undefined), false, "past either end of a text");
    assert.equal(sets.contains(ranges, Number.NaN), false);
    assert.equal(sets.contains(ranges, 10.5), false);
});

test("the tables declare Unicode 18", () => {
    assert.equal(sets.UNICODE_VERSION, "18.0.0");
});

test("the public lookups select the corresponding Unicode tables", () => {
    // PHAGS-PA RA joins to the left only, and Arabic ALEF to the right only.
    assert.equal(sets.joinsLeft(0xA872), true);
    assert.equal(sets.joinsRight(0xA872), false);
    assert.equal(sets.joinsLeft(0x0627), false);
    assert.equal(sets.joinsRight(0x0627), true);
    assert.equal(sets.isTransparent(0x064E), true);
    assert.equal(sets.isTransparent(0x0627), false);
    assert.equal(sets.isVirama(0x094D), true);
    assert.equal(sets.isVirama(0x064E), false);
    assert.equal(sets.isDefinedVariation(0x2764, 0xFE0F), true);
    assert.equal(sets.isDefinedVariation(0x2764, 0xFE0D), false);
});
