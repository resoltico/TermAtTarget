/* Terminal delivery uses AppKit and the action launches no executable
 * helper. This check flags literal paths to executable directories in
 * production source. It does not interpret dynamically assembled paths.
 */
const ABSOLUTE_EXECUTABLE =
    /"(?<path>\/(?:s?bin|usr\/s?bin|usr\/local\/bin|opt\/(?:homebrew|local)\/bin)\/[\w.-]+)"/gu;

export function executablePathsIn(content) {
    return [...new Set(
        [...String(content).matchAll(ABSOLUTE_EXECUTABLE)]
            .map((match) => match.groups.path)
    )].sort();
}

export function checkExecutables(relativePath, content) {
    // The rule is about what the shipped action runs. A test naming a path as
    // a fixture is asserting against it, not invoking it.
    if (!relativePath.startsWith("src/")) {
        return;
    }

    const named = executablePathsIn(content);

    if (named.length > 0) {
        throw new Error(
            `${relativePath}: names ${named.join(", ")} directly; the action uses AppKit and has no executable helper`
        );
    }
}
