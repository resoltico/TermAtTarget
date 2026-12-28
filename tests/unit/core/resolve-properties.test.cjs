"use strict";

/*
 * Following links, for every shape of chain.
 *
 * Every filesystem here is built so the answer is known before resolution
 * runs: a chain ending at a directory named in advance, a cycle of a chosen
 * length, a link whose target climbs out with "..". Nothing is checked by
 * resolving it a second way, which would agree with the code about a mistake.
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const fc = require("fast-check");
const { physicalPath, resolveTarget } = require("../../../src/core/resolve.js");
const { fixture, cyclicFixture } = require("../../helpers.cjs");

const directory = { kind: "directory" };
const link = (target) => ({ kind: "symlink", target });
const alias = (target) => ({ kind: "alias", target });
const LINK_LIMIT = 32;

/*
 * A name for a fake filesystem entry: any text, with the two characters a name
 * cannot hold mapped away, and a leading letter so it is never "." or "..".
 */
const NAME = fc.string({ unit: "binary", minLength: 1 })
    .map((text) => `n${text.replaceAll("/", "∕").replaceAll("\0", "␀")}`);

function names(count) {
    return fc.uniqueArray(NAME, { minLength: count, maxLength: count });
}

function chainCases(hops) {
    return fc.tuple(names(hops + 1), fc.array(fc.boolean(), { minLength: hops, maxLength: hops }));
}

// /first -> /second -> ... -> /goal, through aliases and symbolic links.
function linkChain(entries, aliases) {
    const [goal, ...links] = entries;
    const items = { [`/${goal}`]: directory };

    links.forEach((name, index) => {
        const makeLink = aliases[index] ? alias : link;
        items[`/${name}`] = makeLink(`/${index === 0 ? goal : links[index - 1]}`);
    });

    return { items, start: `/${links.at(-1)}`, goal: `/${goal}` };
}

test("a chain of links within the budget reaches the directory it ends at", async () => {
    const CHAIN = fc.integer({ min: 1, max: LINK_LIMIT }).chain(chainCases);

    await fc.assert(fc.property(CHAIN, ([entries, aliases]) => {
        const { items, start, goal } = linkChain(entries, aliases);

        assert.deepEqual(resolveTarget(start, fixture(items)), { path: goal, facts: directory });
    }));
});

test("one link past the budget is refused, however the chain is named", async () => {
    await fc.assert(fc.property(chainCases(LINK_LIMIT + 1), ([entries, aliases]) => {
        const { items, start } = linkChain(entries, aliases);

        assert.throws(() => resolveTarget(start, fixture(items)), { kind: "tooManyLinks" });
    }));
});

test("an alias cycle of any length exhausts the shared budget", async () => {
    const CYCLE = fc.integer({ min: 1, max: 12 }).chain((length) => names(length));

    await fc.assert(fc.property(CYCLE, (ring) => {
        const items = {};

        ring.forEach((name, index) => {
            items[`/${name}`] = alias(`/${ring[(index + 1) % ring.length]}`);
        });

        assert.throws(() => resolveTarget(`/${ring[0]}`, cyclicFixture(items)),
            { kind: "tooManyLinks", params: { path: `/${ring[0]}` } });
    }));
});

test("a link partway through a path is followed before '..' is applied", async () => {
    // /base/hop/../end, where hop -> /far/deep. In filesystem order the '..'
    // climbs out of /far/deep, so the answer is /far/end, not /base/end.
    await fc.assert(fc.property(names(5), ([base, hop, far, deep, end]) => {
        const io = fixture({
            [`/${base}`]: directory,
            [`/${base}/${hop}`]: link(`/${far}/${deep}`),
            [`/${far}`]: directory,
            [`/${far}/${deep}`]: directory,
            [`/${far}/${end}`]: directory
        });

        assert.equal(physicalPath(`/${base}/${hop}/../${end}`, io), `/${far}/${end}`);
    }));
});

test("a relative link target is read from the link's own folder", async () => {
    // Two folders deep, so that "../" climbs to a folder and not to the root:
    // from the root, "../x" and "x" both land at /x, and a target read from
    // the wrong folder would look right.
    await fc.assert(fc.property(names(5), fc.boolean(), ([top, folder, name, sibling, beside], climbs) => {
        const io = fixture({
            [`/${top}`]: directory,
            [`/${top}/${folder}`]: directory,
            [`/${top}/${folder}/${name}`]: link(climbs ? `../${sibling}` : beside),
            [`/${top}/${sibling}`]: directory,
            [`/${top}/${folder}/${beside}`]: directory
        });
        const expected = climbs ? `/${top}/${sibling}` : `/${top}/${folder}/${beside}`;

        assert.deepEqual(resolveTarget(`/${top}/${folder}/${name}`, io), { path: expected, facts: directory });
    }));
});
