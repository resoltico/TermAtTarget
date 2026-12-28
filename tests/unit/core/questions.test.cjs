"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { startQuestion, folderQuestion, linkQuestion, groupQuestion, questionText } = require("../../../src/core/questions.js");
const { refuse } = require("../../../src/core/outcomes.js");

const FILES = { home: () => "/Users/test", isPackage: (path) => path.endsWith(".app") };

test("the first question offers a folder only with usable settings", () => {
    for (const [terminal, reason, answers, usual] of [
        ["Ghostty", "ready", ["settings", "choose"], "choose"],
        ["Ghostty", "missing", ["settings"], "settings"],
        [null, "unrecognised", ["settings"], "settings"]
    ]) {
        assert.deepEqual(startQuestion(terminal, reason), { id: "start", params: { terminal, reason }, answers, usual });
    }
});

test("folder and package questions describe where the item came from and offer both choices", () => {
    for (const [name, subject] of [["Project", "folder"], ["Demo.app", "package"]]) {
        for (const via of [null, "alias", "symlink"]) {
            assert.deepEqual(folderQuestion(`/Users/test/${name}`, via, "kitty", FILES), {
                id: "folder", home: "/Users/test",
                params: { terminal: "kitty", via, subject, name: `\u{2068}${name}\u{2069}`, parent: "~" },
                answers: ["parent", "inside"],
                usual: "inside"
            });
        }
    }
});

test("a failed package lookup leaves the folder's choices available with ordinary folder wording", () => {
    const files = { ...FILES, isPackage: () => { throw new Error("missing metadata"); } };

    assert.deepEqual(folderQuestion("/work/Demo.app", null, "Terminal", files), {
        id: "folder", home: "/Users/test",
        params: { terminal: "Terminal", via: null, subject: "folder", name: "\u{2068}Demo.app\u{2069}", parent: "/\u{2068}work\u{2069}" },
        answers: ["parent", "inside"],
        usual: "inside"
    });
});

test("links offer their own location or their target, naming the link kind", () => {
    for (const via of ["alias", "symlink"]) {
        assert.deepEqual(linkQuestion("/work/a\u202E", via, "Terminal", FILES), {
            id: "link", home: "/Users/test",
            params: { terminal: "Terminal", via, name: '\u{2068}"a\\u{202E}"\u{2069}', parent: "/\u{2068}work\u{2069}" },
            answers: ["stay", "follow"],
            usual: "follow"
        });
    }
});

test("each declared question fits a Standard Additions dialog with Cancel", () => {
    const questions = [
        ...["ready", "missing", "unrecognised"].map((reason) => startQuestion("Terminal", reason)),
        ...[null, "alias", "symlink"].map((via) => folderQuestion("/work/Demo.app", via, "Terminal", FILES)),
        ...["alias", "symlink"].map((via) => linkQuestion("/work/link", via, "Terminal", FILES)),
        groupQuestion("/work", "Terminal", FILES.home())
    ];

    for (const { answers, usual } of questions) {
        assert.ok(answers.length <= 2, answers);
        assert.ok(answers.includes(usual));
    }
});

test("the shared-folder confirmation shortens home and preserves escaping and direction isolation", () => {
    const question = groupQuestion("/Users/test/مرحبا ٤\u202E", "Terminal", FILES.home());

    assert.equal(questionText(question, "en"),
        'Open Terminal at "~/\u{2068}مرحبا ٤\\u{202E}\u{2069}", the folder containing the selected files?');
});

test("the physical destination preview shortens the home path independently of the selected spelling", () => {
    const question = {
        ...folderQuestion("/work/link/project", null, "Terminal", FILES),
        previews: [{ answer: "inside", path: "/Users/test/project" }]
    };

    assert.equal(questionText(question, "en"),
        "Where should Terminal open?\n\nFolder: \u{2068}project\u{2069}\nIn: /\u{2068}work\u{2069}/\u{2068}link\u{2069}\n\n“Open Inside” opens ~/\u{2068}project\u{2069}.");
});

test("a question with an omitted choice explains that absence using an absolute path", () => {
    const path = "/Users/test/$links";
    const omission = { answer: "stay", failure: refuse("terminalReadsVariables", { terminal: "kitty", path }) };
    for (const [kind, firstLine] of [
        ["symlink", /^Follow this symbolic link to open kitty\?/u],
        ["alias", /^Follow this Finder alias to open kitty\?/u]
    ]) {
        const question = { ...linkQuestion(`${path}/project`, kind, "kitty", FILES), omission };
        const prompt = questionText(question, "en");

        assert.match(prompt, firstLine);
        assert.ok(prompt.includes("In: ~/\u{2068}$links\u{2069}"));
        assert.ok(prompt.endsWith('\n\n“Open Where It Is” is unavailable. kitty reads "$" in a folder\'s path as the start of a variable, so it would open somewhere other than /\u{2068}Users\u{2069}/\u{2068}test\u{2069}/\u{2068}$links\u{2069}.'));
    }
});
