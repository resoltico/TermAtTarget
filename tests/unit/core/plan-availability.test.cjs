"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { destination } = require("../../../src/core/plan.js");
const { fault } = require("../../../src/core/outcomes.js");
const { fixture, calls, asked, DEFAULTS } = require("../../helpers.cjs");

const directory = { kind: "directory" };
const selected = (path) => ({ path, slashed: false });
const ports = (io) => [io, io];

test("a folder question selects the parent by default when inside is unreadable", () => {
    const unreadable = { canRead: (path) => path !== "/work" };
    const settings = { ...DEFAULTS, terminal: "ghostty" };
    const io = fixture({}, unreadable);

    assert.equal(destination(selected("/work"), settings, ...ports(io)), "/");
    const [question] = asked(io, "folder");
    assert.deepEqual(question.answers, ["parent"]);
    assert.equal(question.usual, "parent");
    assert.equal(question.omission.answer, "inside");
    assert.equal(question.omission.failure.kind, "terminalNeedsReadableFolder");
});

test("a folder question selects inside when the parent is unreadable", () => {
    const settings = { ...DEFAULTS, terminal: "ghostty" };
    const parentUnreadable = fixture({}, { canRead: (path) => path !== "/" });
    assert.equal(destination(selected("/work"), settings, ...ports(parentUnreadable)), "/work");
    assert.equal(asked(parentUnreadable, "folder")[0].omission.answer, "parent");
});

test("a folder with no usable answer is refused before asking", () => {
    const path = "/work/$parent/child";
    const io = fixture({ "/work/$parent": directory, [path]: directory });

    assert.throws(() => destination(selected(path), { ...DEFAULTS, terminal: "kitty" }, ...ports(io)),
        { kind: "terminalReadsVariables", params: { terminal: "kitty", path } });
    assert.equal(asked(io, "folder").length, 0);
});

test("a link can offer only Follow without resolving the target or suggesting Stay on failure", () => {
    const parent = "/work/$parent";
    const link = `${parent}/link`;
    const io = fixture({ [parent]: directory, [link]: { kind: "symlink" } }, {
        ask(question) {
            assert.deepEqual(question.answers, ["follow"]);
            assert.equal(question.omission.answer, "stay");
            assert.equal(question.omission.failure.kind, "terminalReadsVariables");
            assert.equal(calls(io).includes("readLink"), false);
            return "follow";
        },
        readLink() {
            throw fault("fileMissing", { operation: "readLink", path: link, domain: "test", code: 260, description: "missing" });
        }
    });

    assert.throws(() => destination(selected(link), { ...DEFAULTS, terminal: "kitty" }, ...ports(io)),
        (error) => error.kind === "linkTargetMissing" && error.params.remedy === "none");
});

test("a followed alias with an unusable parent has no Stay remedy", () => {
    const path = "/work/alias";
    const native = { operation: "resolveAlias", path, domain: "test", code: 4, description: "missing" };
    const io = fixture({ [path]: { kind: "alias" } }, {
        canRead: () => false,
        resolveAlias() { throw fault("aliasUnresolved", native); }
    });

    assert.throws(() => destination(selected(path), { ...DEFAULTS, terminal: "ghostty", link: "follow" }, ...ports(io)),
        { kind: "aliasTargetMissing", params: { path, native, remedy: "none" } });
});

test("following a link to a broken alias names that alias and offers a rerun", () => {
    const link = "/work/link";
    const alias = "/work/alias";
    const native = { operation: "resolveAlias", path: alias, domain: "test", code: 4, description: "missing" };
    const io = fixture({ [link]: { kind: "symlink", target: alias }, [alias]: { kind: "alias" } }, {
        ask: () => "follow",
        resolveAlias() { throw fault("aliasUnresolved", native); }
    });

    assert.throws(() => destination(selected(link), DEFAULTS, ...ports(io)),
        { kind: "aliasTargetMissing", params: { path: alias, native, remedy: "rerunStay" } });
});

test("an unexpected error finding one destination prevents offering the other", () => {
    const error = new Error("Folder inspection failed unexpectedly.");
    const io = fixture({}, {
        directoryFacts(path) {
            if (path === "/work") {
                throw error;
            }
            return { kind: "directory", identity: "root" };
        }
    });

    assert.throws(() => destination(selected("/work"), DEFAULTS, ...ports(io)), (caught) => caught === error);
    assert.equal(calls(io).includes("ask:folder"), false);
});
