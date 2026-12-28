import path from "node:path";
import { Stryker } from "@stryker-mutator/core";
import { mutationTargets } from "./test-inventory.mjs";

function executionGuard({ status, statusReason }) {
    // The pinned TAP runner reports instrumented execution over its measured
    // hit limit as a timeout. Wall-clock timeouts have no such proof.
    const counts = status === "Timeout" && /^Hit limit reached \((?<hits>\d+)\/(?<limit>\d+)\)$/u.exec(statusReason);

    return Boolean(counts && Number(counts.groups.hits) > Number(counts.groups.limit));
}

function assertMutationInventory(results, expected) {
    const files = new Set(results.map(({ fileName }) =>
        path.relative(process.cwd(), path.resolve(fileName)).split(path.sep).join("/")));
    const eligible = new Set(expected);
    const missing = expected.filter((file) => !files.has(file));
    const unexpected = [...files].filter((file) => !eligible.has(file));

    if (missing.length > 0 || unexpected.length > 0) {
        throw new Error(`Mutation scope differs from shipped sources. Missing: ${missing.join(", ")}. Unexpected: ${unexpected.join(", ")}.`);
    }
}

function assertResolved(results) {
    const incomplete = results.filter((result) => result.status !== "Killed" && !executionGuard(result));

    if (incomplete.length > 0) {
        const details = incomplete.map(({ fileName, location, status }) =>
            `${path.relative(process.cwd(), fileName)}:${location.start.line} ${status}`);

        throw new Error(`Mutation testing left ${incomplete.length} unresolved result(s):\n${details.join("\n")}`);
    }
}

export async function verifyMutation(stryker = new Stryker({ configFile: "stryker.config.mjs" }), expected = null) {
    // Use this invocation's results directly. A JSON reporter can fail or
    // another campaign can write its own report in the same checkout.
    const results = await stryker.runMutationTest();
    const killed = results.filter(({ status }) => status === "Killed").length;
    const guarded = results.filter(executionGuard).length;
    assertResolved(results);

    if (killed === 0) {
        throw new Error("Mutation testing must record at least one test killing a mutant.");
    }

    assertMutationInventory(results, expected ?? await mutationTargets());

    return `Mutation outcomes: ${killed} killed, ${guarded} exceeded the execution hit limit.`;
}
