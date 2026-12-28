"use strict";

const { parentPath } = require("./paths.js");
const { emojiMatcher, emojiPositions, isWriting } = require("./writing.js");

/*
 * How questions and failure alerts show names and paths.
 *
 * An ordinary name is shown as it is. A name holding anything invisible, or
 * anything that moves the text around it, is shown quoted, with each such
 * character written as \u{XXXX} and `"` and `\` escaped. What counts is
 * decided by Unicode's own properties, not a list: control characters, line
 * and paragraph separators, whitespace other than a plain space, and every
 * default-ignorable code point -- soft hyphens, zero-width and direction
 * marks, fillers, stray tags and selectors.
 *
 * Some of those characters are how visible text is written -- a joined emoji,
 * a defined variation sequence, a joiner where a script's shaping calls for
 * one -- and are kept; src/core/writing.js decides which, by published
 * standards. Anywhere else the same characters are escaped.
 *
 * A space at either end of a component, and a leading `"`, also force the
 * quoted form. Plain text never begins with `"`, so the two forms never meet,
 * and no two different names are shown as the same text. (Characters that
 * merely look alike are a different matter, and the path itself is what is
 * opened.) This is presentation only: nothing shown is ever read back.
 */

const HEX = 16;
const CODE_DIGITS = 4;
const QUOTE = "\"";
const BACKSLASH = "\\";
const SPACE = " ";

const INVISIBLE = /[\p{Cc}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]|[^\S ]/u;
const EMOJI = emojiMatcher();

// For each code point, whether it must be escaped to be seen.
function hiddenMarks(text) {
    const characters = [...text];
    const points = characters.map((character) => character.codePointAt(0));
    const kept = emojiPositions(characters, EMOJI);

    return characters.map((character, index) =>
        !kept.has(index) && INVISIBLE.test(character) && !isWriting(points, index));
}

function hasEdgeSpace(component) {
    return component.startsWith(SPACE) || component.endsWith(SPACE);
}

function visibleEscape(character) {
    return `\\u{${character.codePointAt(0).toString(HEX).toUpperCase().padStart(CODE_DIGITS, "0")}}`;
}

// Keep the punctuation and quoting of an already formatted value.
function escapeInvisible(text) {
    const hidden = hiddenMarks(text);

    return [...text].map((character, index) => hidden[index] ? visibleEscape(character) : character).join("");
}

function escaped(character, hidden) {
    if (character === QUOTE || character === BACKSLASH) {
        return `${BACKSLASH}${character}`;
    }

    return hidden ? visibleEscape(character) : character;
}

function displayText(text, components) {
    const hidden = hiddenMarks(text);
    const quoted = text.startsWith(QUOTE) || hidden.includes(true) || components.some(hasEdgeSpace);

    return { text: quoted ? [...text].map((character, index) => escaped(character, hidden[index])).join("") : text, quoted };
}

const isolate = (text) => `\u{2068}${text}\u{2069}`;
const quote = (text, quoted) => quoted ? `${QUOTE}${text}${QUOTE}` : text;

function presentName(name) {
    const { text, quoted } = displayText(name, [name]);

    return isolate(quote(text, quoted));
}

function presentPath(path) {
    const { text, quoted } = displayText(path, path.split("/"));
    // Isolate names after escaping. A separator and the home marker keep
    // their position in the surrounding text.
    const shown = text.split("/").map((part, index) => part === "" || (index === 0 && part === "~") ? part : isolate(part));

    return quote(shown.join("/"), quoted);
}

/*
 * A folder inside the person's home folder, written from "~" -- shorter to
 * read, and never the same text as another folder, since every other path
 * shown begins with "/" or a quote. A missing or relative home is ignored.
 * A home at the root would shorten every path, so it is also ignored.
 */
function presentHomeRelativePath(path, home) {
    if (!home?.startsWith("/") || home === "/") {
        return presentPath(path);
    }

    if (path === home) {
        return "~";
    }

    return presentPath(path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
}

// A folder's name and the folder it is in, each ready to show.
function presentLocation(path, home = null) {
    return { name: presentName(path.slice(path.lastIndexOf("/") + 1)), parent: presentHomeRelativePath(parentPath(path), home) };
}

module.exports = { presentName, presentPath, presentHomeRelativePath, presentLocation, escapeInvisible };
