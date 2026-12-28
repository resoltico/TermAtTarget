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

async function prepareLinkLimits(temp) {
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
}

export async function prepareFixtures(temp) {
    for (const name of ["folder", "elsewhere/deep", "elsewhere/goal", "physical%20", "Demo.app/Contents", HOSTILE, "locked"]) {
        await mkdir(path.join(temp, name), { recursive: true });
    }

    for (const name of ["file.txt", "doomed.txt", "alias-cycle-a", "alias-cycle-b", "folder/child.txt", "folder/second.txt", "physical%20/child.txt", "locked/child.txt", `${HOSTILE}/item.txt`]) {
        await writeFile(path.join(temp, name), "fixture\n");
    }

    await writeFile(path.join(temp, "Demo.app/Contents/Info.plist"), INFO_PLIST);

    for (const [target, name] of [["folder", "relative-link"], ["missing", "broken-link"], ["cycle", "cycle"],
        ["physical%20", "lexical%2F"], ["elsewhere/deep", "shortcut"], ["shortcut/../goal", "ordered-link"]]) {
        await symlink(target, path.join(temp, name));
    }

    await prepareLinkLimits(temp);

    // A folder that exists and cannot be entered: no search permission.
    await chmod(path.join(temp, "locked"), UNSEARCHABLE_FOLDER);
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

// So the tree can be removed: an unsearchable folder cannot be emptied.
export async function releaseFixtures(temp) {
    await chmod(path.join(temp, "locked"), PRIVATE_FOLDER).catch(() => undefined);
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
