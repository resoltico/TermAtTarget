"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createTerminalApps, openDirectory, TERMINAL_APPS } = require("../../../src/runtime/terminal-apps.js");
const { TERMINALS } = require("../../../src/core/vocabulary.js");

const TERMINAL_PATH = "/System/Applications/Utilities/Terminal.app";
const REQUEST = { terminal: "terminal", path: "/work/%2F ' \n $HOME `example`; & 😀" };

function fileURL(path) {
    const result = { path, isNil: () => false, isEqual: (other) => other.path === path };

    return Object.defineProperty(result, "URLByResolvingSymlinksInPath", { get: () => result });
}

function runningApp(at = TERMINAL_PATH, pid = 123) {
    return { bundleURL: at === null ? null : fileURL(at), processIdentifier: pid, isNil: () => false };
}

function signing(events, options) {
    return {
        kSecCSCheckAllArchitectures: "1",
        SecRequirementCreateWithString(text, flags, target) {
            events.push(["requirement", text, flags]);
            target.kind = "requirement";
            return options.requirementStatus ?? 0;
        },
        SecStaticCodeCreateWithPath(url, flags, target) {
            events.push(["static", url, flags]);
            target.kind = "static";
            return options.staticStatus ?? 0;
        },
        SecStaticCodeCheckValidity(code, flags, requirement) {
            events.push(["verify-static", code.kind, flags, requirement.kind]);
            return options.bundleStatus ?? 0;
        },
        SecCodeCopyGuestWithAttributes(host, attributes, flags, target) {
            events.push(["running", host, attributes, flags]);
            target.kind = "dynamic";
            return options.guestStatus ?? 0;
        },
        SecCodeCheckValidity(code, flags, requirement) {
            events.push(["verify-running", code.kind, flags, requirement.kind]);
            return options.processStatus ?? 0;
        },
        CFRelease(target) { events.push(["release", target.kind]); }
    };
}

function workspace(options, events) {
    const { bundleURL = fileURL(TERMINAL_PATH), response = [runningApp(), null] } = options;
    return {
        URLForApplicationWithBundleIdentifier(bundle) {
            events.push(["lookup", bundle]);
            return bundleURL;
        },
        openURLsWithApplicationAtURLConfigurationCompletionHandler(urls, application, configuration, completed) {
            events.push(["open", urls, application, { ...configuration }]);
            if (response instanceof Error) {
                throw response;
            }
            if (response !== null) {
                completed(...response);
            }
        }
    };
}

function launcher(options = {}) {
    const events = [];
    const sleeps = [];
    const running = options.running ?? [];
    let uptime = 10;
    const sleepFor = (seconds) => {
        if (sleeps.length >= 300) {
            throw new RangeError("The fake clock did not reach the deadline.");
        }
        sleeps.push(seconds);
        uptime += seconds;
    };
    const ns = Object.assign((value) => value, signing(events, options), {
        NSWorkspace: { sharedWorkspace: workspace(options, events) },
        NSWorkspaceOpenConfiguration: { configuration: {} },
        NSRunningApplication: {
            runningApplicationsWithBundleIdentifier(bundle) {
                events.push(["running-apps", bundle]);
                return { count: running.length, objectAtIndex: (index) => running[index] };
            }
        },
        NSURL: { fileURLWithPathIsDirectory: (path, directory) => ({ path, directory }) },
        NSThread: { sleepForTimeInterval: sleepFor }
    });
    const now = () => uptime + (events.some(([kind]) => kind === "open") ? options.submissionSeconds ?? 0 : 0);
    const bridge = { ns, objc: { wrap: (value) => value, unwrap: (value) => value }, outParameter: () => ({}), now };
    const apps = createTerminalApps(bridge);

    return { apps, bridge, events, sleeps, launch: (request = REQUEST) => apps.launch(request) };
}

const eventsOf = (events, kind) => events.filter(([event]) => event === kind);
const malformedError = (domain, code) => ({ domain, code, isNil: () => false });

