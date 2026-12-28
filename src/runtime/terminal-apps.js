"use strict";

const { refuse } = require("../core/outcomes.js");
const { isNil } = require("./bridge.js");
const { signedApplication } = require("./terminal-signing.js");

const TERMINAL_APPS = Object.freeze({
    terminal: Object.freeze({ bundle: "com.apple.Terminal", team: null }),
    ghostty: Object.freeze({ bundle: "com.mitchellh.ghostty", team: "24VZTF6M5V" }),
    iterm2: Object.freeze({ bundle: "com.googlecode.iterm2", team: "H7V7XYVQ7D" }),
    kitty: Object.freeze({ bundle: "net.kovidgoyal.kitty", team: "NTY7FVCEKP" })
});
const DEADLINE_SECONDS = 10;
const POLL_SECONDS = 0.05;

function requirementOf({ bundle, team }) {
    return team === null
        ? `anchor apple and identifier "${bundle}"`
        : `anchor apple generic and identifier "${bundle}" and certificate leaf[subject.OU] = "${team}"`;
}

function lookup(bridge, id) {
    const { bundle } = TERMINAL_APPS[id];
    const url = bridge.ns.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier(bundle);

    return isNil(url) ? null : url.URLByResolvingSymlinksInPath;
}

function sameBundle(app, url) {
    const runningUrl = app.bundleURL;

    return !isNil(runningUrl) && url.isEqual(runningUrl.URLByResolvingSymlinksInPath);
}

function runningAt(bridge, bundle, url) {
    const running = bridge.ns.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundle);
    const pids = [];

    for (let index = 0; index < Number(running.count); index += 1) {
        const app = running.objectAtIndex(index);

        if (!app.terminated && sameBundle(app, url)) {
            pids.push(Number(app.processIdentifier));
        }
    }

    return pids;
}

function status(bridge, id) {
    const url = lookup(bridge, id);

    if (url === null) {
        return { kind: "missing" };
    }

    const verified = signedApplication(bridge, url, requirementOf(TERMINAL_APPS[id]));
    return { kind: verified ? "verified" : "unverified", path: String(bridge.objc.unwrap(url.path)) };
}

function configurationFor({ NSWorkspaceOpenConfiguration }) {
    const { configuration } = NSWorkspaceOpenConfiguration;
    configuration.allowsRunningApplicationSubstitution = false;
    configuration.addsToRecentItems = false;
    configuration.promptsUserIfNeeded = false;
    return configuration;
}

function waitForReply(bridge, expiry, read) {
    for (let left = expiry - bridge.now(); left > 0; left = expiry - bridge.now()) {
        const reply = read();

        if (reply !== null) {
            return { kind: "reply", ...reply };
        }

        bridge.ns.NSThread.sleepForTimeInterval(Math.min(POLL_SECONDS, left));
    }

    return { kind: "timeout" };
}

function openDirectory(bridge, appUrl, path) {
    const { ns, objc } = bridge;
    const { sharedWorkspace } = ns.NSWorkspace;
    const directory = ns.NSURL.fileURLWithPathIsDirectory(path, true);
    const configuration = configurationFor(ns);
    const expiry = bridge.now() + DEADLINE_SECONDS;
    let completion = null;

    // AppKit runs this callback on its own queue. Keep it to one assignment;
    // inspect the reply from the same script thread that submitted the open.
    try {
        sharedWorkspace.openURLsWithApplicationAtURLConfigurationCompletionHandler(objc.wrap([directory]), appUrl, configuration,
            (app, error) => { completion = { app, error }; });
        return waitForReply(bridge, expiry, () => completion);
    } catch {
        // Once submission was attempted, a bridge error cannot prove it was
        // safe to try again.
        return { kind: "completion" };
    }
}

function completionOf(bridge, url, { app, error }) {
    try {
        if (isNil(app) && !isNil(error)) {
            const domain = bridge.objc.unwrap(error.domain);
            const code = Number(error.code);

            return typeof domain === "string" && domain !== "" && Number.isSafeInteger(code) && code !== 0 ? { domain, code } : null;
        }

        return isNil(error) && !isNil(app) && sameBundle(app, url) ? true : null;
    } catch {
        return null;
    }
}

function finish(bridge, request, url, result) {
    const completion = completionOf(bridge, url, result);

    if (completion === true) {
        return;
    }

    if (completion !== null) {
        throw refuse("launchFailed", { ...request, ...completion });
    }

    throw refuse("launchUnconfirmed", {
        ...request, seconds: DEADLINE_SECONDS, reason: result.kind === "timeout" ? "timeout" : "completion"
    });
}

function launch(bridge, request) {
    const { terminal, path } = request;
    const binding = TERMINAL_APPS[terminal];
    const url = lookup(bridge, terminal);

    if (url === null) {
        throw refuse("terminalMissing", { terminal });
    }

    if (!signedApplication(bridge, url, requirementOf(binding), () => runningAt(bridge, binding.bundle, url))) {
        throw refuse("terminalUnverified", { terminal, appPath: String(bridge.objc.unwrap(url.path)) });
    }

    finish(bridge, request, url, openDirectory(bridge, url, path));
}

function createTerminalApps(bridge) {
    return {
        status: (id) => status(bridge, id),
        launch: (request) => launch(bridge, request)
    };
}

module.exports = { createTerminalApps, openDirectory, TERMINAL_APPS };
