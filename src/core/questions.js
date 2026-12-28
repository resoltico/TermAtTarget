"use strict";

const { presentLocation, presentPath } = require("./present.js");
const { refusalBody } = require("./failure-report.js");
const { fault } = require("./outcomes.js");
const { render } = require("./messages.js");
const { FOLDER, LINK, START, SETUP, answerLabel } = require("./vocabulary.js");

function startQuestion(terminal, reason) {
    const ready = reason === SETUP.READY;

    return {
        id: "start", params: { terminal, reason },
        answers: ready ? [START.SETTINGS, START.CHOOSE] : [START.SETTINGS],
        usual: ready ? START.CHOOSE : START.SETTINGS
    };
}

function subjectOf(files, path) {
    try {
        return files.isPackage(path) ? "package" : "folder";
    } catch {
        // This optional metadata affects wording only.
        return "folder";
    }
}

function folderQuestion(path, via, terminal, files) {
    return {
        id: "folder",
        params: { terminal, via, subject: subjectOf(files, path), ...presentLocation(path, files.home()) },
        answers: [FOLDER.PARENT, FOLDER.INSIDE],
        usual: FOLDER.INSIDE
    };
}

function linkQuestion(path, via, terminal, files) {
    return {
        id: "link",
        params: { terminal, via, ...presentLocation(path, files.home()) },
        answers: [LINK.STAY, LINK.FOLLOW],
        usual: LINK.FOLLOW
    };
}

function groupQuestion(path, terminal) {
    return {
        id: "group",
        params: { terminal, path: presentPath(path) },
        answers: ["open"],
        usual: "open"
    };
}

const TEXT = {
    start(locale, { reason, terminal }) {
        return render(locale, `start.${reason}`, reason === SETUP.UNRECOGNISED ? {} : { terminal });
    },
    folder(locale, { terminal, name, parent, subject, via }) {
        const prompt = render(locale, "folder.question", {
            terminal, name, parent, subject: render(locale, `folder.${subject}`)
        });

        return via === null ? prompt : `${prompt}\n${render(locale, `folder.via.${via}`)}`;
    },
    link(locale, { terminal, name, parent, via }, omission) {
        const id = omission ? `link.${via}.followOnly` : `link.${via}`;

        return render(locale, id, { terminal, name, parent });
    },
    group(locale, params) {
        return render(locale, "group.question", params);
    }
};

function askAnswer(question, ask) {
    const answer = ask(question);

    if (!question.answers.includes(answer)) {
        throw fault("invalidAnswer", { question: question.id });
    }

    return answer;
}

function questionText(question, locale) {
    const { omission, previews = [] } = question;
    const paragraphs = [TEXT[question.id](locale, question.params, omission)];
    for (const { answer, path } of previews) {
        paragraphs.push(render(locale, "question.destination", {
            action: answerLabel(locale, answer, question.params.via), path: presentPath(path)
        }));
    }

    if (omission === undefined) {
        return paragraphs.join("\n\n");
    }

    const note = render(locale, "question.unavailable", {
        action: answerLabel(locale, omission.answer, question.params.via)
    });

    paragraphs.push(`${note} ${refusalBody(locale, omission.failure)}`);
    return paragraphs.join("\n\n");
}

module.exports = { startQuestion, folderQuestion, linkQuestion, groupQuestion, askAnswer, questionText };
