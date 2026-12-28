/*
 * The disposable tree the native suite runs against, and the disk image whose
 * alias outlives it being mounted. Everything is made inside one temporary
 * folder, and nothing outside it is touched.
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile, symlink, chmod, rename, unlink } from "node:fs/promises";
import path from "node:path";

const HOSTILE = "odd ' \n$`;&\u{1F600}";
const INFO_PLIST = '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>' +
    "<key>CFBundleIdentifier</key><string>test.TermAtTarget</string>" +
    "<key>CFBundlePackageType</key><string>APPL</string></dict></plist>\n";
const PRIVATE_FOLDER = 0o700;
const UNSEARCHABLE_FOLDER = 0o600;
const SEARCH_ONLY_FOLDER = 0o100;
// Darwin's 1024-byte pathname buffer includes the terminating NUL.
const MAX_PATH_BYTES = 1023;
const PATH_COMPONENT_SPAN = 200;
const SEARCH_ONLY = "search-only";

function longDotParent(temp) {
    // The full path to the child fits, but adding either dot component does
    // not. The relative link itself is short enough to follow on Darwin.
    let remaining = MAX_PATH_BYTES - 1 - Buffer.byteLength(temp) - `/${SEARCH_ONLY}`.length;
    const components = [];
    while (remaining > PATH_COMPONENT_SPAN + 1) {
        components.push("d".repeat(PATH_COMPONENT_SPAN - 1));
        remaining -= PATH_COMPONENT_SPAN;
    }
    components.push("d".repeat(remaining - 1));

    return path.join(temp, ...components);
}

async function prepareLongDotLinks(temp) {
    const parent = longDotParent(temp);
    await mkdir(parent, { recursive: true });
    await mkdir(path.join(parent, SEARCH_ONLY), { mode: SEARCH_ONLY_FOLDER });
    await symlink(parent, path.join(temp, "long-parent"));
    await symlink(`${SEARCH_ONLY}/.`, path.join(parent, "dot"));
    await symlink(`${SEARCH_ONLY}/..`, path.join(parent, "up"));
}

async function prepareTraversalLimits(temp) {
    for (const length of [32, 33, 39]) {
        for (let hop = 0; hop < length; hop += 1) {
            const target = hop + 1 === length ? "folder" : `chain-${length}-${hop + 1}`;

            await symlink(target, path.join(temp, `chain-${length}-${hop}`));
        }
    }

    await symlink(".", path.join(temp, "step"));
    await symlink(path.join(temp, "folder"), path.join(temp, "last-absolute"));
    await symlink("folder", path.join(temp, "last-relative"));
    await symlink("cycle-b", path.join(temp, "cycle-a"));
    await symlink("cycle-a", path.join(temp, "cycle-b"));
    await prepareLongDotLinks(temp);
}

export async function prepareFixtures(temp) {
    for (const name of ["folder", "elsewhere/deep", "elsewhere/goal", "physical%20", "Demo.app/Contents", HOSTILE, "locked", SEARCH_ONLY]) {
        await mkdir(path.join(temp, name), { recursive: true });
    }

    for (const name of ["file.txt", "second.txt", "doomed.txt", "alias-cycle-a", "alias-cycle-b", "folder/child.txt", "folder/second.txt", "physical%20/child.txt", "locked/child.txt", `${HOSTILE}/item.txt`]) {
        await writeFile(path.join(temp, name), "fixture\n");
    }

    await writeFile(path.join(temp, "Demo.app/Contents/Info.plist"), INFO_PLIST);

    for (const [target, name] of [["folder", "relative-link"], ["missing", "broken-link"], ["cycle", "cycle"],
        ["physical%20", "lexical%2F"], ["elsewhere/deep", "shortcut"], ["shortcut/../goal", "ordered-link"],
        ["locked/.", "locked-dot"], ["locked/../folder", "locked-up"],
        [`${SEARCH_ONLY}/.`, "search-only-dot"], [`${SEARCH_ONLY}/../folder`, "search-only-up"]]) {
        await symlink(target, path.join(temp, name));
    }

    await prepareTraversalLimits(temp);

    // Apply the restrictive permissions after preparing the fixture contents.
    for (const [folder, mode] of [["locked", UNSEARCHABLE_FOLDER], [SEARCH_ONLY, SEARCH_ONLY_FOLDER]]) {
        await chmod(path.join(temp, folder), mode);
    }
}

export async function prepareChangedAliases(temp, makeAlias) {
    const original = path.join(temp, "bookmark-original");
    const link = path.join(temp, "bookmark-link");

    await mkdir(original);
    makeAlias(original, path.join(temp, "alias-to-moved-folder"));
    await rename(original, path.join(temp, "bookmark-moved"));

    await symlink("folder", link);
    makeAlias(link, path.join(temp, "alias-to-recreated-link"));
    await unlink(link);
    await symlink("elsewhere", link);
}

export async function prepareUnreadableAlias(temp, makeAlias) {
    const unreadable = path.join(temp, "unreadable-alias");

    makeAlias(path.join(temp, "folder"), unreadable);
    await chmod(unreadable, 0);
}

// So the tree can be removed even when the suite could not finish setting up.
export async function releaseFixtures(temp) {
    for (const folder of [path.join(temp, "locked"), path.join(temp, SEARCH_ONLY), path.join(longDotParent(temp), SEARCH_ONLY)]) {
        await chmod(folder, PRIVATE_FOLDER).catch(() => undefined);
    }
}

function hdiutil(...args) {
    return execFileSync("/usr/bin/hdiutil", args, { encoding: "utf8" });
}

export function isAttached(image) {
    return hdiutil("info").includes(image);
}

/*
 * An alias to a folder on a disk image that is then ejected. Resolving it
 * without mounting must fail rather than mount the image again or ask.
 */
export async function aliasToEjectedVolume(temp, makeAlias) {
    const image = path.join(temp, "volume.dmg");
    const mountpoint = path.join(temp, "mounted");

    hdiutil("create", "-quiet", "-size", "4m", "-fs", "APFS", "-volname", "TermAtTargetTest", image);
    await mkdir(mountpoint);
    hdiutil("attach", "-quiet", "-nobrowse", "-noverify", "-mountpoint", mountpoint, image);

    try {
        await mkdir(path.join(mountpoint, "inner"));
        makeAlias(path.join(mountpoint, "inner"), path.join(temp, "volume-alias"));
    } finally {
        hdiutil("detach", "-quiet", mountpoint);
    }

    return image;
}
