/* Native terminal acceptance. Each destination is a disposable directory.
 * A shell counts only when the kernel reports that exact cwd and ancestry
 * from a process of the expected app.
 */
import { chmod, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { shellAt } from "./terminal-cwd.mjs";

const require = createRequire(import.meta.url);
const { TERMINALS } = require("../../src/core/vocabulary.js");

// iTerm2 can show a profile warning if its shell dies immediately.
const SHELL_LIFE_MS = 5000;
const SEARCH_ONLY = 0o100;
const WRITE_AND_SEARCH = 0o300;
const READ_AND_SEARCH = 0o500;
const OWNER_ACCESS = 0o700;
const running = (invoke, terminal) => invoke("running-terminals", terminal);
const pidsOf = (instances) => new Set(instances.map(({ pid }) => pid));

function fixtureName(terminal, phase) {
    const variables = terminal.readsVariables ? "literal HOME" : "$HOME";

    return `${terminal.id} ${phase} ' ${variables}; & \u{1F600} %2F\n\\x20`;
}

async function checkShell(folder, terminal, expected) {
    const shell = await shellAt(folder, 30000, expected);

    if (shell === null) {
        throw new Error(`No ${terminal} shell from the expected app process reached ${JSON.stringify(folder)} within 30 seconds.`);
    }

    await sleep(SHELL_LIFE_MS);
    if (await shellAt(folder, 1000, expected) === shell) {
        process.kill(shell, "SIGHUP");
    }
    console.log(`PASS: ${terminal}'s shell reached ${JSON.stringify(folder)} exactly.`);
}

async function checkOpened(result, folder, terminal, expected) {
    if (result.kind !== "handedOff" || result.launches !== 1) {
        throw new Error(`Expected one ${terminal} handoff at ${JSON.stringify(folder)}: ${JSON.stringify(result)}.`);
    }

    await checkShell(folder, terminal, expected);
}

async function checkPermission(invoke, folder, { terminal, mode, pids }) {
    await chmod(folder, mode);
    const result = invoke("terminal", folder, terminal);

    if (terminal === "ghostty" && mode !== READ_AND_SEARCH) {
        if (result.kind !== "refused" || result.refusal !== "terminalNeedsReadableFolder" || result.launches !== 0) {
            throw new Error(`Ghostty must refuse the unreadable folder before dispatch: ${JSON.stringify(result)}.`);
        }
        return "refused";
    }

    await checkOpened(result, folder, terminal, pids);
    return "exact";
}

async function checkPermissions(invoke, folder, terminal, pids) {
    const evidence = {};
    await mkdir(folder, { mode: OWNER_ACCESS });

    for (const mode of [SEARCH_ONLY, WRITE_AND_SEARCH, READ_AND_SEARCH]) {
        const label = mode.toString(8);
        const location = path.join(folder, label);
        await mkdir(location);

        try {
            evidence[label] = await checkPermission(invoke, location, { terminal, mode, pids });
        } finally {
            await chmod(location, OWNER_ACCESS);
        }
    }

    return evidence;
}

async function withTerminal(invoke, id, action) {
    const before = running(invoke, id);
    let ownedPid = null;
    const track = (result) => {
        const instances = running(invoke, id);

        if (before.length === 0 && instances.length === 1 && result.kind === "handedOff") {
            ownedPid = instances[0].pid;
        }

        return instances;
    };

    try {
        return await action({ before, track });
    } finally {
        if (ownedPid !== null) {
            invoke("running-terminals", id, String(ownedPid));
        }
    }
}

export function checkSelectionCwd(invoke, temp) {
    const lexical = path.join(temp, "lexical%2F");
    const physical = path.join(temp, "physical%20");

    return withTerminal(invoke, "terminal", async ({ track }) => {
        const outcome = invoke("terminal-selection", pathToFileURL(path.join(lexical, "child.txt")).href);
        const instances = track(outcome);

        if (outcome.kind !== "handedOff" || outcome.path !== physical) {
            throw new Error(`Expected the percent-containing physical destination: ${JSON.stringify(outcome)}.`);
        }

        await checkShell(physical, "terminal", pidsOf(instances));
        return true;
    });
}

async function openFixture(invoke, temp, terminal, { phase, before, track }) {
    const folder = path.join(temp, fixtureName(terminal, phase));
    await mkdir(folder);
    const result = invoke("terminal", folder, terminal.id);
    const expected = before.length === 0 ? track(result) : before;

    await checkOpened(result, folder, terminal.id, pidsOf(expected));
    return expected;
}

function checkTerminal(invoke, temp, terminal) {
    const { id } = terminal;

    return withTerminal(invoke, id, async ({ before, track }) => {
        const cold = before.length === 0;
        const instances = await openFixture(invoke, temp, terminal, { phase: cold ? "cold" : "warm", before, track });
        if (cold) {
            await openFixture(invoke, temp, terminal, { phase: "warm", before: instances, track });
        }
        const permissions = await checkPermissions(invoke, path.join(temp, `${id}-permissions`), id, pidsOf(instances));
        return { kind: "verified", version: instances[0].version, cold, warm: true, permissions };
    });
}

export async function checkTerminals(invoke, temp) {
    const statuses = Object.fromEntries(invoke("terminal-statuses", JSON.stringify(TERMINALS.map((terminal) => terminal.id))));

    if (statuses.terminal !== "verified") {
        throw new Error("Apple Terminal was not available with the expected signature.");
    }

    const evidence = {};
    for (const terminal of TERMINALS) {
        const kind = statuses[terminal.id];
        evidence[terminal.id] = kind === "verified" ? await checkTerminal(invoke, temp, terminal) : { kind };
    }

    return evidence;
}
