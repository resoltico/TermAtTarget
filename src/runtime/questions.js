"use strict";

const { render } = require("../core/messages.js");
const { fault } = require("../core/outcomes.js");
const { questionText } = require("../core/questions.js");
const { answerLabel } = require("../core/vocabulary.js");
const { ask, chooseFolder } = require("./standard-additions.js");
const { interfaceText } = require("./interface-messages.js");

const MAX_ANSWERS = 2;

function askQuestion(app, locale, question, startTitle) {
    const { answers, usual } = question;

    if (answers.length > MAX_ANSWERS) {
        throw fault("tooManyAnswers", { question: question.id });
    }

    const labels = Object.fromEntries(answers.map((answer) => [answer, answerLabel(locale, answer, question.params.via)]));
    const alternative = answers.find((answer) => answer !== usual);
    const title = question.id === "start" ? startTitle : undefined;
    const button = ask(app, locale, questionText(question, locale), { other: labels[alternative], usual: labels[usual], title });

    return answers.find((answer) => labels[answer] === button);
}

function createQuestions(app, locale, build) {
    const title = build === undefined ? undefined : interfaceText(locale, "dialog.buildTitle", { build });

    return {
        ask: (question) => askQuestion(app, locale, question, title),
        chooseFolder: (terminal) => chooseFolder(app, render(locale, "chooseFolder.prompt", { terminal }))
    };
}

module.exports = { createQuestions };
