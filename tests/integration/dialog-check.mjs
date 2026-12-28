import assert from "node:assert/strict";

export function checkDialogs(invoke) {
    // A timed question must refuse the missing answer. An alert simply closes.
    const shown = invoke("dialogs");
    assert.deepEqual(shown, {
        start: "invalidAnswer",
        folder: "invalidAnswer",
        link: "invalidAnswer",
        group: "invalidAnswer",
        alert: null
    }, "Standard Additions must show every declared question and the failure alert");

    console.log("PASS: Standard Additions displayed all four questions and the failure alert.");
    return shown;
}
