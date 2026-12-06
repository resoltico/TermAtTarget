"use strict";

const { failureReport } = require("../core/failure-report.js");
const { alert } = require("./standard-additions.js");

function createFailureReport(app, locale) {
    return (error) => {
        const { heading, message } = failureReport(locale, error);
        alert(app, locale, heading, message);
    };
}

module.exports = { createFailureReport };
