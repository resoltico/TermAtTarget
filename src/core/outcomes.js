"use strict";

const { OUTCOMES } = require("./outcome-definitions.js");

const NATIVE_OPERATIONS = Object.freeze({
    INSPECT: "inspect",
    READ_METADATA: "readMetadata",
    RESOLVE_ALIAS: "resolveAlias",
    READ_LINK: "readLink",
    LAUNCH: "launch"
});

class Outcome extends Error {}

function outcome(category, kind, params) {
    if (!Object.hasOwn(OUTCOMES, kind) || OUTCOMES[kind].category !== category) {
        throw new RangeError(`Undeclared outcome kind: ${kind}`);
    }

    const names = OUTCOMES[kind].parameters;

    if (Object.keys(params).length !== names.length || names.some((name) => !Object.hasOwn(params, name))) {
        throw new TypeError(`Wrong parameters for outcome kind: ${kind}`);
    }

    return Object.assign(new Outcome(kind), { category, kind, params });
}

function refuse(kind, params = {}) {
    return outcome("refusal", kind, params);
}

function fault(kind, params) {
    return outcome("fault", kind, params);
}

function cancelled() {
    return Object.assign(new Outcome("Cancelled."), { category: "cancellation" });
}

const isRefusal = (error) => error instanceof Outcome && error.category === "refusal";
const isFault = (error) => error instanceof Outcome && error.category === "fault";
const isCancellation = (error) => error instanceof Outcome && error.category === "cancellation";

function withMissingFile(action, refusalFor) {
    try {
        return action();
    } catch (error) {
        if (isFault(error) && error.kind === "fileMissing") {
            throw refusalFor(error.params);
        }

        throw error;
    }
}

module.exports = {
    NATIVE_OPERATIONS,
    refuse, fault, cancelled, isRefusal, isFault, isCancellation, withMissingFile
};
