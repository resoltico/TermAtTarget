import path from "node:path";
import { Stryker } from "@stryker-mutator/core";

export async function verifyMutation(stryker = new Stryker({ configFile: "stryker.config.json" })) {
    // Use this invocation's results directly. A JSON reporter can fail or
    // another campaign can write its own report in the same checkout.
    const results = await stryker.runMutationTest();
    const killed = results.filter(({ status }) => status === "Killed").length;
    const timedOut = results.filter(({ status }) => status === "Timeout").length;
    const incomplete = results.filter(({ status }) => status !== "Killed" && status !== "Timeout");

    if (incomplete.length > 0) {
        const details = incomplete.map(({ fileName, location, status }) =>
            `${path.relative(process.cwd(), fileName)}:${location.start.line} ${status}`);

        throw new Error(`Mutation testing left ${incomplete.length} unresolved result(s):\n${details.join("\n")}`);
    }

    if (killed === 0) {
        throw new Error("Mutation testing must record at least one test killing a mutant.");
    }

    return `Mutation outcomes: ${killed} killed, ${timedOut} timed out.`;
}
