import { parse } from "acorn";
import { staticString, syntaxEntries } from "../javascript.mjs";

/* Terminal delivery uses AppKit and the action launches no executable
 * helper. This check flags literal paths to executable directories in
 * production source. It does not interpret dynamically assembled paths.
 */
const ABSOLUTE_EXECUTABLE =
    /^\/(?:s?bin|usr\/s?bin|usr\/local\/bin|opt\/(?:homebrew|local)\/bin)\/[^/]+$/u;

export function executablePathsIn(content) {
    const syntax = parse(content, { ecmaVersion: "latest", sourceType: "commonjs" });
    const literals = [...syntaxEntries(syntax)].map(({ node }) => staticString(node));

    return [...new Set(literals.filter((value) => value !== null && ABSOLUTE_EXECUTABLE.test(value)))].sort();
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
