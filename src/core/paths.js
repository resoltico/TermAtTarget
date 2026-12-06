"use strict";

const { refuse } = require("./outcomes.js");

/*
 * A path is text the filesystem can hold, and an unpaired UTF-16 surrogate is
 * not text. Iterating a string yields a well-formed pair as one character of
 * length two, so a character of length one in the surrogate range is a
 * surrogate with no partner.
 */
const SURROGATE_FIRST = 0xD800;
const SURROGATE_LAST = 0xDFFF;

function isLoneSurrogate(character) {
    const unit = character.charCodeAt(0);

    return character.length === 1 && unit >= SURROGATE_FIRST && unit <= SURROGATE_LAST;
}

function validUnicode(text) {
    for (const character of text) {
        if (isLoneSurrogate(character)) {
            return false;
        }
    }
    return true;
}

function checkPathText(text) {
    if (typeof text !== "string" || text.length === 0 || text.includes("\0") || !validUnicode(text)) {
        throw refuse("pathNotText");
    }
    return text;
}

const FILE_URL_PREFIX = "file://";

// RFC 8089 uses the RFC 3986 host grammar, without user information or a port.
const REGISTERED_NAME = /^(?:[A-Za-z0-9._~!$&'()*+,;=-]|%[0-9A-Fa-f]{2})*$/u;
const IP_LITERAL = /^\[(?<address>.+)\]$/u;
const FUTURE_ADDRESS = /^[Vv][0-9A-Fa-f]+\.[A-Za-z0-9._~!$&'()*+,;=:-]+$/u;
const HEX_SEGMENT = /^[0-9a-f]{1,4}$/iu;
const DECIMAL_OCTET = /^(?:0|[1-9][0-9]{0,2})$/u;
const MAX_OCTET = 255;
const IPV4_OCTETS = 4;
const IPV6_SEGMENTS = 8;
const COMPRESSED_IPV6_HALVES = 2;

function ipv4(address) {
    const octets = address.split(".");

    return octets.length === IPV4_OCTETS && octets.every((octet) => DECIMAL_OCTET.test(octet) && Number(octet) <= MAX_OCTET);
}

function ipv6(address) {
    // An IPv4 suffix occupies the last two hexadecimal segments.
    const hex = address.replace(/:[0-9.]+$/u, (tail) => ipv4(tail.slice(1)) ? ":0:0" : tail);
    const halves = hex.split("::");
    const segments = halves.filter((half) => half !== "").flatMap((half) => half.split(":"));

    return segments.every((segment) => HEX_SEGMENT.test(segment)) &&
        (halves.length === 1 ? segments.length === IPV6_SEGMENTS : halves.length === COMPRESSED_IPV6_HALVES && segments.length < IPV6_SEGMENTS);
}

function fileURLHost(location) {
    const [host] = location.split(/[/?#]/u, 1);
    const literal = IP_LITERAL.exec(host);

    if (literal === null ? !REGISTERED_NAME.test(host) : !FUTURE_ADDRESS.test(literal.groups.address) && !ipv6(literal.groups.address)) {
        throw refuse("pathBadEncoding");
    }
    return host;
}

function fileURLLocation(text) {
    if (text.slice(0, FILE_URL_PREFIX.length).toLowerCase() !== FILE_URL_PREFIX) {
        throw refuse("pathBadEncoding");
    }
    return text.slice(FILE_URL_PREFIX.length);
}

function fileURLPath(text) {
    const location = fileURLLocation(text);
    const host = fileURLHost(location);

    if (location.includes("?") || location.includes("#")) {
        throw refuse("pathNotLocalURL");
    }
    if (!location.startsWith("/", host.length)) {
        throw refuse("pathBadEncoding");
    }
    if (host !== "" && host.toLowerCase() !== "localhost") {
        throw refuse("pathNotLocalURL");
    }

    return location.slice(host.length);
}

function decodeFileURL(text) {
    const path = fileURLPath(text);

    // Encoded '/' is not a filename character on POSIX. Reject it rather than
    // turning an encoded filename component into a different directory tree.
    if (/%2f/iu.test(path)) {
        throw refuse("pathEncodedSeparator");
    }
    try {
        return decodeURIComponent(path);
    } catch {
        throw refuse("pathBadEncoding");
    }
}

// A file URL decoded once, or a path as given. Decoding is not repeated: a
// name that contains "%41" is a name that contains "%41".
function pathText(text) {
    checkPathText(text);
    return /^file:/iu.test(text) ? checkPathText(decodeFileURL(text)) : text;
}

function normalizeAbsolute(text) {
    if (!text.startsWith("/")) {
        throw refuse("pathRelative");
    }
    const components = text.split("/").filter(component => component !== "");
    if (components.some(component => component === "." || component === "..")) {
        throw refuse("pathDotComponent");
    }
    return `/${components.join("/")}`;
}

function absolutePath(given) {
    return normalizeAbsolute(pathText(given));
}

// Callers already hold a normalized absolute path.
function parentPath(path) {
    const lastSlash = path.lastIndexOf("/");
    return lastSlash <= 0 ? "/" : path.slice(0, lastSlash);
}

/*
 * What was selected: its path, and whether the text ended in "/". A slash
 * means the name cannot be a file (POSIX), which the planner holds it to once
 * it knows what the item is. It cannot mean "must be a folder": Foundation
 * spells a URL for a symbolic link to a folder with one too.
 */
function selectedPath(given) {
    const text = pathText(given);
    const path = normalizeAbsolute(text);
    return { path, slashed: path !== "/" && text.endsWith("/") };
}

module.exports = {
    validUnicode, checkPathText, decodeFileURL, absolutePath,
    parentPath, selectedPath
};
