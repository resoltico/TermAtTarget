"use strict";

const { absolutePath, parentPath } = require("./paths.js");
const { physicalPath, resolveTarget, validateDirectory, confirmDirectory, withLinkLimit } = require("./resolve.js");
const { askAnswer, folderQuestion, linkQuestion, groupQuestion } = require("./questions.js");
const { refuse, fault, isFault, isRefusal, withMissingFile } = require("./outcomes.js");
const { MISSING_TARGET_REMEDY } = require("./outcome-definitions.js");
const { FOLDER, LINK, terminalApp } = require("./vocabulary.js");

/*
 * Where the terminal app opens, decided from what was selected.
 *
 * An ordinary file opens its parent. A folder opens inside or at its parent. An
 * alias or a symbolic link either opens where it itself sits, or has the same
 * rules applied to what it points at.
 *
 * `files` answers what an item is and where a link leads; the host puts the
 * questions to the person.
 */

const ROOT = "/";

function availableQuestion(question, candidates) {
    const answers = question.answers.filter((answer) => candidates[answer].failure === undefined);

    if (answers.length === 0) {
        throw candidates[question.usual].failure;
    }

    const previews = answers.flatMap((answer) => {
        const { approved } = candidates[answer];
        return approved !== undefined && approved.path !== approved.source ? [{ answer, path: approved.path }] : [];
    });
    const answer = question.answers.find((offered) => candidates[offered].failure !== undefined);

    return answer === undefined ? { ...question, previews } : {
        ...question, answers, previews, usual: answers[0], omission: { answer, failure: candidates[answer].failure }
    };
}

function inspectSelection(path, files) {
    return withLinkLimit(path, () => withMissingFile(() => files.inspect(path),
        (native) => refuse("selectionMissing", { path, native })));
}

function candidate(path, files, { terminal, selected }) {
    try {
        return { approved: validateDirectory(path, files, terminal, selected) };
    } catch (error) {
        if (isRefusal(error)) {
            return { failure: error };
        }

        throw error;
    }
}

function folderDestination({ path, via }, policy, files, opening) {
    const { ask, terminal, selected } = opening;
    if (path === ROOT) {
        return validateDirectory(path, files, terminal, selected).path;
    }

    const parent = parentPath(path);
    if (policy !== FOLDER.ASK) {
        return validateDirectory(policy === FOLDER.INSIDE ? path : parent, files, terminal, selected).path;
    }

    const candidates = {
        [FOLDER.INSIDE]: candidate(path, files, opening),
        [FOLDER.PARENT]: candidate(parent, files, opening)
    };
    const choice = askAnswer(availableQuestion(folderQuestion(path, via, terminal.name, files), candidates), ask);
    return confirmDirectory(candidates[choice].approved, files, terminal, selected);
}

// A path ending in "/" cannot name a file, and a Finder alias is a file.
function assertSlashFits(selection, facts) {
    if (selection.slashed && (facts.kind === "file" || facts.kind === "special" || facts.kind === "alias")) {
        throw refuse("slashedFile", { path: `${selection.path}/` });
    }
}

/*
 * A slash after a symbolic link asks the filesystem's question: does this name
 * a directory? So it is answered the filesystem's way -- symbolic links
 * followed in order, then the item at the end must be a folder -- before
 * anything is asked. A Finder alias on the way is a file, as it is to the
 * filesystem, so it is refused, just as a slashed alias selected directly is.
 * Without a slash a link is never followed unless the person chooses to follow
 * it, so a link whose target is gone still opens its own folder.
 */
function slashedTarget(selection, files) {
    const path = physicalPath(selection.path, files);
    const facts = files.inspect(path);

    if (facts.kind !== "directory") {
        throw refuse("slashedLinkToFile", { path: `${selection.path}/` });
    }

    return { path, facts };
}

function missingTargetRemedy(path, files, question, opening) {
    if (question !== null) {
        return question.answers.includes(LINK.STAY) ? MISSING_TARGET_REMEDY.RERUN_STAY : MISSING_TARGET_REMEDY.NONE;
    }

    return candidate(parentPath(path), files, opening).approved === undefined
        ? MISSING_TARGET_REMEDY.NONE : MISSING_TARGET_REMEDY.SETTINGS_STAY;
}

