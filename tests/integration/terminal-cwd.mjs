import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

/*
 * Which shell a Terminal launch left at a directory, asked of the kernel.
 *
 * Looking at the window proves nothing a script can record, and Terminal's
 * own scripting dictionary knows a tab's tty but not its working directory.
 * lsof knows every process's working directory. Decode its byte and C-style
 * escapes before an exact comparison. In particular \xNN in a literal name
 * is escaped as \\xNN, while an emoji is printed as \xf0\x9f\x98\x80.
 */

const ESCAPE = /\\(?:x(?<hex>[0-9a-f]{2})|(?<simple>[\\btnfr]))/giu;
const CONTROL_BYTES = Object.freeze({ "\\": 0x5C, "b": 0x08, "t": 0x09, "n": 0x0A, "f": 0x0C, "r": 0x0D });

export function decodeLsofName(name) {
    const pieces = [];
    let start = 0;

    for (const match of name.matchAll(ESCAPE)) {
        const { hex, simple } = match.groups;
        const byte = hex === undefined ? CONTROL_BYTES[simple.toLowerCase()] : parseInt(hex, 16);

        pieces.push(Buffer.from(name.slice(start, match.index), "utf8"), Buffer.from([byte]));
        start = match.index + match[0].length;
    }

    pieces.push(Buffer.from(name.slice(start), "utf8"));
    return Buffer.concat(pieces).toString("utf8");
}

function readDirectories(text) {
    const found = [];
    let current = null;

    for (const line of text.split("\n")) {
        if (line.startsWith("p")) {
            current = { pid: Number(line.slice(1)), command: "" };
        } else if (line.startsWith("c")) {
            current.command = line.slice(1);
        } else if (line.startsWith("n") && current !== null && /^-?(?:zsh|bash|fish|sh)$/u.test(current.command)) {
            found.push({ pid: current.pid, cwd: decodeLsofName(line.slice(1)) });
        }
    }

    return found;
}

// Every process's working directory, as { pid, cwd } pairs.
function workingDirectories() {
    const listed = spawnSync("/usr/sbin/lsof", ["-a", "-d", "cwd", "-Fpcn"], { encoding: "utf8" });

    if (listed.error) {
        throw listed.error;
    }

    return readDirectories(listed.stdout);
}

function processParents() {
    const listed = spawnSync("/bin/ps", ["-axo", "pid=,ppid="], { encoding: "utf8" });

    if (listed.status !== 0) {
        throw new Error("Could not read the app process ancestry.", { cause: listed.error });
    }

    return new Map(listed.stdout.trim().split("\n").map((row) => row.trim().split(/\s+/u).map(Number)));
}

function descendsFrom(pid, parents, expected) {
    for (let ancestor = parents.get(pid); ancestor > 0; ancestor = parents.get(ancestor)) {
        if (expected.has(ancestor)) {
            return true;
        }
    }

    return false;
}

function matchingShell(directory, appPids) {
    const candidates = workingDirectories().filter((entry) => entry.cwd === directory);

    if (candidates.length === 0 || appPids === null) {
        return candidates[0];
    }

    const parents = processParents();
    return candidates.find(({ pid }) => descendsFrom(pid, parents, appPids));
}

/*
 * The pid of a shell whose working directory is exactly the directory given,
 * or null once the deadline passes. Terminal starts the shell asynchronously
 * after open returns, so the answer is polled for rather than read once.
 */
export async function shellAt(directory, timeoutMs, appPids = null) {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        const shell = matchingShell(directory, appPids);

        if (shell) {
            return shell.pid;
        }

        await sleep(250);
    }

    return null;
}
