"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { ESLint } = require("eslint");

const eslint = new ESLint();

async function messagesFor(filePath, text) {
    const [result] = await eslint.lintText(text, { filePath });

    return result.messages;
}

test("all discovered JavaScript receives an ESLint config, excluding generated directories", async () => {
    const { lintableFiles } = await import("../../tools/lint/discovery.mjs");
    const files = await lintableFiles();
    const ignored = await Promise.all(files.map((file) => eslint.isPathIgnored(file)));

    assert.deepEqual(files.filter((file, index) => ignored[index]), []);
    assert.equal(await eslint.isPathIgnored("artifacts/example.mjs"), true);
});

test("inline changes cannot disable rules, and the script treats warnings as failures", async () => {
    const { scripts } = require("../../package.json");
    const messages = await messagesFor("src/core/example.js", '"use strict";\n/* eslint-disable no-undef */\nmissing();\n');

    assert.ok(messages.some((entry) => entry.ruleId === "no-undef"));
    assert.ok(messages.some((entry) => entry.message.includes("noInlineConfig")));
    assert.match(scripts["lint:js"], /--max-warnings 0/u);
});

test("Node globals in the bundled source and missing names in native JXA are rejected", async () => {
    const text = '"use strict";\nprocess.cwd();\n__dirname.toString();\n';

    const files = ["src/core/example.js", "src/runtime/example.js"];
    const results = await Promise.all(files.map((file) => messagesFor(file, text)));

    results.forEach((messages, index) => {
        assert.equal(messages.filter(({ ruleId }) => ruleId === "no-undef").length, 2, files[index]);
    });
    const jxa = await messagesFor("tests/integration/native-body.jxa", "function run() { return misspeltNativeMode(); }\n");

    assert.ok(jxa.some(({ ruleId }) => ruleId === "no-undef"));
});

test("bit-mask permission is confined to the Foundation link adapter", async () => {
    const text = '"use strict";\nmodule.exports = (left, right) => left | right;\n';
    const normal = await messagesFor("src/runtime/example.js", text);
    const links = await messagesFor("src/runtime/links.js", text);

    assert.ok(normal.some(({ ruleId }) => ruleId === "no-bitwise"));
    assert.ok(links.every(({ ruleId }) => ruleId !== "no-bitwise"));
});
