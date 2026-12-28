"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const SCRIPT = path.resolve(__dirname, "../../tools/select-candidate.mjs");
const REPOSITORY = "resoltico/TermAtTarget";
const COMMIT = "24809ebee35f8dfcf54c9948265fc84a2a3e7967";
const RUN_ID = 468215;
const REPO_ID = 729143;
const UPLOAD_TIME = "2026-12-25T10:50:12Z";
const RUN = {
    id: RUN_ID, path: ".github/workflows/quality.yml", event: "push", "head_branch": "main", "head_sha": COMMIT,
    repository: { "full_name": REPOSITORY, id: REPO_ID }, "head_repository": { "full_name": REPOSITORY, id: REPO_ID },
    status: "completed", conclusion: "success", "run_attempt": 2
};

function artifact(name, id) {
    return {
        id, name, expired: false, digest: `sha256:${"6".repeat(64)}`, "created_at": UPLOAD_TIME,
        "workflow_run": { id: RUN_ID, "head_sha": COMMIT, "head_branch": "main", "repository_id": REPO_ID, "head_repository_id": REPO_ID }
    };
}

const SOURCE = artifact("source-candidate-attempt-1", 491);
const NATIVE = artifact("native-macos-evidence-attempt-2", 526);
const RECORDS = [SOURCE, NATIVE];

function producer(name, stepName) {
    return {
        name, "run_id": RUN_ID, "head_sha": COMMIT, "run_attempt": 2, status: "completed", conclusion: "success",
        steps: [{ name: stepName, status: "completed", conclusion: "success",
            "started_at": "2026-12-25T10:50:10Z", "completed_at": UPLOAD_TIME }]
    };
}

const BUILD = producer("source-quality", "Upload source candidate");
const QUALIFY = producer("macos-integration", "Upload native macOS evidence");
const JOBS = [BUILD, QUALIFY];

async function mockSelector(context) {
    const directory = await mkdtemp(path.join(tmpdir(), "tat-quality-candidate-"));
    context.after(() => rm(directory, { recursive: true, force: true }));
    await writeFile(path.join(directory, "gh"), `#!/bin/sh
case "$*" in
  'api repos/${REPOSITORY}/actions/runs/${RUN_ID}') printf '%s\\n' "$MOCK_RUN" ;;
  'api --paginate --slurp repos/${REPOSITORY}/actions/runs/${RUN_ID}/artifacts?per_page=100') printf '%s\\n' "$MOCK_ARTIFACTS" ;;
  'api --paginate --slurp repos/${REPOSITORY}/actions/runs/${RUN_ID}/jobs?filter=latest&per_page=100') printf '%s\\n' "$MOCK_JOBS" ;;
  *) printf 'Unexpected gh invocation\\n' >&2; exit 23 ;;
esac
`, { mode: 0o700 });

    return ({ id = String(RUN_ID), commit = COMMIT, run = RUN, records = RECORDS, jobs = JOBS } = {}) =>
        spawnSync(process.execPath, [SCRIPT, id], {
            env: {
                ...process.env, PATH: `${directory}${path.delimiter}${process.env.PATH}`,
                GITHUB_REPOSITORY: REPOSITORY, GITHUB_SHA: commit, MOCK_RUN: JSON.stringify(run),
                MOCK_ARTIFACTS: JSON.stringify(records.map((record) => ({ artifacts: [record] }))),
                MOCK_JOBS: JSON.stringify(jobs.map((job) => ({ jobs: [job] })))
            }, encoding: "utf8"
        });
}

test("a successful main check provides immutable IDs, even when the jobs finished in different attempts", async (context) => {
    const select = await mockSelector(context);
    const result = select({
        records: [NATIVE, artifact("portable-evidence", 419),
            artifact("native-macos-evidence-attempt-1", 417), { ...artifact("source-candidate-attempt-2", 521), expired: true }, SOURCE],
        jobs: [{ ...BUILD, "run_attempt": 1 }, QUALIFY]
    });

    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "source-id=491\nnative-id=526\n");
    const newerSource = select({ records: [...RECORDS, artifact("source-candidate-attempt-2", 521)] });

    assert.equal(newerSource.status, 0, newerSource.stderr);
    assert.equal(newerSource.stdout, "source-id=521\nnative-id=526\n");
});

