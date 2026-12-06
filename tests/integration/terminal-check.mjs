/*
 * A real window in each supported terminal app that is installed, opened by
 * the artifact's own launch at a folder named to break a shell command, and
 * the shell it starts found at that folder exactly by asking the kernel.
 */
import { spawnSync } from "node:child_process";
import { chmod, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { shellAt } from "./terminal-cwd.mjs";

const require = createRequire(import.meta.url);
const { TERMINALS } = require("../../src/core/vocabulary.js");
const { TERMINAL_BUNDLES } = require("../../src/runtime/executables.js");

/*
 * A shell ended moments after it started makes iTerm2 warn that its profile's
 * command may be wrong (seen on macOS 27 with iTerm2 3.7.6), and the warning
 * blocks quitting it; a few seconds' life avoids that for every app.
 */
const SHELL_LIFE_MS = 5000;

const isRunning = (id) => spawnSync("/usr/bin/osascript",
    ["-e", `application id "${TERMINAL_BUNDLES[id]}" is running`], { encoding: "utf8" }).stdout.trim() === "true";
const quit = (id) => spawnSync("/usr/bin/osascript", ["-e", `tell application id "${TERMINAL_BUNDLES[id]}" to quit`]);

/*
 * A folder named to break a shell command. An app that expands variables is
 * never handed a "$" (src/core/vocabulary.js), so its name has every other
 * hostile character but that one.
 */
function hostileName(terminal) {
    return terminal.readsVariables
        ? `${terminal.id} cwd ' HOME \`x\`; & \u{1F600}`
        : `${terminal.id} cwd ' $HOME \`x\`; & \u{1F600}`;
}

async function checkOpened(result, folder, id) {
    if (result.kind !== "opened" || result.launches !== 1) {
        throw new Error(`Expected one ${id} launch at ${JSON.stringify(folder)}: ${JSON.stringify(result)}.`);
    }

    const shell = await shellAt(folder, 30000);

    if (shell === null) {
        throw new Error(`No ${id} shell reached ${JSON.stringify(folder)} within 30 seconds.`);
    }

    // The exact fixture is unique to this invocation.
    await sleep(SHELL_LIFE_MS);
    if (await shellAt(folder, 1000) === shell) {
        process.kill(shell, "SIGHUP");
    }
    console.log(`PASS: ${id}'s shell (pid ${shell}) reached ${JSON.stringify(folder)} exactly.`);
}

async function opensAt(invoke, temp, id) {
    const hostile = path.join(temp, hostileName(TERMINALS.find((terminal) => terminal.id === id)));

    await mkdir(hostile);
    await checkOpened(invoke("terminal", hostile, id), hostile, id);
}

const SEARCH_ONLY = 0o100;
const OWNER_ACCESS = 0o700;

async function checkSearchOnly(invoke, temp, id) {
    const folder = path.join(temp, `${id}-search-only`);

    await mkdir(folder, { mode: SEARCH_ONLY });
    try {
        const result = invoke("terminal", folder, id);

        if (id === "ghostty") {
            if (result.kind !== "refused" || result.refusal !== "terminalNeedsReadableFolder" || result.launches !== 0) {
                throw new Error(`Ghostty search-only folder was not refused before launch: ${JSON.stringify(result)}.`);
            }
            console.log("PASS: Ghostty refused the search-only folder before launch.");
        } else {
            await checkOpened(result, folder, id);
        }
    } finally {
        await chmod(folder, OWNER_ACCESS);
    }
}

export async function checkSelectionCwd(invoke, temp) {
    const lexical = path.join(temp, "lexical%2F");
    const outcome = invoke("terminal-selection", pathToFileURL(path.join(lexical, "child.txt")).href);

    if (outcome.kind !== "opened" || outcome.path !== lexical) {
        throw new Error(`Expected the percent-containing lexical handoff path: ${JSON.stringify(outcome)}.`);
    }

    const shell = await shellAt(path.join(temp, "physical%20"), 15000);
    if (shell === null) {
        throw new Error("Terminal did not reach the percent-containing physical destination.");
    }

    process.kill(shell, "SIGHUP");
    console.log("PASS: the percent-containing lexical handoff reaches the correctly traversed shell working directory.");
    return true;
}

// Terminal ships with macOS, so it must be among the apps installed.
export async function checkTerminals(invoke, temp) {
    const installed = invoke("installed", JSON.stringify(TERMINALS.map((terminal) => terminal.id)));

    if (!installed.includes("terminal")) {
        throw new Error("Terminal is not reported installed.");
    }

    // An app this check started is quit again; one already running is left as it was.
    for (const id of installed) {
        const wasRunning = isRunning(id);

        try {
            await opensAt(invoke, temp, id);
            await checkSearchOnly(invoke, temp, id);
        } finally {
            if (!wasRunning) {
                quit(id);
            }
        }
    }

    return installed;
}
