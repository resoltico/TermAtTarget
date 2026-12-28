"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { execute } = require("../../../src/core/workflow.js");
const { fault, cancelled } = require("../../../src/core/outcomes.js");
const { assertRefused } = require("../../outcome-checks.cjs");
const { fixture, hostFor, calls, asked } = require("../../helpers.cjs");

const UNSAFE = "/work/$HOME project";
const NO_TARGET = "/work/absent";
const ALIAS = "/work/alias";
const LINK = "/work/link";

function native(path, operation = "inspect") {
    return { operation, path, domain: "NSCocoaErrorDomain", code: 260, description: "missing" };
}

function kitty(entries, overrides = {}, folder = "ask") {
    return fixture({ [UNSAFE]: { kind: "directory" }, ...entries }, overrides, { terminal: "kitty", folder });
}

function kittyRefusal(io, input) {
    assertRefused(execute(input === null ? [] : [input], hostFor(io)), "terminalReadsVariables", { terminal: "kitty", path: UNSAFE });
    assert.equal(calls(io).includes("launch"), false);
}

test("kitty refuses a chosen folder, a file's parent and a fixed folder policy when the destination contains a dollar", () => {
    kittyRefusal(kitty({ [`${UNSAFE}/file`]: { kind: "file" } }), `${UNSAFE}/file`);
    kittyRefusal(kitty({}, { chooseFolder: () => UNSAFE }), null);
    kittyRefusal(kitty({}, {}, "inside"), UNSAFE);
    kittyRefusal(kitty({ [`${UNSAFE}/child`]: { kind: "directory" } }, {}, "parent"), `${UNSAFE}/child`);
});

test("a broken alias offers a rerun choice only when the alias question was asked", () => {
    for (const policy of ["ask", "follow", "stay"]) {
        const details = native(ALIAS, "resolveAlias");
        const io = fixture({ [ALIAS]: { kind: "alias" } }, {
            resolveAlias() { throw fault("aliasUnresolved", details); }
        }, { link: policy });
        const result = execute([ALIAS], hostFor(io));

        if (policy === "stay") {
            assert.deepEqual(result, { kind: "handedOff", terminal: "terminal", path: "/work" });
        } else {
            assertRefused(result, "aliasTargetMissing", { path: ALIAS, native: details, remedy: policy === "ask" ? "rerunStay" : "settingsStay" });
            assert.equal(calls(io).includes("launch"), false);
        }
    }
});

function missingSelectionIO(error) {
    return fixture({}, { inspect() { throw error; } });
}

function missingTargetIO(policy, target = NO_TARGET, entries = {}) {
    const io = fixture({ [LINK]: { kind: "symlink", target }, ...entries }, {}, { link: policy });
    const { inspect } = io;
    io.inspect = (path) => {
        if (path === NO_TARGET) {
            throw fault("fileMissing", native(path));
        }

        return inspect(path);
    };

    return io;
}

test("a missing selection is refused with the received path and native details", () => {
    const io = missingSelectionIO(fault("fileMissing", native(NO_TARGET)));

    assertRefused(execute([NO_TARGET], hostFor(io)), "selectionMissing", { path: NO_TARGET, native: native(NO_TARGET) });
    assert.equal(calls(io).includes("launch"), false);
});

test("following a dangling link identifies the link and failing target", () => {
    for (const [input, policy, remedy] of [[LINK, "ask", "rerunStay"], [LINK, "follow", "settingsStay"], [`${LINK}/`, "stay", "none"]]) {
        const io = missingTargetIO(policy);

        assertRefused(execute(input === null ? [] : [input], hostFor(io)), "linkTargetMissing", { path: LINK, native: native(NO_TARGET), remedy });
        assert.equal(calls(io).includes("launch"), false);
    }
});

test("following an indirect link reports the path where resolution encountered a missing component", () => {
    const missingChild = `${NO_TARGET}/child`;
    const second = "/work/second";
    const entries = { [second]: { kind: "symlink", target: missingChild } };

    for (const [target, links] of [[missingChild, {}], [second, entries]]) {
        const io = missingTargetIO("follow", target, links);

        assertRefused(execute([LINK], hostFor(io)), "linkTargetMissing", { path: LINK, native: native(NO_TARGET), remedy: "settingsStay" });
        assert.equal(calls(io).includes("launch"), false);
    }
});

