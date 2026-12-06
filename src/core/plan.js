"use strict";

const { absolutePath, parentPath } = require("./paths.js");
const { physicalPath, resolveTarget, folderConstraint, withLinkLimit } = require("./resolve.js");
const { askAnswer, folderQuestion, linkQuestion } = require("./questions.js");
const { refuse, fault, isFault, withMissingFile } = require("./outcomes.js");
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

function availableQuestion(question, constraints) {
    const answers = question.answers.filter((answer) => constraints[answer] === null);

    if (answers.length === 0) {
        throw constraints[question.usual];
    }

    const answer = question.answers.find((offered) => constraints[offered] !== null);

    return answer === undefined ? question : {
        ...question, answers, usual: answers[0], omission: { answer, failure: constraints[answer] }
    };
}

function folderDestination({ path, via }, policy, files, { ask, terminal }) {
    if (path === ROOT) {
        return path;
    }

    const parent = parentPath(path);
    const choice = policy === FOLDER.ASK ? askAnswer(availableQuestion(folderQuestion(path, via, terminal.name, files), {
        [FOLDER.INSIDE]: folderConstraint(path, files, terminal),
        [FOLDER.PARENT]: folderConstraint(parent, files, terminal)
    }), ask) : policy;

    return choice === FOLDER.INSIDE ? path : parent;
}

// A path ending in "/" cannot name a file, and a Finder alias is a file.
function assertSlashFits(selection, facts) {
    if (selection.slashed && (facts.kind === "file" || facts.kind === "alias")) {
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

function missingTargetRemedy(path, files, question, terminal) {
    if (question !== null) {
        return question.answers.includes(LINK.STAY) ? MISSING_TARGET_REMEDY.RERUN_STAY : MISSING_TARGET_REMEDY.NONE;
    }

    return folderConstraint(parentPath(path), files, terminal) === null
        ? MISSING_TARGET_REMEDY.SETTINGS_STAY : MISSING_TARGET_REMEDY.NONE;
}

function followedTarget(path, files, question, terminal) {
    const remedy = () => missingTargetRemedy(path, files, question, terminal);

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

/*
 * What the selection stands for: the item itself, or what a followed alias
 * or link points at. Null means to open where the link itself sits.
 */
function standIn(selection, policy, files, { ask, terminal }) {
    const facts = withMissingFile(() => files.inspect(selection.path),
        (native) => refuse("selectionMissing", { path: selection.path, native }));

    assertSlashFits(selection, facts);

    if (facts.kind !== "alias" && facts.kind !== "symlink") {
        return { path: selection.path, facts, via: null };
    }

    const checked = selection.slashed ? withMissingFile(() => slashedTarget(selection, files),
        (native) => refuse("linkTargetMissing", { path: selection.path, native, remedy: MISSING_TARGET_REMEDY.NONE })) : null;

    const question = policy === LINK.ASK ? availableQuestion(linkQuestion(selection.path, facts.kind, terminal.name, files), {
        [LINK.STAY]: folderConstraint(parentPath(selection.path), files, terminal),
        [LINK.FOLLOW]: null
    }) : null;
    const choice = question === null ? policy : askAnswer(question, ask);

    if (choice === LINK.STAY) {
        return null;
    }

    return { ...checked ?? followedTarget(selection.path, files, question, terminal), via: facts.kind };
}

function itemDestination(item, selection, folder, { files, opening }) {
    if (item === null) {
        return parentPath(selection.path);
    }

    if (item.facts.kind === "directory") {
        return folderDestination(item, folder, files, opening);
    }

    if (item.facts.kind !== "file") {
        throw fault("unknownItemKind", { path: item.path });
    }

    return parentPath(item.path);
}

function destination(selection, settings, files, request) {
    if (selection === null) {
        // Choosing a destination is already an explicit "inside" operation.
        return absolutePath(files.pathOf(request.chooseFolder()));
    }

    const opening = { ask: request.ask, terminal: terminalApp(settings.terminal) };
    const item = withLinkLimit(selection.path, () => standIn(selection, settings.link, files, opening));

    return itemDestination(item, selection, settings.folder, { files, opening });
}

module.exports = { destination };
