import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFile, mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { shellAt } from "../terminal-cwd.mjs";
import { sentinel } from "./fixture.mjs";
import { decisions, handoffStatus, needsNativeControl, privacyStatus } from "./results.mjs";

const [candidate, reportPath, fixture] = process.argv.slice(2);
const { CANDIDATE_COMMIT: sourceCommit, RUNNER_ENVIRONMENT: runner } = process.env;
assert.equal(runner, "github-hosted", "Privacy measurement requires a disposable GitHub-hosted desktop.");
assert.match(sourceCommit ?? "", /^[0-9a-f]{40}$/u, "The privacy report requires the qualified candidate commit.");
const work = await realpath(await mkdtemp(path.join(tmpdir(), "terminal-privacy-")));
const appCases = [
    { id: "ghostty", name: "Ghostty", bundle: "com.mitchellh.ghostty" },
    { id: "iterm2", name: "iTerm", bundle: "com.googlecode.iterm2" },
    { id: "kitty", name: "kitty", bundle: "net.kovidgoyal.kitty" }
];
const consentScript = fileURLToPath(new URL("./consent.applescript", import.meta.url));
const nativeHarness = path.join(candidate, "native-test.jxa");
const handoffTimeout = 30000;

function call(command, args, { operation = path.basename(command), timeout = 8000 } = {}) {
    try {
        return execFileSync(command, args, { encoding: "utf8", timeout }).trim();
    } catch (error) {
        const description = error.code === "ETIMEDOUT" ? `timed out after ${timeout} ms` : `failed: ${error.message}`;

        throw new Error(`${operation} ${description}`, { cause: error });
    }
}

function native(operation, args, timeout) {
    return JSON.parse(call("/usr/bin/osascript", ["-l", "JavaScript", nativeHarness, ...args], { operation, timeout }));
}

const instances = (id) => native(`List running ${id} apps`, ["running-terminals", work, id]);
const digest = (file) => call("/usr/bin/shasum", ["-a", "256", file]).split(/\s/u)[0];
const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;

const results = {
    sourceCommit,
    scope: "network-volume",
    macOS: call("/usr/bin/sw_vers", ["-productVersion"]),
    macOSBuild: call("/usr/bin/sw_vers", ["-buildVersion"]),
    architecture: process.arch,
    artifactSha256: digest(path.join(candidate, "Term-At-Target.jxa")),
    nativeHarnessSha256: digest(nativeHarness),
    terminals: {}
};
const persist = () => writeFile(reportPath, `${JSON.stringify(results, null, 2)}\n`);

async function poll(sample, timeout) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        const observed = await sample();

        if (observed !== null) {
            return observed;
        }
        await sleep(600);
    }

    return null;
}

function readStatus(directory) {
    return readFile(path.join(directory, "read-status"), "utf8").catch((error) => {
        if (error.code !== "ENOENT") {
            throw error;
        }

        return null;
    });
}

async function observeRead(directory, app, decision) {
    let consent = null;
    const observed = await poll(async () => {
        const status = await readStatus(directory);
        if (status === null && consent === null) {
            consent = call("/usr/bin/osascript", [consentScript, app, decision], {
                operation: `Observe ${app} network-volume consent`, timeout: 12000
            }) || null;
        }

        return status;
    }, 18000);

    if (observed === null) {
        return { consent, timedOut: true };
    }

    const [content, error] = await Promise.all(["read-body", "read-error"]
        .map((file) => readFile(path.join(directory, file), "utf8")));

    return { consent, exitCode: Number(observed.trim()), readExactSentinel: content === sentinel,
        deniedRead: /Operation not permitted|Permission denied/u.test(error) };
}

function openCandidate(app, directory) {
    // The retained terminal mode uses the real launch adapter and returns any
    // refusal as data. Give AppKit's 10-second completion deadline room to run.
    const result = native(`Open fixture with the candidate in ${app.name}`,
        ["terminal", work, directory, app.id], handoffTimeout);

    return handoffStatus(result);
}

function openWithMacOS(app, directory) {
    call("/usr/bin/open", ["-b", app.bundle, directory], { operation: `Open fixture with macOS in ${app.name}` });
    return "nativeControl";
}

function signal(pid, name) {
    try {
        process.kill(pid, name);
    } catch (error) {
        if (error.code !== "ESRCH") {
            throw error;
        }
    }
}

