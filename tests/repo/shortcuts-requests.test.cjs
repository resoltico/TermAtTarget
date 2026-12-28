"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { access, chmod, lstat, mkdir, mkdtemp, readFile, writeFile, rm, symlink } = require("node:fs/promises");
const { tmpdir, userInfo } = require("node:os");
const path = require("node:path");
const { runInNewContext } = require("node:vm");

const moduleName = "../../tests/integration/shortcuts/request.mjs";
const load = () => import(moduleName);
const requestFile = (directory) => path.join(directory, "request");
const observationFile = (directory) => path.join(directory, "last-input.json");

async function inStage(run) {
    const directory = await mkdtemp(path.join(tmpdir(), "termattarget-request-"));

    try {
        await run(directory);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

test("the QA stage uses a private owned root and retains an existing stage", () => inStage(async (directory) => {
    const { createPrivateStage } = await load();
    const root = path.join(directory, "root");
    const stage = path.join(root, "active");

    await createPrivateStage(stage);
    assert.match((await lstat(root)).mode.toString(8), /700$/u);
    assert.match((await lstat(stage)).mode.toString(8), /700$/u);
    await assert.rejects(() => createPrivateStage(stage), { code: "EEXIST" });
    await assert.rejects(() => createPrivateStage(stage, -1), /must be a private directory/u);
    await chmod(root, 0o755);
    await assert.rejects(() => createPrivateStage(stage), /must be a private directory/u);
}));

test("the QA stage refuses a symbolic link as its root", () => inStage(async (directory) => {
    const { createPrivateStage } = await load();
    const target = path.join(directory, "target");
    const linked = path.join(directory, "linked");

    await mkdir(target, { mode: 0o700 });
    await symlink(target, linked);
    await assert.rejects(() => createPrivateStage(path.join(linked, "active")), /must be a private directory/u);
    await assert.rejects(() => access(path.join(target, "active")), { code: "ENOENT" });
}));

test("the pasted loader looks in the same home-relative stage as the controller", async () => {
    const { HARNESS_DIRECTORY } = await import("../../tests/integration/shortcuts/names.mjs");
    const source = await readFile(require.resolve("../../tests/integration/shortcuts/loader.jxa"), "utf8");
    const { homedir } = userInfo();
    const dollars = Object.assign(() => ({}), {
        NSHomeDirectory: () => homedir,
        NSString: { stringWithContentsOfFileEncodingError(file) {
            assert.equal(file, path.join(HARNESS_DIRECTORY, "request"));
            return null;
        } }
    });
    const globals = { ObjC: { import: () => undefined, unwrap: (value) => value } };
    Reflect.set(globals, "$", dollars);

    assert.throws(() => runInNewContext(`${source}\nrun([], {});`, globals), /no active request/u);
});

test("a verified request clears the stale observation and releases the lease", () => inStage(async (directory) => {
    const { invokeRequest, requireIdle } = await load();
    await writeFile(observationFile(directory), JSON.stringify({ request: "stale" }));

    const result = await invokeRequest(directory, async () => {
        await assert.rejects(() => access(observationFile(directory)), { code: "ENOENT" });
        await assert.rejects(() => invokeRequest(directory, () => assert.fail("overlapping request")), { code: "EEXIST" });
        const request = await readFile(requestFile(directory), "utf8");

        await writeFile(observationFile(directory), JSON.stringify({ request }));
        return { status: 0 };
    });

    assert.equal(result.status, 0);
    await requireIdle(directory);
    await assert.rejects(() => access(requestFile(directory)), { code: "ENOENT" });
}));

test("mismatched evidence or an unconfirmed timed-out CLI quarantines the lease", async () => {
    const { invokeRequest, requireIdle } = await load();
    const timedOut = () => {
        const child = spawnSync(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { timeout: 100 });

        assert.equal(child.error?.code, "ETIMEDOUT");
        throw child.error;
    };
    const wrong = (directory) => writeFile(observationFile(directory), JSON.stringify({ request: "late" }));

    await Promise.all([timedOut, wrong].map((simulate) => inStage(async (directory) => {
        await assert.rejects(() => invokeRequest(directory, () => simulate(directory)));
        await assert.rejects(() => access(requestFile(directory)), { code: "ENOENT" });
        await writeFile(observationFile(directory), JSON.stringify({ request: "a late loader" }));
        await assert.rejects(() => requireIdle(directory), /without a verified loader result/u);
        await assert.rejects(() => invokeRequest(directory, () => assert.fail("quarantined request")), { code: "EEXIST" });
    })));
});

test("a killed controller cannot lend its lease to a new request", () => inStage(async (directory) => {
    const { invokeRequest } = await load();
    const helper = require.resolve(moduleName);
    const script = "const { invokeRequest } = await import(process.argv[1]);" +
        "await invokeRequest(process.argv[2], () => process.kill(process.pid, 'SIGKILL'));";
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", script, helper, directory]);

    assert.equal(child.signal, "SIGKILL");
    await assert.rejects(() => invokeRequest(directory, () => assert.fail("interrupted request")), { code: "EEXIST" });
    await rm(path.join(directory, "request-lease"), { recursive: true });
    const recovered = await invokeRequest(directory, async () => {
        const request = await readFile(requestFile(directory), "utf8");

        await writeFile(observationFile(directory), JSON.stringify({ request }));
        return { status: 0 };
    });
    assert.equal(recovered.status, 0);
}));

test("an unsuccessful child aborts the alert watcher and waits for it to settle", async () => {
    const { EventEmitter, once } = require("node:events");
    const { observeRefusal } = await import("../../tests/integration/shortcuts/alert.mjs");
    const failure = new Error("the child could not start");
    const child = new EventEmitter();
    let settled = false;

    child.kill = () => assert.fail("the missing child cannot be killed");
    const result = observeRefusal(child, async (signal) => {
        await once(signal, "abort");
        settled = true;
        throw Object.assign(new Error("aborted"), { name: "AbortError" });
    });
    child.emit("error", failure);

    await assert.rejects(result, (error) => error === failure);
    assert.equal(settled, true);
});

test("a successful exit lets the in-flight alert check return evidence", async () => {
    const { EventEmitter } = require("node:events");
    const { observeRefusal } = await import("../../tests/integration/shortcuts/alert.mjs");
    const child = new EventEmitter();
    const result = observeRefusal(child, async (signal) => {
        await Promise.resolve();
        assert.equal(signal.aborted, false);
        return "expected message";
    });
    child.emit("exit", 0);

    assert.deepEqual(await result, { status: 0, alert: "expected message" });
});

function signedTerminal(globals) {
    const app = { isNil: () => false, path: { data: "/Applications/Terminal.app" } };
    app.URLByResolvingSymlinksInPath = app;
    globals.$.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier = () => app;
    globals.$.SecRequirementCreateWithString = () => 0;
    globals.$.SecStaticCodeCreateWithPath = () => 0;
    globals.$.SecStaticCodeCheckValidity = () => 0;
    globals.$.CFRelease = () => undefined;
}

function simulatedShortcuts(alerts) {
    const { jxaWorld } = require("../unit/runtime/fake-jxa.cjs");
    const { fakeFoundation } = require("../unit/runtime/fake-foundation.cjs");
    const { globals } = jxaWorld();
    const { bridge } = fakeFoundation();

    Object.assign(globals.$, bridge.ns);
    globals.ObjC.unwrap = bridge.objc.unwrap;
    signedTerminal(globals);
    globals.Application.currentApplication = () => ({
        displayAlert(heading, { message, defaultButton }) {
            alerts.push([heading, message, defaultButton]);
            return { buttonReturned: defaultButton };
        }
    });
    return globals;
}

async function multipleSelectionAlerts(artifact) {
    const alerts = [];
    const globals = simulatedShortcuts(alerts);
    const source = await readFile(artifact, "utf8");
    const { run } = runInNewContext(`${source}\n({ run });`, globals);

    run(["/file", "/folder"]);
    return alerts;
}

test("the staged Shortcuts artifact shows the request-specific multiple-selection refusal", () => inStage(async (directory) => {
    const { renderRelease } = await import("../../tools/bundle.mjs");
    const { withRefusalTitle } = await import("../../tests/integration/shortcuts/harness.mjs");
    const artifact = path.join(directory, "artifact.jxa");
    const production = await renderRelease();

    await writeFile(artifact, production);
    await withRefusalTitle(artifact, "request-id", async (expected) => {
        assert.deepEqual(await multipleSelectionAlerts(artifact), [[expected.title, expected.message, expected.button]]);
        assert.equal(expected.title, "Select files in one folder (QA request-id)");
    });
    assert.equal(await readFile(artifact, "utf8"), production);
}));
