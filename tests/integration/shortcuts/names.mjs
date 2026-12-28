import { userInfo } from "node:os";
import path from "node:path";

// The harness shortcuts, by the names the suite runs them under.
export const HARNESS = Object.freeze({
    selection: "Term At Target QA (Selection)",
    input: "Term At Target QA (Input)"
});

// Where the suite writes the artifact under test, and the loader reads it.
export const HARNESS_DIRECTORY = path.join(userInfo().homedir, "Library/Caches/TermAtTarget-QA/active");
