"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { failureReport, reportView } = require("../../../src/core/failure-report.js");
const { refuse } = require("../../../src/core/outcomes.js");

test("missing targets name the item and give exactly one applicable remedy", () => {
    const path = "/link";
    const native = { operation: "inspect", path, domain: "TestDomain", code: 260, description: "Missing" };
    const rerun = "Run Term At Target again and choose Open Where It Is to open the folder containing the selected item.";
    const settings = "To open the folder containing the selected item instead, run Term At Target with nothing selected and set “When an alias or link is selected” to Open where it is.";

    for (const [kind, heading, body, fix] of [
        ["linkTargetMissing", "The link target is missing", "The link at /\u{2068}link\u{2069} has a missing target.", "Fix the link or select another item."],
        ["aliasTargetMissing", "The alias's original can't be found", "The Finder alias at /\u{2068}link\u{2069} points to an original that can't be found.", "Fix the alias or select another item."]
    ]) {
        for (const [remedy, sentence] of [["rerunStay", rerun], ["settingsStay", settings], ["none", fix]]) {
            assert.deepEqual(failureReport("en", refuse(kind, { path, native, remedy })),
                { heading, message: `${body} ${sentence}` });
        }
    }
});


test("an undeclared missing-target remedy fails visibly", () => {
    const path = "/link";
    const native = { operation: "inspect", path, domain: "TestDomain", code: 260, description: "Missing" };
    const refusal = refuse("linkTargetMissing", { path, native, remedy: "unknown" });

    assert.throws(() => failureReport("en", refusal), { name: "RangeError", message: "Unknown missing target remedy: unknown" });
});

test("the report view renders Follow with the kind of item being followed", () => {
    const { answer } = reportView("en");

    assert.equal(answer("follow", "alias"), "Follow Alias");
    assert.equal(answer("follow", "symlink"), "Follow Link");
});
