import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { root } from "../repository.mjs";

const WORKFLOW_ROOT = ".github/workflows";
const WORKFLOW_EXTENSION = /\.ya?ml$/u;

/*
 * An empty result means the workflows moved or the glob broke, which would
 * otherwise read as "everything passed".
 */
export function assertWorkflowsFound(files) {
    if (files.length === 0) {
        throw new Error("no workflows found; the gate expects .github/workflows");
    }
}

export function isWorkflow(name) {
    return WORKFLOW_EXTENSION.test(name);
}

/*
 * Filtered so nothing but a workflow is handed to actionlint, and sorted so
 * the gate reports the same order every run.
 */
export function selectWorkflows(entries) {
    return entries.filter(isWorkflow).sort();
}

/*
 * Every action must be pinned to a commit, not to a tag or a branch.
 *
 * A tag is a moveable label: whoever controls the action repository can point
 * v4 at different code tomorrow, and the workflow would run it with whatever
 * permissions the job holds. Dependabot rewrites these pins together with
 * their version comments, so pinning costs nothing to maintain — but nothing
 * enforced it, and a single unpinned line would have gone unnoticed.
 */
const COMMIT_PINNED = /@[\da-f]{40}$/u;

function jobsFrom(workflow) {
    const jobs = workflow?.jobs;

    if (!jobs || typeof jobs !== "object" || Array.isArray(jobs) || Object.keys(jobs).length === 0) {
        throw new Error("A workflow must declare at least one job.");
    }

    return jobs;
}

function assertPinnedJobs(file, jobs) {
    const loose = Object.values(jobs)
        .flatMap((job) => [job, ...(job.steps ?? [])])
        .filter((entry) => Object.hasOwn(entry, "uses"))
        .map((entry) => entry.uses)
        // A local action is part of this repository and moves with it.
        .filter((action) => !action.startsWith("./"))
        .filter((action) => !COMMIT_PINNED.test(action));

    if (loose.length > 0) {
        throw new Error(
            `${file}: actions must be pinned to a commit SHA, not a tag: ${loose.join(", ")}`
        );
    }
}

export function assertPinned(file, text) {
    assertPinnedJobs(file, jobsFrom(parse(text)));
}

const TAG_VARIABLE = "TERM_AT_TARGET_RELEASE_TAG";
const TAG_FROM_INPUT = /^\$\{\{[ \t]*inputs\.release_tag[ \t]*\}\}$/u;

function checkReleaseIdentity(workflow, jobs) {
    if (!TAG_FROM_INPUT.test(workflow.env?.[TAG_VARIABLE])) {
        throw new Error(`release.yml must set ${TAG_VARIABLE} from inputs.release_tag at workflow scope.`);
    }

    for (const [name, job] of Object.entries(jobs)) {
        const overridesTag = [job, ...(job.steps ?? [])].some(({ env }) => Object.hasOwn(env ?? {}, TAG_VARIABLE));

        if (overridesTag) {
            throw new Error(`release.yml: ${name} must inherit ${TAG_VARIABLE} from the workflow.`);
        }
    }
}

export function assertReleaseIdentity(text) {
    const workflow = parse(text);

    checkReleaseIdentity(workflow, jobsFrom(workflow));
}

async function workflowFiles() {
    return selectWorkflows(await readdir(path.join(root, WORKFLOW_ROOT)));
}

export function probeActionlint(exec = execFileSync) {
    exec("actionlint", ["--version"], { stdio: "ignore" });
}

export function hasActionlint(probe = probeActionlint) {
    try {
        probe();

        return true;
    } catch {
        return false;
    }
}

/*
 * Workflows live in one place. Both policy checks consume parsed YAML.
 */
export function readWorkflow(file, read = readFile) {
    return read(path.join(root, WORKFLOW_ROOT, file), "utf8");
}

export function runActionlint(files, exec = execFileSync) {
    exec("actionlint", files, { stdio: "inherit" });
}

function withoutActionlint(count, required) {
    if (required) {
        throw new Error("actionlint is required for the hosted portable gate.");
    }

    return `${count} workflows (actionlint not installed, skipped)`;
}

async function checkWorkflow(file, read) {
    const workflow = parse(await read(file));
    const jobs = jobsFrom(workflow);

    assertPinnedJobs(file, jobs);
    if (file === "release.yml") {
        checkReleaseIdentity(workflow, jobs);
    }
}

export async function checkWorkflows(options = {}) {
    // The probe is a parameter so that the decision to run actionlint can
    // be tested, not only the two answers it leads to.
    const available = options.available ?? hasActionlint(options.probe);
    const found = options.files ?? await workflowFiles();
    const run = options.run ?? runActionlint;

    assertWorkflowsFound(found);

    await Promise.all(found.map((file) => checkWorkflow(file, options.read ?? readWorkflow)));

    if (!available) {
        return withoutActionlint(found.length, options.required);
    }

    // A non-zero exit throws, which fails the gate. Injected like the probe,
    // so both outcomes can be exercised on a machine without actionlint.
    run(found.map((file) => path.join(root, WORKFLOW_ROOT, file)));

    return `${found.length} workflows, actionlint passed`;
}