test("every core terminal has one runtime binding for the expected signed app", () => {
    assert.deepEqual(Object.keys(TERMINAL_APPS), TERMINALS.map((terminal) => terminal.id));
    assert.deepEqual(TERMINAL_APPS, {
        terminal: { bundle: "com.apple.Terminal", team: null },
        ghostty: { bundle: "com.mitchellh.ghostty", team: "24VZTF6M5V" },
        iterm2: { bundle: "com.googlecode.iterm2", team: "H7V7XYVQ7D" },
        kitty: { bundle: "net.kovidgoyal.kitty", team: "NTY7FVCEKP" }
    });
});

test("Settings knows whether an app is missing, unverified, or verified", () => {
    const missing = launcher({ bundleURL: null });
    const unverified = launcher({ bundleStatus: -67050 });
    const verified = launcher();

    assert.deepEqual(missing.apps.status("terminal"), { kind: "missing" });
    assert.deepEqual(unverified.apps.status("terminal"), { kind: "unverified", path: TERMINAL_PATH });
    assert.deepEqual(verified.apps.status("terminal"), { kind: "verified", path: TERMINAL_PATH });
    assert.deepEqual(eventsOf(unverified.events, "open"), []);
    assert.deepEqual(eventsOf(verified.events, "requirement"), [["requirement", 'anchor apple and identifier "com.apple.Terminal"', 0]]);
    assert.deepEqual(eventsOf(verified.events, "running"), []);
});

test("the signed URL itself receives the literal directory without substitution or recents", () => {
    const { launch, events } = launcher();

    assert.equal(launch(), undefined);
    const [[, signedURL, flags]] = eventsOf(events, "static");
    const [[, urls, application, configuration]] = eventsOf(events, "open");

    assert.equal(application, signedURL);
    assert.equal(flags, 0);
    assert.deepEqual(urls, [{ path: REQUEST.path, directory: true }]);
    assert.deepEqual(configuration, { allowsRunningApplicationSubstitution: false, addsToRecentItems: false, promptsUserIfNeeded: false });
    assert.deepEqual(eventsOf(events, "verify-static"), [["verify-static", "static", 1, "requirement"]]);
    assert.deepEqual(eventsOf(events, "release"), [["release", "static"], ["release", "requirement"]]);
});

test("vendor trust binds both the app name and team to an Apple-rooted signature", () => {
    const { launch, events } = launcher();

    launch({ ...REQUEST, terminal: "ghostty" });
    assert.deepEqual(eventsOf(events, "lookup"), [["lookup", "com.mitchellh.ghostty"]]);
    assert.deepEqual(eventsOf(events, "requirement"), [["requirement",
        'anchor apple generic and identifier "com.mitchellh.ghostty" and certificate leaf[subject.OU] = "24VZTF6M5V"', 0]]);
});

test("known same-path running instances must satisfy the requirement before opening", () => {
    const { launch, events } = launcher({ running: [runningApp(), runningApp("/Applications/Other.app", 456),
        { ...runningApp(TERMINAL_PATH, 789), terminated: true }, runningApp(null, 777)] });

    launch();
    assert.deepEqual(eventsOf(events, "running"), [["running", null, { pid: 123 }, 0]]);
    assert.deepEqual(eventsOf(events, "verify-running"), [["verify-running", "dynamic", 0, "requirement"]]);
    assert.deepEqual(eventsOf(events, "release"), [["release", "static"], ["release", "dynamic"], ["release", "requirement"]]);
});

test("a missing bundle refuses before opening", () => {
    const { launch, events } = launcher({ bundleURL: null });

    assert.throws(() => launch(), { kind: "terminalMissing", params: { terminal: "terminal" } });
    assert.deepEqual(events, [["lookup", "com.apple.Terminal"]]);
});

