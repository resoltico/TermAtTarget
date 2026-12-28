"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const load = () => import("../../../tools/lint/workflow-rules.mjs");

const PINNED = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
const workflow = (uses) => `jobs:\n  candidate:\n    steps:\n      - uses: ${uses}\n`;

test("workflow files are recognised by extension", async () => {
    const { isWorkflow } = await load();

    assert.equal(isWorkflow("quality.yml"), true);
    assert.equal(isWorkflow("release.yaml"), true);
    assert.equal(isWorkflow("quality.yml.bak"), false);
    assert.equal(isWorkflow("notes.md"), false);
    assert.equal(isWorkflow("yml"), false);
});

test("finding no workflows is an error, not a pass", async () => {
    const { assertWorkflowsFound } = await load();

    assert.throws(() => assertWorkflowsFound([]), /no workflows found/u);
    assert.doesNotThrow(() => assertWorkflowsFound(["quality.yml"]));
});

test("the gate reports success after processing the repository workflows", async () => {
    const { checkWorkflows } = await load();
    const linted = [];

    assert.match(
        await checkWorkflows({
            run: (files) => linted.push(...files)
        }),
        /workflows, actionlint passed/u
    );
    assert.ok(linted.length > 0, "actionlint must be given the workflows");
});

test("actionlint is given every workflow, by absolute path", async () => {
    // A relative path would resolve against the process's directory rather
    // than the repository, and actionlint would report on nothing.
    const { checkWorkflows } = await load();
    const linted = [];

    await checkWorkflows({
        files: ["quality.yml", "build.yml"],
        read: () => Promise.resolve(workflow(PINNED)),
        run: (files) => linted.push(...files)
    });

    assert.equal(linted.length, 2);

    for (const file of linted) {
        assert.match(file, /^\/.*\.github\/workflows\/\w+\.yml$/u, file);
    }
});

test("only workflow files are selected, in a stable order", async () => {
    const { selectWorkflows } = await load();

    // Anything else in the directory must not be handed to actionlint, and
    // the order must not depend on how the filesystem happened to list it.
    assert.deepEqual(
        selectWorkflows(["release.yml", "notes.md", "quality.yml", "old.yml.bak"]),
        ["quality.yml", "release.yml"]
    );
    assert.deepEqual(selectWorkflows([]), []);
});

test("an empty workflow directory fails the check", async () => {
    const { checkWorkflows } = await load();

    await assert.rejects(() => checkWorkflows({ files: [] }), /no workflows found/u);
});

test("actionlint requires ShellCheck and runs it against workflow shells", async () => {
    // The default runner takes its exec so this can be asserted anywhere,
    // not only on a machine that has actionlint installed.
    const { runActionlint } = await load();
    const calls = [];

    runActionlint(["/a/quality.yml"], (...args) => calls.push(args));

    assert.deepEqual(calls, [
        ["shellcheck", ["--version"], { stdio: "ignore" }],
        ["actionlint", ["-shellcheck", "shellcheck", "/a/quality.yml"], { stdio: "inherit" }]
    ]);
});

test("missing workflow tools give installation guidance and existing failures still fail", async () => {
    const { runActionlint } = await load();
    const files = ["/a/workflow.yml"];
    const absent = Object.assign(new Error("not installed"), { code: "ENOENT" });
    const failed = new Error("invalid workflow");

    for (const [missing, message] of [
        ["shellcheck", /shellcheck is required.*CONTRIBUTING\.md/u],
        ["actionlint", /actionlint is required.*CONTRIBUTING\.md/u]
    ]) {
        assert.throws(() => runActionlint(files, (tool) => {
            if (tool === missing) {
                throw absent;
            }
        }), message);
    }
    assert.throws(() => runActionlint(files, () => {
        throw failed;
    }), (error) => error === failed);
});

/*
 * Actions must be pinned to a commit.
 *
 * A tag is a moveable label: whoever owns the action repository can point v4
 * at different code tomorrow, and it would run with whatever permissions the
 * job holds. The repository has pinned by SHA from the start and dependabot
 * keeps the pins current — but nothing checked it, so a single unpinned line
 * would have gone in unnoticed.
 */

