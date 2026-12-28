import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFile, mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { shellAt } from "../terminal-cwd.mjs";
import { sentinel } from "./fixture.mjs";
import { decisions, needsNativeControl, privacyStatus } from "./results.mjs";

const [candidate, reportPath, fixture] = process.argv.slice(2);
const { CANDIDATE_COMMIT: sourceCommit } = process.env;
assert.match(sourceCommit ?? "", /^[0-9a-f]{40}$/u, "The privacy report requires the qualified candidate commit.");
const work = await realpath(await mkdtemp(path.join(tmpdir(), "terminal-privacy-")));
const prefs = "com.resoltico.TermAtTarget";
const appCases = [
    { id: "ghostty", name: "Ghostty", bundle: "com.mitchellh.ghostty" },
    { id: "iterm2", name: "iTerm", bundle: "com.googlecode.iterm2" },
    { id: "kitty", name: "kitty", bundle: "net.kovidgoyal.kitty" }
];
const consentScript = fileURLToPath(new URL("./consent.applescript", import.meta.url));
const call = (command, args) => execFileSync(command, args, { encoding: "utf8", timeout: 8000 }).trim();
const apple = (...args) => call("/usr/bin/osascript", args);
const native = (...args) => JSON.parse(apple("-l", "JavaScript", path.join(candidate, "native-test.jxa"), ...args));
const instances = (id) => native("running-terminals", work, id);
const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;

const results = {
    sourceCommit,
    scope: "network-volume",
    macOS: call("/usr/bin/sw_vers", ["-productVersion"]),
    macOSBuild: call("/usr/bin/sw_vers", ["-buildVersion"]),
    architecture: process.arch,
    artifactSha256: call("/usr/bin/shasum", ["-a", "256", path.join(candidate, "Term-At-Target.jxa")]).split(/\s/u)[0],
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
            consent = apple(consentScript, app, decision) || null;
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

function openCandidate(_app, directory) {
    apple("-l", "JavaScript", path.join(candidate, "Term-At-Target.jxa"), directory);
}

function openWithMacOS(app, directory) {
    call("/usr/bin/open", ["-b", app.bundle, directory]);
}

async function startApp(app, directory, openFolder) {
    for (const { pid } of instances(app.id)) {
        native("running-terminals", work, app.id, String(pid));
    }
    await sleep(450);
    call("/usr/bin/tccutil", ["reset", "SystemPolicyNetworkVolumes", app.bundle]);
    call("/usr/bin/defaults", ["write", prefs, "terminal", "-string", app.id]);
    openFolder(app, directory);

    return poll(() => {
        const running = instances(app.id);

        return running.length === 0 ? null : running;
    }, 8000);
}

async function exactShell(app, directory, openFolder) {
    const running = await startApp(app, directory, openFolder);
    if (running === null) {
        return { exactCwd: false, launched: false };
    }

    const exactCwd = (await shellAt(directory, 5500, new Set(running.map(({ pid }) => pid)))) !== null;

    return { exactCwd, version: running[0].version };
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
call("/usr/bin/defaults", ["write", prefs, "folder", "-string", "inside"]);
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