test("each unsuccessful identity check prevents opening and releases acquired Security objects", () => {
    const failures = [
        [{ requirementStatus: -1 }, []],
        [{ staticStatus: -1 }, ["requirement"]],
        [{ bundleStatus: -1 }, ["static", "requirement"]],
        [{ guestStatus: -1, running: [runningApp()] }, ["static", "requirement"]],
        [{ processStatus: -1, running: [runningApp()] }, ["static", "dynamic", "requirement"]]
    ];

    for (const [options, releases] of failures) {
        const { launch, events } = launcher(options);

        assert.throws(() => launch(), { kind: "terminalUnverified", params: { terminal: "terminal", appPath: TERMINAL_PATH } });
        assert.deepEqual(eventsOf(events, "open"), []);
        assert.deepEqual(eventsOf(events, "release").map(([, holder]) => holder), releases);
    }
});

test("a native error has a numeric code and an explicit domain", () => {
    const { launch, events } = launcher({ response: [null, { isNil: () => false, domain: "NSCocoaErrorDomain", code: "260" }] });

    assert.throws(() => launch(), { kind: "launchFailed", params: { ...REQUEST, domain: "NSCocoaErrorDomain", code: 260 } });
    assert.equal(eventsOf(events, "open").length, 1);
});

test("a missing, malformed, mismatched, or interrupted completion never retries delivery", () => {
    const responses = [[null, "timeout"], [[null, null], "completion"], [[runningApp("/Applications/Other.app"), null], "completion"],
        [new Error("lost observation"), "completion"]];

    for (const [response, reason] of responses) {
        const { launch, events } = launcher({ response });

        assert.throws(() => launch(), { kind: "launchUnconfirmed", params: { ...REQUEST, reason, seconds: 10 } });
        assert.equal(eventsOf(events, "open").length, 1);
    }
});

test("a completion that arrives after the deadline does not count as a handoff", () => {
    const { launch, events } = launcher({ submissionSeconds: 11 });

    assert.throws(() => launch(), { kind: "launchUnconfirmed", params: { ...REQUEST, reason: "timeout", seconds: 10 } });
    assert.equal(eventsOf(events, "open").length, 1);
});

test("while waiting for a reply the bridge checks promptly and never sleeps past the deadline", () => {
    const { launch, sleeps } = launcher({ response: null, submissionSeconds: 9.91 });

    assert.throws(() => launch(), { kind: "launchUnconfirmed", params: { ...REQUEST, reason: "timeout", seconds: 10 } });
    assert.equal(sleeps.length, 2);
    assert.equal(sleeps[0], 0.05);
    assert.ok(Math.abs(sleeps[1] - 0.04) < 0.0001);
});

test("the native bridge reports an interrupted observation without a completion", () => {
    const { bridge } = launcher({ response: new Error("lost observation") });

    assert.deepEqual(openDirectory(bridge, fileURL(TERMINAL_PATH), REQUEST.path), { kind: "completion" });
});

test("the native bridge passes through the AppKit reply without inspecting it in the callback", () => {
    const app = runningApp();
    const { bridge } = launcher({ response: [app, null] });

    assert.deepEqual(openDirectory(bridge, fileURL(TERMINAL_PATH), REQUEST.path), { kind: "reply", app, error: null });
});

test("an inconsistent native reply stays unconfirmed instead of prompting a retry", () => {
    const invalid = [
        [null, malformedError(123, 260)],
        [null, malformedError("", 260)],
        [null, malformedError("NSCocoaErrorDomain", 0)],
        [null, malformedError("NSCocoaErrorDomain", "invalid")],
        [runningApp(), malformedError("NSCocoaErrorDomain", 260)],
        [{ isNil: () => { throw new Error("Unavailable reply"); } }, null]
    ];

    for (const response of invalid) {
        const { launch, events } = launcher({ response });

        assert.throws(() => launch(), { kind: "launchUnconfirmed", params: { ...REQUEST, reason: "completion", seconds: 10 } });
        assert.equal(eventsOf(events, "open").length, 1);
    }
});
