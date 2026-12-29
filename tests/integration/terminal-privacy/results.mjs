export function handoffStatus({ kind, launches, refusal }) {
    if (kind === "handedOff" && launches === 1) {
        return kind;
    }
    if (kind === "refused" && refusal === "launchUnconfirmed" && launches === 1) {
        return refusal;
    }

    throw new Error(`The candidate did not submit a usable terminal handoff (${refusal ?? kind}, ${launches} launch attempts).`);
}

const decisions = { deny: "Don't Allow", allow: "Allow" };

function reachedSentinel(observation) {
    return observation.exactCwd && observation.exitCode === 0 && observation.readExactSentinel;
}

export function needsNativeControl({ deny, allow }) {
    return [deny, allow].every((phase) => phase.consent === null && !phase.exactCwd &&
        (phase.timedOut || phase.launched === false));
}

export function privacyStatus({ deny, allow, nativeControlCwd }) {
    const verifiedDenial = deny.exactCwd && deny.consent === decisions.deny && deny.exitCode > 0 && deny.deniedRead;
    if (verifiedDenial && allow.consent === decisions.allow && reachedSentinel(allow)) {
        return "qualified";
    }

    if ([deny, allow].every((phase) => phase.consent === null && reachedSentinel(phase))) {
        return "consentUnavailable";
    }

    if (needsNativeControl({ deny, allow }) && nativeControlCwd === false) {
        return "nativeHandoffUnavailable";
    }

    return "failed";
}

export { decisions };