test("a folder that vanishes after it is offered is refused as a missing destination", () => {
    const io = fixture({}, {
        ask(question) {
            delete io.items["/work"];
            return question.usual;
        },
        inspect(path) {
            if (io.items[path] === undefined) {
                throw fault("fileMissing", native(path));
            }
            return io.items[path];
        }
    });

    assertRefused(execute(["/work"], hostFor(io)), "destinationMissing", { path: "/work", native: native("/work") });
    assert.equal(calls(io).includes("launch"), false);
});

test("permission and unexpected native failures propagate without a terminal request", () => {
    for (const [domain, code] of [["NSCocoaErrorDomain", 257], ["OtherDomain", 260]]) {
        const error = fault("native", { ...native(NO_TARGET), domain, code });
        const io = missingSelectionIO(error);

        assert.throws(() => execute([NO_TARGET], hostFor(io)), (caught) => caught === error);
        assert.equal(calls(io).includes("launch"), false);
    }
});

test("a permission fault or an unexpected error during link following keeps its identity", () => {
    const errors = [
        fault("native", { ...native(LINK, "readLink"), code: 257 }),
        Object.assign(new Error("unexpected"), { kind: "aliasUnresolved" })
    ];

    for (const error of errors) {
        const io = fixture({ [LINK]: { kind: "symlink" } }, {
            readLink() { throw error; }
        });

        assert.throws(() => execute([LINK], hostFor(io)), (caught) => caught === error);
        assert.equal(calls(io).includes("launch"), false);
    }
});

test("classified filesystem denials and path length failures become refusals without launching", () => {
    for (const [failure, code, refusal] of [
        ["permissionDenied", 257, "locationUnreadable"], ["pathInvalidName", 258, "pathTooLong"], ["pathLengthExceeded", 258, "pathTooLong"]
    ]) {
        const io = missingSelectionIO(fault(failure, { ...native(NO_TARGET), code }));

        assertRefused(execute([NO_TARGET], hostFor(io)), refusal, { path: NO_TARGET });
        assert.equal(calls(io).includes("launch"), false);
    }
});

test("an unexpected error resembling a path fault keeps its identity", () => {
    const error = Object.assign(new Error("Unexpected"), { kind: "pathInvalidName", params: { path: NO_TARGET } });
    const io = missingSelectionIO(error);

    assert.throws(() => execute([NO_TARGET], hostFor(io)), (caught) => caught === error);
});

test("a native link limit names the selected path even when validating a different folder", () => {
    const details = fault("symlinkLoop", { ...native("/work"), code: 256 });
    const direct = missingSelectionIO(details);
    const file = "/work/file";
    const fromParent = fixture({ [file]: { kind: "file" } }, {
        inspect(path) {
            if (path === file) {
                return { kind: "file" };
            }
            throw details;
        }
    });

    assertRefused(execute([NO_TARGET], hostFor(direct)), "tooManyLinks", { path: NO_TARGET });
    assertRefused(execute([file], hostFor(fromParent)), "tooManyLinks", { path: file });
    assert.equal(calls(fromParent).includes("launch"), false);
});

test("a folder choice shows the physical alternatives and refuses a retargeted symlink", () => {
    const folder = { kind: "directory" };
    const io = fixture({
        "/work/spelling": { kind: "symlink", target: "/first" },
        "/work/spelling/child": folder,
        "/first": folder,
        "/first/child": folder,
        "/second": folder,
        "/second/child": folder
    }, {
        ask(question) {
            assert.deepEqual(question.previews, [{ answer: "parent", path: "/first" }, { answer: "inside", path: "/first/child" }]);
            io.items["/work/spelling"].target = "/second";
            return "inside";
        }
    });

    assertRefused(execute(["/work/spelling/child"], hostFor(io)), "destinationChanged", { path: "/first/child" });
    assert.equal(calls(io).includes("launch"), false);
});

test("a slashed link retargeted during Follow refuses the previous target", () => {
    const io = fixture({
        [LINK]: { kind: "symlink", target: "/old" },
        "/old": { kind: "directory" },
        "/new": { kind: "directory" }
    }, {
        ask() {
            io.items[LINK].target = "/new";
            return "follow";
        }
    });

    assertRefused(execute([`${LINK}/`], hostFor(io)), "destinationChanged", { path: "/old" });
    assert.equal(calls(io).includes("launch"), false);
});

