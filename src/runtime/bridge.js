"use strict";

const { fault } = require("../core/outcomes.js");

/*
 * What every native adapter is handed: `ns`, the Objective-C namespace JXA
 * calls $; `objc`, the ObjC object; `outParameter`, a maker of fresh
 * out-parameters; and `now`, a monotonic clock in seconds. One value rather
 * than four arguments, so each adapter's signature says what it needs beyond
 * the bridge.
 *
 * An NSError out-parameter is made with $() rather than Ref(). Measured on macOS:
 * reading an NSError back out of a Ref() after a failing Foundation call
 * crashes osascript outright -- SIGSEGV, no message, five runs in five -- and
 * reduces to thirty lines with no bundler involved. Whether the read happens
 * inside the throw, before it, or in a nested helper makes no difference, and
 * any unrelated Objective-C call in between hides it again, which is what
 * makes it a memory fault rather than a mistake in the call. With $() the
 * same calls are stable, and the error is readable: a missing path describes
 * itself, where the Ref() form unwrapped to undefined. ShortcutsMacHelper
 * also overwrites errno between a C call and the read. The adapters use the
 * Foundation result or its NSError instead.
 */

function isNil(value) {
    return value === null || value === undefined || value.isNil();
}

function fileManager(bridge) {
    return bridge.ns.NSFileManager.defaultManager;
}

/*
 * An NSError's code arrives from the bridge as text (measured). Keep it as
 * a number and retain the description for the failure alert.
 */
function nativeFailure(bridge, operation, path, error) {
    const details = error && !isNil(error)
        ? {
            domain: String(bridge.objc.unwrap(error.domain)),
            code: Number(error.code),
            description: String(bridge.objc.unwrap(error.localizedDescription))
        }
        : { domain: null, code: null, description: null };

    return fault("native", { operation, path, ...details });
}

const FILE_READ_NOT_FOUND = 260;
const FILE_READ_NO_PERMISSION = 257;
const FILE_READ_INVALID_NAME = 258;
const FILE_READ_UNKNOWN = 256;
const POSIX_ELOOP = 62;
const POSIX_ENAMETOOLONG = 63;

function hasUnderlyingPOSIXError(bridge, error, code) {
    const underlying = error.userInfo.objectForKey(bridge.ns.NSUnderlyingErrorKey);

    return !isNil(underlying) && bridge.objc.unwrap(underlying.domain) === "NSPOSIXErrorDomain" &&
        Number(underlying.code) === code;
}

function isCocoaError({ params }, code) {
    return params.domain === "NSCocoaErrorDomain" && params.code === code;
}

// Measured with attributes, URL resource metadata and symbolic-link reads.
function filesystemFailure(bridge, operation, path, error) {
    const failure = nativeFailure(bridge, operation, path, error);

    if (isCocoaError(failure, FILE_READ_NOT_FOUND)) {
        return fault("fileMissing", failure.params);
    }
    // macOS 27.2.1, 2026-12-06: a component path past MAXSYMLINKS returns
    // Cocoa 256 with POSIX ELOOP underneath. Cocoa 256 alone is generic.
    if (isCocoaError(failure, FILE_READ_UNKNOWN) && hasUnderlyingPOSIXError(bridge, error, POSIX_ELOOP)) {
        return fault("symlinkLoop", failure.params);
    }
    // macOS 27.2.1, 2026-12-06: attributes return Cocoa 258 for a 256-byte
    // component or for a 1042-byte path whose components are all within the limit.
    // The same errors (Cocoa 258 over POSIX ENAMETOOLONG, 63) occur when a
    // short path has a symlink prefix that expands to an overlong component.
    if (isCocoaError(failure, FILE_READ_INVALID_NAME)) {
        const kind = hasUnderlyingPOSIXError(bridge, error, POSIX_ENAMETOOLONG) ? "pathLengthExceeded" : "pathInvalidName";
        return fault(kind, failure.params);
    }
    // macOS 27.2.1, 2026-12-06: attributes below an unsearchable folder return Cocoa 257.
    return isCocoaError(failure, FILE_READ_NO_PERMISSION) ? fault("permissionDenied", failure.params) : failure;
}

/*
 * A zero-argument Objective-C method, which JXA performs on property access.
 * Named once rather than written as a bare expression statement at each call,
 * where it reads as a mistake.
 */
function perform(target, method) {
    return target[method];
}

module.exports = { isNil, fileManager, nativeFailure, filesystemFailure, isCocoaError, perform };
