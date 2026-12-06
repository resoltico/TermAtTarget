"use strict";

const { refuse, fault, NATIVE_OPERATIONS } = require("../core/outcomes.js");
const { isNil, fileManager, filesystemFailure, isCocoaError } = require("./bridge.js");

/*
 * Where Finder aliases and symbolic links point, and whether a destination is
 * still a directory Terminal can enter.
 */

/*
 * An alias is resolved without mounting a volume and without showing UI: a
 * run that follows an alias must not connect to a server or put up a dialog to
 * find its target. The two options are bit flags, combined as Foundation's
 * option sets are.
 */
function quietResolution(ns) {
    return ns.NSURLBookmarkResolutionWithoutUI | ns.NSURLBookmarkResolutionWithoutMounting;
}

// Foundation reports Cocoa code 4 for a Finder alias with a missing target.
const ALIAS_TARGET_NOT_FOUND = 4;
const ALIAS_BOOKMARK_READ_DENIED = 513;

function aliasBookmark(bridge, path) {
    const { ns } = bridge;
    const error = bridge.outParameter();
    const bookmark = ns.NSURL.bookmarkDataWithContentsOfURLError(ns.NSURL.fileURLWithPath(path), error);

    if (isNil(bookmark)) {
        const failure = filesystemFailure(bridge, NATIVE_OPERATIONS.RESOLVE_ALIAS, path, error);

        // macOS 27.2.1, 2026-12-06: reading a mode-000 alias returns Cocoa 513
        // ("no permission to save"), even though this call only reads the file.
        throw isCocoaError(failure, ALIAS_BOOKMARK_READ_DENIED) ? fault("permissionDenied", failure.params) : failure;
    }

    return bookmark;
}

// macOS 27.2.1, 2026-12-06: resolving a bookmark returns one hop. Resolving
// the alias file directly follows chains internally and hides hops from the core.
function resolveAlias(bridge, path) {
    const { ns, objc } = bridge;
    const bookmark = aliasBookmark(bridge, path);
    const error = bridge.outParameter();
    // On macOS 27.2.1 (2026-12-06), $() in the unused BOOL* slot crashes JXA
    // when Foundation writes that a bookmark is stale. Pass a null pointer.
    const url = ns.NSURL.URLByResolvingBookmarkDataOptionsRelativeToURLBookmarkDataIsStaleError(
        bookmark,
        quietResolution(ns),
        bridge.outParameter(),
        null,
        error
    );

    if (isNil(url)) {
        const failure = filesystemFailure(bridge, NATIVE_OPERATIONS.RESOLVE_ALIAS, path, error);

        throw isCocoaError(failure, ALIAS_TARGET_NOT_FOUND) ? fault("aliasUnresolved", failure.params) : failure;
    }

    if (!url.isFileURL) {
        throw refuse("aliasTargetNotLocal", { path });
    }

    return String(objc.unwrap(url.path));
}

function readLink(bridge, path) {
    const error = bridge.outParameter();
    const value = fileManager(bridge).destinationOfSymbolicLinkAtPathError(path, error);

    if (isNil(value)) {
        throw filesystemFailure(bridge, NATIVE_OPERATIONS.READ_LINK, path, error);
    }

    return String(bridge.objc.unwrap(value));
}

function canEnter(bridge, path) {
    return fileManager(bridge).isExecutableFileAtPath(path);
}

function canRead(bridge, path) {
    return fileManager(bridge).isReadableFileAtPath(path);
}

module.exports = { resolveAlias, readLink, canEnter, canRead };
