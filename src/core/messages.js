"use strict";

// Render in the requested locale, then fall back to the English source.
const SOURCE_LOCALE = "en";
const CATALOG = Object.freeze({
    [SOURCE_LOCALE]: Object.freeze({
        "pathNotText.summary": "The selected path is invalid",
        "pathNotText.message": "A path must be nonempty Unicode text without a NUL character.",
        "pathNotLocalURL.summary": "Use a local file URL",
        "pathNotLocalURL.message": "Use a local file URL without a remote host, query, or fragment.",
        "pathEncodedSeparator.summary": "The file URL is invalid",
        "pathEncodedSeparator.message": "A file URL must not contain an encoded path separator.",
        "pathBadEncoding.summary": "The file URL is invalid",
        "pathBadEncoding.message": "Use the form file:///path, with valid percent-encoding and UTF-8.",
        "pathRelative.summary": "Use an absolute path",
        "pathRelative.message": "Relative paths and ~ are not expanded. Replace them with an absolute POSIX path or a local file URL.",
        "pathDotComponent.summary": "Select the item itself",
        "pathDotComponent.message": "Direct input must not contain . or .. path components. Select the item itself.",
        "multipleSelection.summary": "Select files in one folder",
        "multipleSelection.message": "Select ordinary files with the same containing folder, or select one item.",
        "slashedFile.summary": "The selected path names a file",
        "slashedFile.message": "{path} ends in \"/\", but it names a file, not a folder.",
        "slashedLinkToFile.summary": "The link leads to a file",
        "slashedLinkToFile.message": "{path} ends in \"/\", but it leads to a file, not a folder.",
        "tooManyLinks.summary": "Too many links",
        "tooManyLinks.message": "Too many aliases or symbolic links were followed while resolving {path}. They may form a loop.",
        "linkThroughFile.summary": "A link passes through a file",
        "linkThroughFile.message": "The link target passes through {path}, which isn't a folder.",
        "settingUnrecognised.summary": "The saved value of “{label}” isn't recognised",
        "settingUnrecognised.message": "It's saved as {saved}, which isn't one of {values}.",
        "noTerminalInstalled.summary": "No verified terminal app is available",
        "noTerminalInstalled.message": "Install a supported terminal app from its vendor, then try again.",
        "terminalMissing.summary": "{terminal} isn't installed",
        "terminalMissing.message": "{terminal} is the terminal app in Term At Target's settings, but macOS can't find it. Install it, or choose another app. If you've just installed it, open it once from Applications, then try again.",
        "terminalUnverified.summary": "{terminal} couldn't be verified",
        "terminalUnverified.message": "Term At Target couldn't verify the identity of {terminal} at {appPath}. Open the vendor's build from Applications, or choose another app.",
        "terminalReadsVariables.summary": "{terminal} can't open this folder",
        "terminalReadsVariables.message": "{terminal} reads \"$\" in a folder's path as the start of a variable, so it would open somewhere other than {path}.",
        "terminalNeedsReadableFolder.summary": "{terminal} can't open a folder it can't read",
        "terminalNeedsReadableFolder.message": "{terminal} would open somewhere other than {path} because it can't read that folder.",
        "selectedItemMissing.summary": "The selected item can't be found",
        "itemGone.message": "The selected item can't be found. Select an existing item and run Term At Target again.",
        "unusableInput.summary": "The item has no usable filesystem path",
        "unusableInput.message": "Configure the action to receive Files and pass a file, folder, absolute path, or local file URL.",
        "aliasTargetMissing.summary": "The alias's original can't be found",
        "aliasTargetMissing.originalMissing": "The Finder alias at {path} points to an original that can't be found.",
        "aliasTargetMissing.fix": "Fix the alias or select another item.",
        "linkTargetMissing.fix": "Fix the link or select another item.",
        "missingTarget.rerunStay": "Run Term At Target again and choose {action} to open the folder containing the selected item.",
        "missingTarget.settingsStay": "To open the folder containing the selected item instead, run Term At Target with nothing selected and set “{label}” to {option}.",
        "selectionMissing.message": "The selected item at {path} can't be found. Select an existing item and run Term At Target again.",
        "linkTargetMissing.summary": "The link target is missing",
        "linkTargetMissing.message": "The link at {path} has a missing target.",
        "linkTargetMissing.missingPath": "While following the link at {path}, Term At Target couldn't find {missing}.",
        "pathTooLong.summary": "The path is too long",
        "pathTooLong.message": "macOS reached its path-length limit while resolving {path}.",
        "locationUnreadable.summary": "Term At Target can't read this location",
        "locationUnreadable.message": "macOS denied access to {path}.",
        "locationUnreadable.permissions": "Check its permissions in Finder's Get Info window, or choose another item. If it's in a folder macOS protects, such as Desktop or Documents, also check the access Shortcuts has been given.",
        "destinationMissing.summary": "The destination can't be found",
        "destinationMissing.message": "The destination at {path} can't be found. Choose an existing folder and run Term At Target again.",
        "aliasTargetNotLocal.summary": "The alias target is not local",
        "aliasTargetNotLocal.message": "The Finder alias at {path} does not lead to a local filesystem URL.",
        "destinationGone.summary": "The destination isn't a folder",
        "destinationGone.message": "The destination at {path} isn't a folder.",
        "destinationChanged.summary": "The destination changed",
        "destinationChanged.message": "The folder at {path} changed while you were choosing. Run Term At Target again.",
        "destinationIdentityUnavailable.summary": "The destination can't be verified",
        "destinationIdentityUnavailable.message": "macOS didn't supply a file identity for the folder at {path}. Choose a folder on another volume.",
        "destinationNotEnterable.summary": "The destination folder can't be opened",
        "destinationNotEnterable.message": "Term At Target couldn't enter {path}. Check the folder's permissions and Shortcuts access in Files & Folders.",
        "launchUnconfirmed.summary": "The terminal window may still appear",
        "launchUnconfirmed.message": "Term At Target couldn't confirm the request to open {path} in {terminal}.",
        "launchUnconfirmed.deadline": "macOS hadn't confirmed the request to open {path} in {terminal} after {seconds} seconds.",
        "launchUnconfirmed.warning": "The window may still appear. Check before running Term At Target again.",
        "launchFailed.summary": "{terminal} couldn't open",
        "launchFailed.message": "macOS couldn't hand {path} to {terminal} ({domain} {code}). Check that {terminal} opens on its own. For a protected folder, check {terminal}'s access in Files & Folders.",
        "invalidAnswer.message": "The action received an answer it did not offer.",
        "unknownItemKind.message": "The selected item's type couldn't be determined at {path}.",
        "relativeResolutionPath.message": "Link resolution requires an absolute path. It received {path}.",
        "native.inspect.message": "macOS couldn't inspect {path}.",
        "native.readMetadata.message": "macOS couldn't read metadata for {path}.",
        "native.resolveAlias.message": "macOS couldn't resolve the alias target for {path}.",
        "native.readLink.message": "macOS couldn't read the symbolic link {path}.",
        "native.detail": "Details from macOS: {description} ({domain} {code}).",
        "native.noDetails": "macOS did not provide further details.",
        "preferencesUnavailable.message": "macOS couldn't open the preferences domain {domain}.",
        "missingFileType.message": "macOS omitted the filesystem item type for {path}.",
        "missingResourceValue.message": "macOS omitted a required resource value for {path}.",
        "tooManyAnswers.message": "This question has more answers than the dialog can show.",
        "duplicateLabels.message": "The settings list contains duplicate labels.",
        "shortcutsInput.message": "Shortcuts passed its input in a form this version does not recognise.",
        "start.ready": "Choose a folder to open in {terminal}.",
        "start.missing": "{terminal}, the terminal app in the settings, isn't installed.\n\nChoose another app in Settings, or install {terminal}.",
        "start.unverified": "Term At Target couldn't verify {terminal}, the app in the settings.\n\nChoose another app in Settings, or install the vendor's build.",
        "start.unrecognised": "A saved setting isn't recognised.\n\nOpen Settings to see which one, and change it.",
        "chooseFolder.prompt": "Choose a folder to open in {terminal}:",
        "folder.question": "Where should {terminal} open?\n\n{subject}: {name}\nIn: {parent}",
        "folder.folder": "Folder",
        "folder.package": "Package",
        "folder.via.alias": "This is where the selected Finder alias points.",
        "folder.via.symlink": "This is where the selected symbolic link points.",
        "link.alias": "Follow this Finder alias, or open {terminal} where it is?\n\nAlias: {name}\nIn: {parent}",
        "link.symlink": "Follow this symbolic link, or open {terminal} where it is?\n\nLink: {name}\nIn: {parent}",
        "link.alias.followOnly": "Follow this Finder alias to open {terminal}?\n\nAlias: {name}\nIn: {parent}",
        "link.symlink.followOnly": "Follow this symbolic link to open {terminal}?\n\nLink: {name}\nIn: {parent}",
        "question.unavailable": "“{action}” is unavailable.",
        "question.destination": "“{action}” opens {path}.",
        "group.question": "Open {terminal} at {path}, the folder containing the selected files?",
        "answer.settings.action": "Settings…",
        "answer.choose.action": "Choose Folder…",
        "answer.open.action": "Open Folder",
        "answer.inside.action": "Open Inside",
        "answer.inside.option": "Open inside",
        "answer.parent.action": "Open in Parent",
        "answer.parent.option": "Open in parent",
        "answer.stay.action": "Open Where It Is",
        "answer.stay.option": "Open where it is",
        "answer.follow.alias.action": "Follow Alias",
        "answer.follow.symlink.action": "Follow Link",
        "answer.follow.option": "Follow it",
        "answer.ask.option": "Ask each time",
        "settings.terminal.label": "Terminal app",
        "settings.terminal.prompt": "Open folders in:",
        "settings.folder.prompt": "When a folder is selected:",
        "settings.link.prompt": "When an alias or link is selected:",
        "failure.heading": "Term At Target couldn't finish",
        "settings.changeHint": "Run Term At Target with nothing selected to change its settings.",
        "settings.folder.label": "When a folder is selected",
        "settings.link.label": "When an alias or link is selected",
        "settings.row": "{label}: {value}",
        "settings.unrecognised": "{label}: not recognised ({value})",
        "settings.app.missing": "{label}: {value} (not installed)",
        "settings.app.unverified": "{label}: {value} (identity unverified)",
        "settings.app.verified": "{label}: {value} (verified)",
        "settings.appLocation": "Terminal app location: {path}",
        "clipboardUnavailable.message": "Term At Target couldn't copy diagnostics to the clipboard.",
        "saved.date": "a date, {value}",
        "saved.opaque": "a value that is not text"
    })
});

const PLACEHOLDER = /\{(?<name>[a-zA-Z][a-zA-Z0-9]*)\}/gu;

function render(locale, id, params = {}, catalog = CATALOG) {
    const source = catalog[locale]?.[id] ?? catalog[SOURCE_LOCALE][id];

    if (typeof source !== "string") {
        throw new RangeError(`Unknown message: ${id}`);
    }

    const used = new Set();
    const message = source.replaceAll(PLACEHOLDER, (match, name) => {
        if (!Object.hasOwn(params, name)) {
            throw new TypeError(`Missing parameter ${name} for message ${id}`);
        }

        used.add(name);
        return params[name];
    });

    if (used.size !== Object.keys(params).length) {
        throw new TypeError(`Unused parameter for message ${id}`);
    }

    return message;
}

module.exports = { SOURCE_LOCALE, CATALOG, render };