test("pinned and repository-local actions are accepted", async () => {
    const { assertPinned } = await load();

    assert.doesNotThrow(() => assertPinned("quality.yml", workflow(`"${PINNED}" # version note`)));
    assert.doesNotThrow(() => assertPinned("quality.yml", workflow("./.github/actions/build")));
});

test("actions and reusable workflows require full commit pins in any YAML style", async () => {
    const { assertPinned } = await load();
    const text = [
        "jobs:",
        '  caller: { "uses": "org/repo/.github/workflows/check.yml@main" }',
        "  candidate:",
        "    steps:",
        '      - { "uses": "actions/checkout@v4" }',
        "      - uses: actions/checkout@3d3c42e",
        "      - uses: actions/checkout"
    ].join("\n");

    assert.throws(() => assertPinned("release.yml", text),
        /release\.yml: .*check\.yml@main, actions\/checkout@v4, actions\/checkout@3d3c42e, actions\/checkout/u);
});

test("comments and shell script text that mention uses are not actions", async () => {
    const { assertPinned } = await load();
    const text = "jobs:\n  candidate:\n    steps:\n      # uses: fake/action@v4\n      - run: |\n          uses: text\n";

    assert.doesNotThrow(() => assertPinned("quality.yml", text));
});

test("a missing or malformed job mapping cannot pass as a clean workflow", async () => {
    const { assertPinned } = await load();

    for (const text of ["", "jobs: {}", "jobs: []", "jobs: invalid"]) {
        assert.throws(() => assertPinned("quality.yml", text), /must declare at least one job/u);
    }
});

test("a workflow is read as text, from where workflows live", async () => {
    // As bytes, every pinning pattern matches nothing and each workflow looks
    // perfectly pinned.
    const { readWorkflow } = await load();
    const calls = [];

    await readWorkflow("quality.yml", (...args) => calls.push(args));
    assert.equal(calls.length, 1);
    assert.match(calls[0][0], /\.github\/workflows\/quality\.yml$/u);
    assert.equal(calls[0][1], "utf8");
});

/*
 * The workflow gate as a whole: which files it reads, whether it consults
 * actionlint, and that it can be shown to fail rather than only observed
 * passing against a repository that is already correct.
 */

test("the gate reads the workflows it was given", async () => {
    // Driven against fixtures, so it can be shown to fail rather than only
    // observed passing against a repository that is already correct.
    const { checkWorkflows } = await load();

    await assert.rejects(
        () => checkWorkflows({
            files: ["bad.yml"],
            read: () => Promise.resolve(workflow("actions/checkout@v4"))
        }),
        /must be pinned to a commit SHA/u
    );

    assert.match(
        await checkWorkflows({
            files: ["good.yml"],
            read: () => Promise.resolve(`${workflow(PINNED)}  caller: {uses: ./.github/workflows/check.yml}\n`),
            run: () => undefined
        }),
        /1 workflows/u
    );
});

test("the workflow gate rejects failure exemptions on jobs and steps", async () => {
    const { checkWorkflows } = await load();
    const sources = [
        "jobs: {source-quality: {continue-on-error: true, steps: [{run: npm run quality}]}}",
        "jobs: {source-quality: {steps: [{run: npm run quality, continue-on-error: true}]}}"
    ];

    await Promise.all(sources.map((source) => assert.rejects(() => checkWorkflows({
        files: ["quality.yml"], read: () => Promise.resolve(source)
    }), /quality\.yml: source-quality must not use continue-on-error/u)));
});

test("workflow gate propagates failures from actionlint", async () => {
    const { checkWorkflows } = await load();
    const failed = new Error("invalid workflow");

    await assert.rejects(() => checkWorkflows({
        files: ["good.yml"], read: () => Promise.resolve(workflow(PINNED)), run: () => {
            throw failed;
        }
    }), (error) => error === failed);
});

test("the commit pin must be the whole reference", async () => {
    const { assertPinned } = await load();

    assert.doesNotThrow(() => assertPinned("quality.yml", workflow(PINNED)));
    assert.throws(() => assertPinned("quality.yml", workflow(`${PINNED  }x`)), /must be pinned to a commit SHA/u);
});
