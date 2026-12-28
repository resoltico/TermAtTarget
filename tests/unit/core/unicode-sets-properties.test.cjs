"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fc = require("fast-check");
const { decode } = require("../../../src/core/unicode-sets.js");

function pointsIn(ranges) {
    const points = new Set();
    for (const [first, last] of ranges) {
        for (let point = first; point <= last; point += 1) {
            points.add(point);
        }
    }

    return [...points].sort((first, second) => first - second);
}

function expectedRanges(input) {
    const expected = [];

    for (const point of pointsIn(input)) {
        const last = expected.at(-1);
        if (last && last[1] + 1 === point) {
            last[1] = point;
        } else {
            expected.push([point, point]);
        }
    }

    return expected;
}

test("whatever the encoder writes, the decoder reads back as the same set", async () => {
    const { encodeRanges } = await import("../../../tools/unicode/ranges.mjs");
    const RANGE = fc.tuple(fc.integer({ min: 0, max: 0x10FFFF }), fc.integer({ min: 0, max: 300 }))
        .map(([first, length]) => ({ first, last: Math.min(first + length, 0x10FFFF) }));

    await fc.assert(fc.property(fc.array(RANGE, { maxLength: 30 }), (ranges) => {
        const expected = expectedRanges(ranges.map(({ first, last }) => [first, last]));

        assert.deepEqual(decode(encodeRanges(ranges)), expected);
    }));
});