function waitForAppExit(app, timeout) {
    return poll(() => (instances(app.id).length === 0 ? true : null), timeout);
}

async function stopApp(app) {
    const stopping = new Set(instances(app.id).map(({ pid }) => pid));
    for (const pid of stopping) {
        native(`Quit ${app.name}`, ["running-terminals", work, app.id, String(pid)]);
    }
    if (await waitForAppExit(app, 3500)) {
        return;
    }

    // Only the verified PIDs from this quit attempt may be forced to exit
    // on the disposable runner. A live terminal can block Quit to confirm.
    for (const { pid } of instances(app.id)) {
        assert.ok(stopping.has(pid), `${app.name} launched a new instance while quitting.`);
        signal(pid, "SIGKILL");
    }

    assert.ok(await waitForAppExit(app, 8000), `${app.name} did not exit before resetting consent.`);
}

async function exactShell(app, directory, openFolder) {
    await stopApp(app);
    call("/usr/bin/tccutil", ["reset", "SystemPolicyNetworkVolumes", app.bundle]);
    const handoff = openFolder(app, directory);
    const running = await poll(() => {
        const apps = instances(app.id);

        return apps.length === 0 ? null : apps;
    }, 8000);

    if (running === null) {
        return { handoff, exactCwd: false, launched: false };
    }

    const exactCwd = (await shellAt(directory, 5500, new Set(running.map(({ pid }) => pid)))) !== null;
    return { handoff, exactCwd, version: running[0].version };
}

async function measure(app, phase) {
    const directory = path.join(work, `${app.id}-${phase}`);
    await mkdir(directory);
    const shell = await exactShell(app, directory, openCandidate);
    if (shell.launched === false) {
        return { ...shell, consent: null };
    }

    const observed = await observeRead(directory, app.name, decisions[phase]);

    return { ...shell, ...observed };
}

async function measureNativeControl(app) {
    const directory = path.join(work, `${app.id}-native-control`);
    await mkdir(directory);
    return (await exactShell(app, directory, openWithMacOS)).exactCwd;
}

async function measureConsent(app, outcome) {
    const deny = await measure(app, "deny");
    outcome.deny = deny;
    await persist();
    const allow = await measure(app, "allow");
    outcome.allow = allow;
    const nativeControlCwd = needsNativeControl({ deny, allow }) ? await measureNativeControl(app) : undefined;

    return { nativeControlCwd, status: privacyStatus({ deny, allow, nativeControlCwd }) };
}

async function qualify(app) {
    const outcome = {};
    results.terminals[app.id] = outcome;
    try {
        Object.assign(outcome, await measureConsent(app, outcome));
    } catch (error) {
        outcome.status = "failed";
        outcome.error = error.message;
    }
    await persist();
}

const shellHook = [
    "tat_privacy_probe() {",
    `    case "$PWD" in ${quote(work)}/*) ;;`,
    "        *) return ;;",
    "    esac",
    '    [ -f "$PWD/read-status" ] && return',
    `    /bin/cat ${quote(fixture)} > "$PWD/read-body" 2> "$PWD/read-error"`,
    '    printf "%s\\n" "$?" > "$PWD/read-status"',
    "}",
    "tat_privacy_probe"
].join("\n");

assert.equal(await readFile(fixture, "utf8"), sentinel, "The mounted fixture must be readable by the test controller.");
await appendFile(path.join(homedir(), ".zshenv"), `\n${shellHook}\n`);
await appendFile(path.join(homedir(), ".zshrc"), "\nautoload -Uz add-zsh-hook\nadd-zsh-hook precmd tat_privacy_probe\n");
await appendFile(path.join(homedir(), ".bash_profile"), `\n${shellHook}\nPROMPT_COMMAND="tat_privacy_probe;$PROMPT_COMMAND"\n`);
await persist();
for (const app of appCases) {
    await qualify(app);
}
console.log(JSON.stringify(results, null, 2));
for (const [id, { status }] of Object.entries(results.terminals)) {
    if (["consentUnavailable", "nativeHandoffUnavailable"].includes(status)) {
        console.warn(`::warning::${id} privacy qualification incomplete on this runner (${status}).`);
    }
}
assert.ok(Object.values(results.terminals).every(({ status }) => status !== "failed"), "A measured terminal privacy check failed.");