function followedTarget(path, files, question, opening) {
    const remedy = () => missingTargetRemedy(path, files, question, opening);

    try {
        return withMissingFile(() => resolveTarget(path, files),
            (native) => refuse("linkTargetMissing", { path, native, remedy: remedy() }));
    } catch (error) {
        if (isFault(error) && error.kind === "aliasUnresolved") {
            throw refuse("aliasTargetMissing", { path: error.params.path, native: error.params, remedy: remedy() });
        }

        throw error;
    }
}

function checkedLinkTarget(selection, files) {
    return withMissingFile(() => slashedTarget(selection, files),
        (native) => refuse("linkTargetMissing", { path: selection.path, native, remedy: MISSING_TARGET_REMEDY.NONE }));
}

function askAboutLink(selection, checked, files, opening) {
    const { kind } = selection;
    const { ask, terminal, selected } = opening;
    const stay = candidate(parentPath(selection.path), files, opening);
    const question = availableQuestion(linkQuestion(selection.path, kind, terminal.name, files), {
        [LINK.STAY]: stay,
        [LINK.FOLLOW]: {}
    });
    if (askAnswer(question, ask) === LINK.STAY) {
        return { destination: confirmDirectory(stay.approved, files, terminal, selected) };
    }
    if (checked !== null && checkedLinkTarget(selection, files).path !== checked.path) {
        throw refuse("destinationChanged", { path: checked.path });
    }

    return { ...checked ?? followedTarget(selection.path, files, question, opening), via: kind };
}

function linkDestination(selection, policy, files, opening) {
    const checked = selection.slashed ? checkedLinkTarget(selection, files) : null;
    if (policy === LINK.ASK) {
        return askAboutLink(selection, checked, files, opening);
    }
    if (policy === LINK.STAY) {
        const parent = parentPath(selection.path);
        return { destination: validateDirectory(parent, files, opening.terminal, opening.selected).path };
    }

    return { ...checked ?? followedTarget(selection.path, files, null, opening), via: selection.kind };
}

/* The selection stands for the item itself or a followed link target. Stay
 * already specifies and checks the final destination. */
function standIn(selection, policy, files, opening) {
    const facts = inspectSelection(selection.path, files);
    assertSlashFits(selection, facts);

    if (facts.kind === "alias" || facts.kind === "symlink") {
        return linkDestination({ ...selection, kind: facts.kind }, policy, files, opening);
    }

    return { path: selection.path, facts, via: null };
}

function itemDestination(item, folder, { files, opening }) {
    if (item.destination !== undefined) {
        return item.destination;
    }

    if (item.facts.kind === "directory") {
        return folderDestination(item, folder, files, opening);
    }

    if (item.facts.kind !== "file" && item.facts.kind !== "special") {
        throw fault("unknownItemKind", { path: item.path });
    }

    return validateDirectory(parentPath(item.path), files, opening.terminal, opening.selected).path;
}

function destination(selection, settings, files, request) {
    const terminal = terminalApp(settings.terminal);
    if (selection === null) {
        // Choosing a destination is already an explicit "inside" operation.
        return validateDirectory(absolutePath(request.chooseFolder()), files, terminal).path;
    }

    const opening = { ask: request.ask, terminal, selected: selection.path };
    const item = withLinkLimit(selection.path, () => standIn(selection, settings.link, files, opening));
    return itemDestination(item, settings.folder, { files, opening });
}

function groupParent({ path, slashed }, terminal, files, parents) {
    if (slashed || inspectSelection(path, files).kind !== "file") {
        throw refuse("multipleSelection");
    }

    const parent = parentPath(path);
    if (!parents.has(parent)) {
        parents.set(parent, validateDirectory(parent, files, terminal, path));
    }
    return parents.get(parent);
}

function commonDestination([first, ...rest], terminal, files, ask) {
    const parents = new Map();
    const approved = groupParent(first, terminal, files, parents);
    for (const selection of rest) {
        if (groupParent(selection, terminal, files, parents).identity !== approved.identity) {
            throw refuse("multipleSelection");
        }
    }

    askAnswer(groupQuestion(approved.path, terminal.name, files.home()), ask);
    return confirmDirectory(approved, files, terminal, approved.source);
}

module.exports = { destination, commonDestination };
