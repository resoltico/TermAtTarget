"use strict";

const { refuse, fault, isFault, withMissingFile } = require("./outcomes.js");
const { checkPathText, absolutePath, parentPath } = require("./paths.js");

// Darwin sys/param.h MAXSYMLINKS. On macOS 27.2.1 (2026-12-06), 32 hops
// resolved and 33 failed with ELOOP.
const MAX_LINKS = 32;

// One link followed, against the budget the whole resolution shares.
function spendLink(budget) {
    budget.links += 1;

    if (budget.links > MAX_LINKS) {
        throw refuse("tooManyLinks", { path: budget.selected });
    }
}

/*
 * A symbolic link met partway through a path. Its target replaces it in what
 * is still to be walked; an absolute target starts the walk again from root.
 * The budget is spent before the link is read, so a cycle is refused before
 * it is followed once more.
 */
function followLinkComponent(state, candidate, io, budget) {
    spendLink(budget);

    const target = checkPathText(io.readLink(candidate));

    if (target.startsWith("/")) {
        state.resolved.length = 0;
    }

    state.pending = target.split("/").concat(state.pending);
}

function enterComponent(state, part, io, budget) {
    const candidate = `/${[...state.resolved, part].join("/")}`;
    const facts = io.inspect(candidate);

    if (facts.kind === "symlink") {
        followLinkComponent(state, candidate, io, budget);
        return;
    }

    // Any remaining component (even '.' or '..') requires a directory.
    if (state.pending.length > 0 && facts.kind !== "directory") {
        throw refuse("linkThroughFile", { path: candidate });
    }

    state.resolved.push(part);
}

function searchAtDot(resolved, part, io) {
    try {
        io.inspect(`/${[...resolved, part].join("/")}`);
    } catch (error) {
        // The extra spelling can exceed the native pathname limit even when
        // the kernel can follow a relative link from this physical directory.
        if (!isFault(error) || error.kind !== "pathLengthExceeded" || !io.canEnter(`/${resolved.join("/")}`)) {
            throw error;
        }
    }
}

function stepThrough(state, part, io, budget) {
    if (part === "") {
        return;
    }

    if (part === "." || part === "..") {
        // Looking up the literal component requires search on the directory
        // where the walk stands, including when '..' would leave it.
        searchAtDot(state.resolved, part, io);
        if (part === "..") {
            state.resolved.pop();
        }
        return;
    }

    enterComponent(state, part, io, budget);
}

/*
 * Follow filesystem components in order, not a lexical realpath substitute.
 * In particular /a/link/../b must visit link before interpreting '..'.
 * Alias files are not traversable directory components on a POSIX filesystem.
 */
function physicalPath(rawPath, io, budget = { links: 0, selected: rawPath }) {
    checkPathText(rawPath);

    if (!rawPath.startsWith("/")) {
        throw fault("relativeResolutionPath", { path: rawPath });
    }

    const state = { pending: rawPath.split("/"), resolved: [] };

    while (state.pending.length > 0) {
        stepThrough(state, state.pending.shift(), io, budget);
    }

    return `/${state.resolved.join("/")}`;
}

/*
 * Where an alias or a link points, one hop at a time, or null when the path is
 * neither. A symbolic link is read before the budget is spent, so a link that
 * cannot be read says so rather than being counted against the cycle limit.
 */
function nextHop(path, parent, facts, walk) {
    if (facts.kind === "alias") {
        spendLink(walk.budget);
        return absolutePath(walk.io.resolveAlias(path));
    }

    if (facts.kind === "symlink") {
        const target = checkPathText(walk.io.readLink(path));

        spendLink(walk.budget);

        return physicalPath(target.startsWith("/") ? target : `${parent}/${target}`, walk.io, walk.budget);
    }

    return null;
}

function resolveTarget(selected, io) {
    const walk = { io, budget: { links: 0, selected } };
    let path = selected;

    for (;;) {
        const facts = io.inspect(path);
        // Inspecting a leaf lets the filesystem resolve its prefix implicitly.
        // Count that prefix in this walk even if the leaf has an absolute target.
        const parent = physicalPath(parentPath(path), io, walk.budget);
        const next = nextHop(path, parent, facts, walk);

        if (next === null) {
            return { path, facts };
        }

        path = next;
    }
}

function folderConstraint(path, files, terminal) {
    if (!files.canEnter(path)) {
        return refuse("destinationNotEnterable", { path });
    }

    if (terminal.needsReadableFolder && !files.canRead(path)) {
        return refuse("terminalNeedsReadableFolder", { terminal: terminal.id, path });
    }

    if (terminal.readsVariables && path.includes("$")) {
        return refuse("terminalReadsVariables", { terminal: terminal.id, path });
    }

    return null;
}

// Foundation can encounter the kernel limit before the component walker starts.
function withLinkLimit(selected, action) {
    try {
        return action();
    } catch (error) {
        if (isFault(error) && error.kind === "symlinkLoop") {
            throw refuse("tooManyLinks", { path: selected });
        }

        throw error;
    }
}

function observeDirectory(source, files, selected) {
    return withLinkLimit(selected, () => withMissingFile(() => {
        const path = physicalPath(source, files, { links: 0, selected });
        const facts = files.directoryFacts(path);

        if (facts.kind !== "directory") {
            throw refuse("destinationGone", { path });
        }

        if (facts.identity === null) {
            throw refuse("destinationIdentityUnavailable", { path });
        }

        return { source, path, identity: facts.identity };
    }, (native) => refuse("destinationMissing", { path: source, native })));
}

function assertFolderConstraint(path, files, terminal) {
    const failure = folderConstraint(path, files, terminal);
    if (failure !== null) {
        throw failure;
    }
}

function validateDirectory(source, files, terminal, selected = source) {
    const candidate = observeDirectory(source, files, selected);
    assertFolderConstraint(candidate.path, files, terminal);
    return candidate;
}

function confirmDirectory(approved, files, terminal, selected) {
    const current = observeDirectory(approved.source, files, selected);
    if (current.path !== approved.path || current.identity !== approved.identity) {
        throw refuse("destinationChanged", { path: approved.path });
    }

    assertFolderConstraint(current.path, files, terminal);
    return current.path;
}

module.exports = { physicalPath, resolveTarget, validateDirectory, confirmDirectory, folderConstraint, withLinkLimit, MAX_LINKS };
