// Stable native case IDs and their diagnostics. This module has no runtime dependencies.
const textualSuffixes = Object.freeze(["/%ZZ", "/%2f", "/%2F", "/%FF"]);
const nativeSuffixes = Object.freeze(textualSuffixes.slice(1));

export const NATIVE_FIXTURES = Object.freeze({
    textualSuffixes,
    nativeSuffixes,
    labels: Object.freeze({
        "foundation-directory-classification": "Foundation directory classification",
        "foundation-file-classification": "Foundation file classification",
        "finder-alias-classification": "Finder alias classification",
        "broken-alias-classification-without-target-resolution": "broken alias classification without target resolution",
        "lstat-like-symlink-classification": "lstat-like symlink classification",
        "package-metadata-asked-on-its-own": "package metadata, asked on its own",
        "package-metadata-failure-reaches-the-core": "package metadata failure reaches the core",
        "path-preserves-alias-pathname": "Path preserves alias pathname",
        "nsstring-input": "NSString input",
        "a-file-reference-url-fixture-is-one": "a file-reference URL fixture is one",
        "a-file-reference-url-reads-as-its-path": "a file-reference URL reads as its path",
        "relative-link-content-preserved": "relative link content preserved",
        "alias-target-resolution": "alias target resolution",
        "alias-resolves-one-hop": "a Finder alias to a Finder alias resolves one hop",
        "alias-to-symlink-resolves-one-hop": "a Finder alias to a symlink returns the symlink",
        "real-alias-cycle-fixture": "both real Finder aliases return the other alias as their next hop",
        "broken-target-reported-as-an-error": "broken target reported as an error",
        "missing-item-classified-from-the-native-domain-and-code": "missing item classified from the native domain and code",
        "permission-denial-stays-distinct-from-a-missing-item": "permission denial stays distinct from a missing item",
        "non-directory-launch-destination-rejected": "non-directory launch destination rejected",
        "a-folder-that-cannot-be-entered-is-refused": "a folder that cannot be entered is refused",
        "an-alias-to-an-ejected-volume-is-refused-not-remounted": "an alias to an ejected volume is refused, not remounted",
        "a-chosen-folder-opens-inside-it-whatever-folders-are-set-to": "a chosen folder opens inside it, whatever folders are set to",
        "native-path-file-input": "native Path file input",
        "native-path-folder-parent": "native Path folder parent",
        "native-nsurl-file-input": "native NSURL file input",
        "native-file-reference-nsurl-input": "native file-reference NSURL input",
        "a-url-for-a-link-to-a-folder-slash-and-all": "a URL for a link to a folder, slash and all",
        "alias-followed-to-a-directory": "alias followed to a directory",
        "alias-followed-to-a-file-s-folder": "alias followed to a file\u2019s folder",
        "alias-follows-a-moved-folder": "a stale bookmark follows its renamed folder",
        "alias-follows-a-recreated-symlink": "a stale bookmark follows the recreated symlink to its replacement target",
        "unreadable-alias-stay-opens-the-parent": "staying at an unreadable alias opens its containing folder",
        "overlong-component-is-refused": "an overlong path component is refused",
        "followed-overlong-target-is-named": "the path-length alert names the overlong target of a followed link",
        "overlong-symlink-prefix-names-the-operand": "the path-length alert names the short path supplied through a symlink prefix",
        "unreadable-alias-bookmark-code-is-classified": "Cocoa 513 while reading the alias bookmark is a permission denial",
        "unreadable-alias-follow-explains-read-denial": "following an unreadable alias refuses before launch with read guidance",
        "broken-alias-opens-where-it-is": "broken alias opens where it is",
        "broken-symlink-own-location": "broken symlink own location",
        "relative-symlink-followed": "relative symlink followed",
        "file-parent-symlink-hands-off-the-physical-folder": "a file through a symlink opens its physical containing folder",
        "symlink-goal-native-traversal-order": "symlink/../goal native traversal order",
        "hostile-unicode-newline-path-stays-exact": "hostile Unicode/newline path stays exact",
        "file-url-decoded-once-before-physical-handoff": "a file URL is decoded once before physical handoff",
        "root-opens-without-a-folder-question": "root opens without a folder question",
        "a-slashed-link-to-a-folder-still-opens-where-the-link-sits": "a slashed link to a folder still opens where the link sits",
        "a-file-reference-url-written-as-text-opens-where-it-refers": "a file-reference URL written as text opens where it refers",
        "sibling-files-confirm-one-handoff": "files with a shared containing folder confirm once and hand off once",
        "mixed-file-folder-selection-is-refused": "a group of a file and a folder is refused",
        "different-parent-files-are-refused": "files in different containing folders are refused",
        "encoded-dot-component-refused-before-filesystem-traversal": "encoded dot component refused before filesystem traversal",
        "a-path-ending-in-cannot-name-a-file": "a path ending in / cannot name a file",
        "32-link-chain-opens": "a 32-hop chain reaches the folder",
        "32-mixed-absolute-opens": "a 31-hop prefix and an absolute last link open",
        "32-mixed-relative-opens": "a 31-hop prefix and a relative last link open",
        "33-mixed-absolute-is-refused": "the absolute last link exceeds a spent prefix budget",
        "33-mixed-relative-is-refused": "the relative last link exceeds a spent prefix budget",
        "mixed-stay-hands-off-physical-parent": "staying hands off the physical parent without reading the final link",
        "33-link-chain-is-refused": "a 33-hop chain exceeds the traversal limit",
        "39-link-component-is-refused": "native ELOOP in a component reaches the link-limit refusal",
        "symlink-cycle-names-the-selection": "a two-link symlink cycle names the selected link",
        "32-alias-hops-open": "32 Finder alias hops reach the folder",
        "33-alias-hops-are-refused": "33 Finder alias hops exceed the traversal budget",
        "one-symlink-and-31-aliases-open": "one prefix symlink and 31 Finder aliases reach the folder",
        "one-symlink-and-32-aliases-are-refused": "one prefix symlink and 32 Finder aliases exceed the traversal budget",
        "31-symlinks-and-one-alias-open": "31 prefix symlinks and one Finder alias reach the folder",
        "31-symlinks-and-two-aliases-are-refused": "31 prefix symlinks and two Finder aliases exceed the traversal budget",
        "alias-and-symlink-open": "following an alias and then a symlink reaches the folder",
        "real-alias-cycle-stay-opens-the-parent": "staying at a cyclic alias opens its containing folder",
        "alias-cycle-exhausts-the-budget": "a real Finder alias cycle exhausts the traversal budget",
        "unsearchable-parent-is-refused": "a native denial below an unsearchable parent becomes an access refusal",
        "symlink-cycle-rejected-at-the-traversal-limit": "symlink cycle rejected at the traversal limit",
        "a-slashed-link-to-a-file-is-refused": "a slashed link to a file is refused",
        "a-slashed-link-to-a-finder-alias-is-refused": "a slashed link to a Finder alias is refused",
        "an-unrecognised-saved-setting-is-refused": "an unrecognised saved setting is refused",
        "missing-selection-has-contextual-recovery": "missing selection has contextual recovery",
        "followed-dangling-link-has-contextual-recovery": "followed dangling link has contextual recovery",
        "folder-renamed-while-choosing-is-a-missing-destination": "folder renamed while choosing is a missing destination",
        "same-name-replacement-is-refused": "a different directory at the same path is refused",
        "failed-planning-does-not-launch": "failed planning does not launch",
        ...Object.fromEntries(textualSuffixes.map((suffix) => [`textual-reference:${suffix}`, `Invalid textual reference ${suffix}`])),
        ...Object.fromEntries(nativeSuffixes.map((suffix) => [`native-reference:${suffix}`, `Invalid native reference ${suffix}`]))
    })
});

export const HEADLESS_CASE_IDS = Object.freeze(Object.keys(NATIVE_FIXTURES.labels));

export function completeHeadlessCases(ids, count) {
    if (!Array.isArray(ids) || count !== HEADLESS_CASE_IDS.length || ids.length !== count) {
        return false;
    }

    const found = new Set(ids);
    return HEADLESS_CASE_IDS.every((id) => found.has(id));
}
