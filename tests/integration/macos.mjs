/*
 * The native macOS suite compiles the production artifact and exercises the
 * real Foundation adapters through a separately bundled test entry.
 *
 *   node tests/integration/macos.mjs [--dialogs] [--terminal] [--shortcuts]
 *
 * --dialogs shows each question for a second; --terminal opens one real
 * window in each supported terminal app that is installed; --shortcuts runs
 * the artifact through Shortcuts.
 */
import { createHash } from "node:crypto";
import { execFile, spawnSync, execFileSync } from "node:child_process";
import { mkdtemp, writeFile, mkdir, rm, realpath } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { parseArgs, promisify } from "node:util";
import { root, artifactName } from "../../tools/repository.mjs";
import { readNativeInputs } from "./native-inputs.mjs";
import { checkSelectionCwd, checkTerminals } from "./terminal-check.mjs";
import { checkOverlappingPreferences, checkPreferences } from "./preferences-check.mjs";
import { throughShortcuts } from "./shortcuts/route.mjs";
import { prepareFixtures, prepareChangedAliases, prepareUnreadableAlias, releaseFixtures, aliasToEjectedVolume, isAttached } from "./fixtures.mjs";
import { completeHeadlessCases } from "./headless-cases.mjs";
import { checkPresentation } from "./present-check.mjs";
import { checkDialogs } from "./dialog-check.mjs";

const { values: modes } = parseArgs({ options: {
    dialogs: { type: "boolean" }, terminal: { type: "boolean" }, shortcuts: { type: "boolean" }
} });

if (process.platform !== "darwin") {
    console.error("Native macOS integration requires macOS, osascript and Foundation. Not executed; not a passing skip.");
    process.exit(2);
}

const invokeAsync = promisify(execFile);

const temp = await realpath(await mkdtemp(path.join(tmpdir(), "term-at-target-native-")));
const script = path.join(temp, "native.jxa");
const reportPath = path.join(root, "reports", "native-macos.json");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function invoke(mode, ...args) {
    const result = spawnSync("/usr/bin/osascript", ["-l", "JavaScript", script, mode, temp, ...args], { encoding: "utf8", timeout: 60000 });

    if (result.error || result.status !== 0) {
        throw new Error(`Native ${mode} failed: ${result.stderr}${result.stdout}`, { cause: result.error });
    }

    return JSON.parse(result.stdout.trim());
}

async function invokeWriter(...args) {
    await invokeAsync("/usr/bin/osascript", ["-l", "JavaScript", script, "preferences", temp, ...args],
        { timeout: 60000 });
}

try {
    await rm(reportPath, { force: true });
    const source = { commit: git("rev-parse", "HEAD"), clean: git("status", "--porcelain") === "" };
    const [production, native] = await readNativeInputs(process.env.TERM_AT_TARGET_NATIVE_DIR);
    const productionScript = path.join(temp, artifactName);

    await writeFile(productionScript, production);
    await writeFile(script, native);
    await prepareFixtures(temp);

    const compiled = spawnSync("/usr/bin/osacompile", ["-l", "JavaScript", "-o", path.join(temp, "production.scpt"),
        productionScript], { encoding: "utf8", timeout: 30000 });

    if (compiled.error || compiled.status !== 0) {
        throw new Error(`Native compile failed: ${compiled.stderr}`);
    }

    const makeAlias = (target, name) => invoke("alias", target, name);
    await prepareChangedAliases(temp, makeAlias);
    await prepareUnreadableAlias(temp, makeAlias);
    const image = await aliasToEjectedVolume(temp, makeAlias);
    const report = invoke("main");

    if (!completeHeadlessCases(report.passed, report.count)) {
        throw new Error("The native suite did not complete the declared fixture inventory.");
    }

    if (isAttached(image)) {
        throw new Error("Resolving an alias to an ejected volume mounted it again.");
    }

    console.log(JSON.stringify(report, null, 2));
    report.source = source;
    report.artifactSha256 = createHash("sha256").update(production).digest("hex");
    report.architecture = process.arch;
    report.compiled = true;
    report.aliasVolumeStayedDetached = true;
    report.result = "passed";
    report.scope = ["headless", ...Object.keys(modes)];
    report.launcher = invoke("launch-evidence");
    if (report.launcher.terminalIdentity !== "verified" || !report.launcher.wrongIdentityRejected ||
        !report.launcher.absentApplication) {
        throw new Error(`Native launcher evidence failed: ${JSON.stringify(report.launcher)}.`);
    }
    report.presentation = checkPresentation(invoke);
    report.preferences = checkPreferences(invoke);
    report.overlappingPreferences = await checkOverlappingPreferences(invoke, invokeWriter, temp);

    if (modes.dialogs) {
        report.dialogs = checkDialogs(invoke);
    }

    const terminals = modes.terminal ? await checkTerminals(invoke, temp) : null;
    const selectionCwd = modes.terminal ? await checkSelectionCwd(invoke, temp) : null;

    // Shortcuts' own input delivery, through the harness shortcuts.
    const shortcuts = modes.shortcuts ? await throughShortcuts(temp, production) : null;
    await mkdir(path.join(root, "reports"), { recursive: true });
    await writeFile(reportPath,
        `${JSON.stringify({ ...report, terminals, selectionCwd, shortcuts }, null, 2)}\n`);
} finally {
    await releaseFixtures(temp);
    await rm(temp, { recursive: true, force: true });
}
