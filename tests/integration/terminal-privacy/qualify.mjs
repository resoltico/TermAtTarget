import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFile, mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { shellAt } from "../terminal-cwd.mjs";

const [candidate, reportPath, fixture] = process.argv.slice(2);
const { CANDIDATE_COMMIT: sourceCommit } = process.env;
assert.match(sourceCommit ?? "", /^[0-9a-f]{40}$/u, "The privacy report requires the qualified candidate commit.");
const work = await realpath(await mkdtemp(path.join(tmpdir(), "terminal-privacy-")));
const marker = "Synthetic Term At Target privacy fixture\n";
const prefs = "com.resoltico.TermAtTarget";
const appCases = [
    { id: "ghostty", name: "Ghostty", bundle: "com.mitchellh.ghostty" },
    { id: "iterm2", name: "iTerm", bundle: "com.googlecode.iterm2" },
    { id: "kitty", name: "kitty", bundle: "net.kovidgoyal.kitty" }
];
const decisions = { deny: "Don't Allow", allow: "Allow" };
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

    return { consent, exitCode: Number(observed.trim()), readExactSentinel: content === marker,
        deniedRead: /Operation not permitted|Permission denied/u.test(error) };
}

async function startApp(app, directory) {
    for (const { pid } of instances(app.id)) {
        native("running-terminals", work, app.id, String(pid));
    }
    await sleep(450);
    call("/usr/bin/tccutil", ["reset", "SystemPolicyNetworkVolumes", app.bundle]);
    call("/usr/bin/defaults", ["write", prefs, "terminal", "-string", app.id]);
    apple("-l", "JavaScript", path.join(candidate, "Term-At-Target.jxa"), directory);

    return poll(() => {
        const running = instances(app.id);

        return running.length === 0 ? null : running;
    }, 8000);
}

async function measure(app, phase) {
    const directory = path.join(work, `${app.id}-${phase}`);
    await mkdir(directory);
    const running = await startApp(app, directory);
    assert.ok(running, `${app.name} did not launch`);
    const exactCwd = (await shellAt(directory, 5500, new Set(running.map(({ pid }) => pid)))) !== null;
    const observed = await observeRead(directory, app.name, decisions[phase]);

    return { exactCwd, version: running[0].version, ...observed };
}

async function qualify(app) {
    const outcome = {};
    results.terminals[app.id] = outcome;
    try {
        outcome.deny = await measure(app, "deny");
        await persist();
        outcome.allow = await measure(app, "allow");
        outcome.passed = outcome.deny.exactCwd && outcome.deny.consent === decisions.deny &&
            outcome.deny.exitCode > 0 && outcome.deny.deniedRead &&
            outcome.allow.exactCwd && outcome.allow.consent === decisions.allow &&
            outcome.allow.exitCode === 0 && outcome.allow.readExactSentinel;
    } catch (error) {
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

assert.equal(await readFile(fixture, "utf8"), marker, "The mounted fixture must be readable by the test controller.");
call("/usr/bin/defaults", ["write", prefs, "folder", "-string", "inside"]);
await appendFile(path.join(homedir(), ".zshenv"), `\n${shellHook}\n`);
await appendFile(path.join(homedir(), ".zshrc"), "\nautoload -Uz add-zsh-hook\nadd-zsh-hook precmd tat_privacy_probe\n");
await appendFile(path.join(homedir(), ".bash_profile"), `\n${shellHook}\nPROMPT_COMMAND="tat_privacy_probe;$PROMPT_COMMAND"\n`);
await persist();
for (const app of appCases) {
    await qualify(app);
}
console.log(JSON.stringify(results, null, 2));
assert.ok(Object.values(results.terminals).every(({ passed }) => passed), "Terminal privacy qualification requires measured allow and deny outcomes for every app.");
