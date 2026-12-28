"use strict";

// JXA passes the opaque Security objects in their out-parameter wrappers.
// The Security Create and Copy functions transfer ownership of each object.
function validCode(bridge, create, validate) {
    const code = bridge.outParameter();

    if (Number(create(code)) !== 0) {
        return false;
    }

    try {
        return Number(validate(code)) === 0;
    } finally {
        bridge.ns.CFRelease(code);
    }
}

function signedBundle(bridge, url, requirement) {
    const { ns } = bridge;
    const allArchitectures = Number(ns.kSecCSCheckAllArchitectures);

    return validCode(bridge, (code) => ns.SecStaticCodeCreateWithPath(url, 0, code),
        (code) => ns.SecStaticCodeCheckValidity(code, allArchitectures, requirement));
}

function signedProcess(bridge, pid, requirement) {
    const { ns } = bridge;
    // Security's kSecGuestAttributePid CFString has the value "pid".
    // The JXA bridge does not expose that constant as a usable dictionary key.
    const attributes = ns({ pid });

    return validCode(bridge, (code) => ns.SecCodeCopyGuestWithAttributes(null, attributes, 0, code),
        (code) => ns.SecCodeCheckValidity(code, 0, requirement));
}

function signedApplication(bridge, url, requirementText, runningPids = () => []) {
    const { ns } = bridge;
    const requirement = bridge.outParameter();

    if (Number(ns.SecRequirementCreateWithString(ns(requirementText), 0, requirement)) !== 0) {
        return false;
    }

    try {
        return signedBundle(bridge, url, requirement) && runningPids().every((pid) => signedProcess(bridge, pid, requirement));
    } finally {
        ns.CFRelease(requirement);
    }
}

module.exports = { signedApplication };