const invalidRuns = [
    { id: 915 }, { repository: null }, { "head_repository": { "full_name": "another/fork", id: 938 } },
    { "head_branch": "codex/branch" }, { "head_sha": "a".repeat(40) }, { path: ".github/workflows/release.yml" },
    { event: "pull_request" }, { status: "in_progress" }, { conclusion: "cancelled" }, { "run_attempt": 0 }, { "run_attempt": "2" }
];

test("a retained candidate requires the same successful Quality run on main", async (context) => {
    const select = await mockSelector(context);
    for (const id of ["6?other", "9007199254740992"]) {
        assert.match(select({ id }).stderr, /numeric ID/u);
    }
    for (const details of invalidRuns) {
        assert.match(select({ run: { ...RUN, ...details } }).stderr, /successful Quality run on main/u, JSON.stringify(details));
    }
    assert.match(select({ commit: "abc" }).stderr, /successful Quality run on main/u);
});

function rejection(records, message) {
    return { records, message };
}

const MISPLACED = /no valid identity/u;
const AMBIGUOUS = /Unexpected or ambiguous retained artifact/u;
const MISSING = /No retained/u;
const rejectedArtifacts = [
    rejection([NATIVE], MISSING), rejection([SOURCE], MISSING), rejection([SOURCE, SOURCE, NATIVE], AMBIGUOUS),
    rejection([SOURCE, NATIVE, artifact("source-candidate-attempt-3", 740)], AMBIGUOUS),
    rejection([SOURCE, NATIVE, artifact("source-candidate-attempt-xyz", 740)], AMBIGUOUS),
    rejection([SOURCE, NATIVE, artifact("source-candidate-attempt-9007199254740992", 740)], AMBIGUOUS),
    rejection([{ ...SOURCE, "workflow_run": undefined }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, "workflow_run": { ...SOURCE.workflow_run, id: 7 } }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, "workflow_run": { ...SOURCE.workflow_run, "head_sha": "d".repeat(40) } }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, "workflow_run": { ...SOURCE.workflow_run, "head_branch": "other" } }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, "workflow_run": { ...SOURCE.workflow_run, "repository_id": 8 } }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, "workflow_run": { ...SOURCE.workflow_run, "head_repository_id": 8 } }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, id: "491" }, NATIVE], MISPLACED), rejection([{ ...SOURCE, id: 0 }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, digest: null }, NATIVE], MISPLACED),
    rejection([{ ...SOURCE, "created_at": "2026-12-25T10:50:00Z" }, NATIVE], /during its successful upload/u),
    rejection([{ ...SOURCE, "created_at": "2026-12-25T10:50:20Z" }, NATIVE], /during its successful upload/u),
    rejection([SOURCE, { ...artifact("native-macos-evidence-attempt-1", 516), expired: true }], MISSING)
];

test("missing, ambiguous and unrelated artifacts cannot qualify publication", async (context) => {
    const select = await mockSelector(context);
    for (const { records, message } of rejectedArtifacts) {
        const result = select({ records });

        assert.notEqual(result.status, 0, JSON.stringify(records));
        assert.match(result.stderr, message);
    }
});

const invalidProducers = [
    { "run_id": 88 }, { "head_sha": "d".repeat(40) }, { "run_attempt": "2" }, { "run_attempt": 0 }, { "run_attempt": 3 },
    { status: "queued" }, { conclusion: "cancelled" }
];

test("the latest producer records must show success for the selected run and commit", async (context) => {
    const select = await mockSelector(context);
    for (const changes of invalidProducers) {
        assert.match(select({ jobs: [{ ...BUILD, ...changes }, QUALIFY] }).stderr, /successful source-quality producer/u);
    }
    assert.match(select({ jobs: [BUILD, QUALIFY, QUALIFY] }).stderr, /successful macos-integration producer/u);
});

test("the current successful jobs must have completed the particular artifact uploads", async (context) => {
    const select = await mockSelector(context);
    const [step] = QUALIFY.steps;
    const uploads = [{ name: "Other step" }, { status: "queued" }, { conclusion: "failure" }];
    for (const changes of uploads) {
        const jobs = [BUILD, { ...QUALIFY, steps: [{ ...step, ...changes }] }];
        assert.match(select({ jobs }).stderr, /completed Upload native macOS evidence/u);
    }
    const jobs = [BUILD, { ...QUALIFY, steps: [{ ...step, "started_at": "2026-12-25T10:50:14Z" }] }];
    assert.match(select({ jobs }).stderr, /during its successful upload/u);
});
