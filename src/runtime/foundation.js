"use strict";

const { inspect, directoryFacts, isPackage } = require("./attributes.js");
const { resolveAlias, readLink, canEnter, canRead } = require("./links.js");

/*
 * The filesystem as the rest of the runtime sees it: each Foundation question
 * with the bridge already supplied. The workflow can use these operations
 * independently of the Objective-C objects that implement them.
 */
function createFoundation(bridge) {
    return {
        inspect: (path) => inspect(bridge, path),
        directoryFacts: (path) => directoryFacts(bridge, path),
        isPackage: (path) => isPackage(bridge, path),
        resolveAlias: (path) => resolveAlias(bridge, path),
        readLink: (path) => readLink(bridge, path),
        // NSHomeDirectory gave the person's own home in Shortcuts, used for "~".
        home: () => String(bridge.objc.unwrap(bridge.ns.NSHomeDirectory())),
        canRead: (path) => canRead(bridge, path),
        canEnter: (path) => canEnter(bridge, path)
    };
}

module.exports = { createFoundation };
