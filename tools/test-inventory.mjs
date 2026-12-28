import { parse } from "acorn";
import { staticString, syntaxEntries } from "./javascript.mjs";
import { filesBelow, read, root } from "./repository.mjs";

const TEST_FILE = /\.test\.[cm]?js$/u;
const PROPERTY_FILE = /-properties\.test\.[cm]?js$/u;
const GENERATED_UNICODE = "src/core/unicode-tables.js";

function requireFiles(files, label) {
    if (files.length === 0) {
        throw new Error(`No ${label} found.`);
    }

    return files;
}

function importsFastCheck({ node }) {
    if (node.type === "ImportDeclaration" || node.type === "ImportExpression") {
        return staticString(node.source) === "fast-check";
    }

    return node.type === "CallExpression" && node.callee.type === "Identifier" &&
        node.callee.name === "require" && node.arguments.length === 1 && staticString(node.arguments[0]) === "fast-check";
}

async function checkFuzzPlacement(file, base) {
    const ast = parse(await read(file, base), { ecmaVersion: "latest", sourceType: file.endsWith(".mjs") ? "module" : "commonjs" });

    if (Iterator.from(syntaxEntries(ast)).some(importsFastCheck)) {
        throw new Error(`Fast-check tests belong in tests/unit with the -properties.test suffix: ${file}`);
    }
}

export async function testInventory(base = root) {
    const files = (await filesBelow("tests", base)).filter((file) => TEST_FILE.test(file));
    const unit = files.filter((file) => file.startsWith("tests/unit/"));
    const repository = files.filter((file) => file.startsWith("tests/repo/"));
    const fuzz = unit.filter((file) => PROPERTY_FILE.test(file));
    const misplaced = files.find((file) => !file.startsWith("tests/unit/") && !file.startsWith("tests/repo/"));

    if (misplaced !== undefined) {
        throw new Error(`Portable test is outside tests/unit or tests/repo: ${misplaced}`);
    }

    const fuzzFiles = new Set(fuzz);
    await Promise.all(files.filter((file) => !fuzzFiles.has(file)).map((file) => checkFuzzPlacement(file, base)));

    return { unit, repository, fuzz };
}

export function selectTests(inventory, suite) {
    if (suite === "all" || suite === "coverage") {
        return [
            ...requireFiles(inventory.unit, "unit test files"),
            ...requireFiles(inventory.repository, "repository test files")
        ];
    }

    return requireFiles(inventory[suite], `${suite} test files`);
}

export async function coveredSourceFiles(base = root) {
    return requireFiles((await filesBelow("src", base)).filter((file) => file.endsWith(".js")), "shipped JavaScript files");
}

export async function mutationTargets(base = root) {
    // The generator reproduces the Unicode table exactly from its vendored inputs.
    return requireFiles((await coveredSourceFiles(base)).filter((file) => file !== GENERATED_UNICODE), "mutation targets");
}
