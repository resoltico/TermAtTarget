import { execFileSync } from "node:child_process";

const QUALITY_WORKFLOW = ".github/workflows/quality.yml";
const MAIN = "main";
const MAIN_EVENTS = ["push", "schedule", "workflow_dispatch"];
const POSITIVE_INTEGER = /^[1-9]\d*$/u;
const COMMIT = /^[\da-f]{40}$/u;
const ARCHIVE_DIGEST = /^sha256:[\da-f]{64}$/u;
const SOURCE = { prefix: "source-candidate-attempt-", job: "source-quality", upload: "Upload source candidate" };
const NATIVE = { prefix: "native-macos-evidence-attempt-", job: "macos-integration", upload: "Upload native macOS evidence" };
const API_TIMEOUT_MS = 60_000;
// GitHub reports upload and artifact timestamps independently, at second precision.
const CLOCK_MARGIN_MS = 2_000;

function runIdFrom(input) {
    const runId = Number(input);
    if (!POSITIVE_INTEGER.test(input) || !Number.isSafeInteger(runId)) {
        throw new Error("Provide the numeric ID of the successful Quality run on main.");
    }
    return runId;
}

function verifyRun(run, repository, commit, runId) {
    const sameRepository = run.repository?.full_name === repository && run.head_repository?.full_name === repository;
    const exactMainCommit = COMMIT.test(commit) && run.head_branch === MAIN && run.head_sha === commit;
    const completedQuality = run.path === QUALITY_WORKFLOW && MAIN_EVENTS.includes(run.event) &&
        run.status === "completed" && run.conclusion === "success";
    const validAttempt = Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0;

    if (run.id !== runId || !sameRepository || !exactMainCommit || !completedQuality || !validAttempt) {
        throw new Error("The candidate must be a successful Quality run on main for this exact release commit.");
    }
}

function verifyArtifact(artifact, run) {
    const owner = artifact.workflow_run;
    const sameRun = owner?.id === run.id && owner.head_sha === run.head_sha && owner.head_branch === MAIN;
    const sameRepository = owner?.repository_id === run.repository.id && owner.head_repository_id === run.head_repository.id;

    if (!sameRun || !sameRepository || !Number.isSafeInteger(artifact.id) || artifact.id <= 0 || !ARCHIVE_DIGEST.test(artifact.digest)) {
        throw new Error(`The retained ${artifact.name} artifact has no valid identity for this Quality run.`);
    }
}

function artifactsByAttempt(artifacts, prefix, run) {
    const matches = new Map();
    for (const artifact of artifacts.filter(({ name }) => name.startsWith(prefix))) {
        const suffix = artifact.name.slice(prefix.length);
        const attempt = Number(suffix);
        if (!POSITIVE_INTEGER.test(suffix) || !Number.isSafeInteger(attempt) || attempt > run.run_attempt || matches.has(attempt)) {
            throw new Error(`Unexpected or ambiguous retained artifact: ${artifact.name}.`);
        }
        matches.set(attempt, artifact);
    }
    return matches;
}

function successfulProducer(jobs, name, run) {
    const matches = jobs.filter((job) => job.name === name);
    const [job] = matches;
    if (matches.length !== 1 || job.run_id !== run.id || job.head_sha !== run.head_sha ||
        !Number.isSafeInteger(job.run_attempt) || job.run_attempt <= 0 || job.run_attempt > run.run_attempt ||
        job.status !== "completed" || job.conclusion !== "success") {
        throw new Error(`The selected Quality run lacks a successful ${name} producer.`);
    }
    return job;
}

function verifyUpload(job, name, artifact) {
    const matches = job.steps.filter((step) => step.name === name);
    const [step] = matches;
    if (matches.length !== 1 || step.status !== "completed" || step.conclusion !== "success") {
        throw new Error(`The successful Quality producer lacks a completed ${name} step.`);
    }

    // A rerun that keeps a prior job's result also keeps the original upload
    // timestamps. These identify the archive that survived that execution.
    const created = Date.parse(artifact.created_at);
    const start = Date.parse(step.started_at);
    const end = Date.parse(step.completed_at);
    if (!(start <= end && created >= start - CLOCK_MARGIN_MS && created <= end + CLOCK_MARGIN_MS)) {
        throw new Error(`The ${artifact.name} artifact was not created during its successful upload step.`);
    }
}

function latestArtifact({ artifacts, jobs }, { prefix, job, upload }, run) {
    const latest = [...artifactsByAttempt(artifacts, prefix, run)].reduce((best, [attempt, artifact]) =>
        attempt > best.attempt && artifact.expired === false ? { attempt, artifact } : best, { attempt: 0 });
    if (latest.artifact === undefined) {
        throw new Error(`No retained ${prefix} artifact is available. Run Quality again on the exact candidate commit.`);
    }
    verifyArtifact(latest.artifact, run);
    verifyUpload(successfulProducer(jobs, job, run), upload, latest.artifact);
    return latest.artifact.id;
}

function githubJson(...args) {
    return JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8", timeout: API_TIMEOUT_MS }));
}

function qualificationInputs(endpoint) {
    const artifacts = githubJson("--paginate", "--slurp", `${endpoint}/artifacts?per_page=100`).flatMap((page) => page.artifacts);
    const jobs = githubJson("--paginate", "--slurp", `${endpoint}/jobs?filter=latest&per_page=100`).flatMap((page) => page.jobs);
    return { artifacts, jobs };
}

const [, , candidateRunId] = process.argv;
const { GITHUB_REPOSITORY: repository, GITHUB_SHA: commit } = process.env;
const runId = runIdFrom(candidateRunId);
const endpoint = `repos/${repository}/actions/runs/${runId}`;
const run = githubJson(endpoint);
verifyRun(run, repository, commit, runId);
const inputs = qualificationInputs(endpoint);
const source = latestArtifact(inputs, SOURCE, run);
const native = latestArtifact(inputs, NATIVE, run);
process.stdout.write(`source-id=${source}\nnative-id=${native}\n`);