test("a shared folder replaced at the same name is refused after the question", () => {
    const io = fixture({ "/work/one": { kind: "file" }, "/work/two": { kind: "file" } }, {
        ask(question) {
            io.items["/work"] = { kind: "directory", identity: "different-directory" };
            return question.usual;
        }
    });

    assertRefused(execute(["/work/one", "/work/two"], hostFor(io)), "destinationChanged", { path: "/work" });
    assert.equal(calls(io).includes("launch"), false);
});

test("an unidentifiable destination refuses before any handoff", () => {
    const io = fixture({ "/work": { kind: "directory", identity: null }, "/work/file": { kind: "file" } });

    assertRefused(execute(["/work/file"], hostFor(io)), "destinationIdentityUnavailable", { path: "/work" });
    assert.equal(calls(io).includes("launch"), false);
});

test("Kitty's dollar restriction checks the physical handoff rather than the spelling", () => {
    const io = kitty({
        "/work/lexical": { kind: "symlink", target: UNSAFE },
        "/work/lexical/file": { kind: "file" },
        "/work/$onlyLexical": { kind: "symlink", target: "/work" },
        "/work/$onlyLexical/file": { kind: "file" }
    });

    assertRefused(execute(["/work/lexical/file"], hostFor(io)), "terminalReadsVariables", { terminal: "kitty", path: UNSAFE });
    assert.deepEqual(execute(["/work/$onlyLexical/file"], hostFor(io)), { kind: "handedOff", terminal: "kitty", path: "/work" });
    assert.deepEqual(io.events.filter(([name]) => name === "launch"), [["launch", "/work", "kitty"]]);
});

test("same-folder file selection confirms one physical handoff", () => {
    const io = fixture({
        "/work/one": { kind: "file" },
        "/link/two": { kind: "file" },
        "/link": { kind: "symlink", target: "/work" }
    }, { home: () => "/work" });

    const outcome = execute(["/work/one", "/link/two"], hostFor(io));
    const questions = asked(io, "group");
    assert.deepEqual(outcome, { kind: "handedOff", terminal: "terminal", path: "/work" });
    assert.deepEqual(questions.map(({ answers, params }) => [answers, params.path]), [[["open"], "~"]]);
    assert.equal(calls(io).filter((name) => name === "launch").length, 1);
});

test("multiple selection states the restriction without opening a file, alias, folder or special file", () => {
    const cases = [
        ["/other/file", { "/other": { kind: "directory" }, "/other/file": { kind: "file" } }],
        ["/work/alias", { "/work/alias": { kind: "alias" } }],
        ["/work/socket", { "/work/socket": { kind: "special" } }],
        ["/work/", {}]
    ];

    for (const [path, entries] of cases) {
        const io = fixture({ "/work/file": { kind: "file" }, ...entries });

        assertRefused(execute(["/work/file", path], hostFor(io)), "multipleSelection", {});
        assert.equal(calls(io).includes("launch"), false);
        assert.equal(calls(io).includes("resolveAlias"), false);
        assert.equal(asked(io, "group").length, 0);
    }
});

test("cancelling the shared-folder question leaves no handoff", () => {
    const io = fixture({ "/work/one": { kind: "file" }, "/work/two": { kind: "file" } }, { ask() { throw cancelled(); } });

    assert.deepEqual(execute(["/work/one", "/work/two"], hostFor(io)), { kind: "cancelled" });
    assert.equal(calls(io).includes("launch"), false);
});

test("a large shared-folder selection observes the destination once per confirmation phase", () => {
    const paths = Array.from({ length: 64 }, (_unused, index) => `/work/file-${index}`);
    const io = fixture(Object.fromEntries(paths.map((path) => [path, { kind: "file" }])));

    assert.deepEqual(execute(paths, hostFor(io)), { kind: "handedOff", terminal: "terminal", path: "/work" });
    assert.deepEqual(io.events.filter(([name]) => name === "directoryFacts"),
        [["directoryFacts", "/work"], ["directoryFacts", "/work"]]);
});
