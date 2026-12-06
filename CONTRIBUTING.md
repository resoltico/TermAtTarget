# Contributing

## Build from a checkout

Use Git, the Node version in `.node-version`, and the npm version declared by
`packageManager` in `package.json`. From the checkout, install dependencies
with the declared npm version and build the script.

```sh
npx -y npm@12.2.3 ci --ignore-scripts
npm run build
```

Find the paste-ready script and its SHA-256 manifest in `dist`.
[Installation guide](INSTALL.txt)

## Run checks

Run `npm run quality` for portable lint, coverage and mutation tests. Install
actionlint to include its workflow checks locally. On macOS, use
`brew install actionlint`. The hosted jobs require the checksum-pinned
tool. [Quality gates](QA.md#portable-gate)

Run the native suite on a Mac that can run the pinned Node binary.

```sh
npm run test:integration:macos
```

Use `--dialogs`, `--terminal` or `--shortcuts` to exercise the relevant
interactive paths. [Native scope and setup](QA.md#native-macos-suite)

- Put isolated tests with supplied inputs in `tests/unit/` and tests of
  repository contents in `tests/repo/`. Mutation testing runs the isolated
  tests against altered source.
- Investigate survivors in the mutation report and add a test or remove
  redundant code. Review timeouts and runtime errors separately from the score.
- Record shared ESLint exceptions in `tools/eslint/rules.mjs` and file-specific
  exceptions in `eslint.config.mjs`. Inline rule changes fail the gate.
- Review native calls when changing how the action accesses the filesystem or
  preferences. [Data boundaries](SECURITY.md)

Run `npm run test:fuzz` for 1,000 draws per property with a fresh seed.
Scheduled and manually dispatched Quality runs do this too. Fast-check reports
the seed and replay path for a failure. Replay one property by setting
`TERM_AT_TARGET_FUZZ_SEED` and `TERM_AT_TARGET_FUZZ_PATH` to those values,
then select that property by name and file. For example:

```sh
TERM_AT_TARGET_FUZZ_SEED=123 TERM_AT_TARGET_FUZZ_PATH=0:1 \
  node --require ./tests/fuzz.cjs --test \
  --test-name-pattern='a URL whose host is localhost' tests/unit/core/paths-properties.test.cjs
```

Use the reported seed without a path to repeat a full fuzz campaign with
the same input sequence.
Use `npm run test:mutation -- --mutate src/core/writing.js` for a focused
mutation run. The full gate checks the current run's outcomes directly.
Stryker's score includes timeouts. The gate reports those separately from
test kills. Repository tests exhaustively compare the joining and virama
tables against their vendored Unicode data. Mutation testing uses focused
Unicode lookup tests.

## Source layout

The Shortcuts adapter counts items before reading the single selection. The
portable core decides what to open. `src/core/paths.js` takes path text
at the input boundary and preserves the directory requirement of a trailing
slash. `src/core/resolve.js` validates the physical directory through filesystem
facts supplied by the runtime. The launch port takes the terminal and path
as one request. `src/core/outcome-definitions.js` declares refusals, faults
and their report composition and remedies. `src/core/messages.js` supplies
English wording with named parameters. Its renderer takes an explicit locale
and falls back to English. `src/core/questions.js` declares each question and
its offered answers. `src/core/settings.js` declares stored values and which
ones require an installed app.

The runtime implements Foundation access, preferences, terminal launching
and Standard Additions dialogs. `src/runtime/shortcuts-input.js` owns the
Shortcuts input envelope. The host converts Shortcuts items and folder chooser
results to path text before calling the workflow. The process supervisor
reports native failures through the Objective-C bridge. `src/runtime/entry.js`
exports `run` and returns an empty list to Shortcuts.
`src/core/failure-report.js` supplies refusal and fault wording for the runtime
to show. The native suite uses a separate entry in `tests/integration/entry.cjs`
with the production bundler settings.

The module graph is discovered from `src/`. It requires literal relative
imports, forbids core dependencies on the runtime and rejects cycles. The
bundle must reach every source module.

To add a terminal app, add its identifier, name and path capabilities to
`src/core/vocabulary.js` and its bundle identifier to
`src/runtime/executables.js`. Add catalog entries only when the app needs
specific wording. Run the native suite with `--terminal` and the app installed.
Verify the exact working directory, including paths containing `$NAME`,
`$(...)`, backticks and `~`. Record expansions the app performs and express
the applicable path restrictions in the core. Test search-only, write-and-search
and read-and-search folders (modes `100`, `300` and `500`). Record whether the
shell reaches each folder and set the app's capabilities from those results.

## Unicode data

Name rendering uses Unicode data vendored unmodified in
`tools/unicode/data/`. To refresh it, replace the vendor files, set the
version in `tools/unicode/tables.mjs` and run
`node tools/unicode/generate.mjs`. The gate regenerates the tables to check
that they match.

## The released artifact

`tools/bundle.mjs` builds `Term-At-Target.jxa` for the JavaScriptCore
engine in macOS 12.3. The generated script carries the AGPL version 3 only
notice, matching source address, macOS floor and Unicode data notice.
Local builds include the abbreviated source commit in the version and mark dirty
checkouts. Builds from source archives identify that origin and mark the version
tag link as approximate. The release workflow sets
`TERM_AT_TARGET_RELEASE_TAG` from the ref for every job. Rendering requires
that value to match the package version's tag.

The release includes the paste-ready script and its checksum manifest,
plain-text `INSTALL.txt`, [LICENSE](LICENSE), the native qualification report,
and a source archive with its checksum from the same commit.

## Releasing

Update the version in `package.json`. With the pinned npm version, run
`npm install --package-lock-only --ignore-scripts`. Update the heading and
version-specific source link in `INSTALL.txt` and move the release's bullets
from Unreleased into one dated section in `CHANGELOG.md`. The gate checks
that the declared versions agree.

Pushing `v<version>` for the release commit starts the release workflow.
The workflow qualifies the tagged source, reproduces the build, and
publishes the attested files. Its prerequisites are:

- **The tag names the version the repository declares**, and that version has
  exactly one dated section in `CHANGELOG.md`.
- **Portable and native results are required.** Linux runs the portable gate
  with the pinned actionlint binary. macOS builds, runs the native suite and
  records its OS build, architecture, scope, source commit and artifact hash.
  The publishing job verifies that evidence again.
- **The build is reproducible.** The macOS job builds and qualifies the
  artifact. A separate Ubuntu job with read-only contents permissions
  rebuilds the same commit and compares the script and manifest byte for byte.
- **The tag still points at the commit being built** when the publishing job
  runs, and every asset's attestation verifies before it is published.

The workflow reads release notes from `CHANGELOG.md`. Its publishing job
runs scripts that use only Node's built-ins and modules in the checkout.
`tests/repo/entry-points.test.cjs` checks that dependency boundary.

`npm run package` archives the last commit with `git archive` and writes a
SHA-256 checksum. Git uses the commit time for archive entries. Commit any
source changes before packaging them. The release workflow runs the same
command on the tagged commit.

## Bumping Node and npm

The Node pin in `.node-version` also sets the minimum in `engines.node`. The
npm version, which writes the lockfile, appears in `packageManager` as
the CI pin and in `engines.npm` as the local minimum. Keep the install command
above and the lockfile's engine ranges aligned with these declarations.
Check upstream releases when updating Node and npm.

## Dependency upkeep

Scheduled and manually dispatched Quality runs exercise the hosted macOS
image and audit the entire npm lockfile. The audit report records affected
packages and dependency paths. Review dependency and toolchain pins against
their upstream releases.

`tools/install-actionlint.sh` declares the release and the Linux amd64 tarball
digest used by the portable jobs. Update the version and digest together.
The Stryker overrides in `package.json` address the
[minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[glob](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) and
[qs](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw) advisories.
The `glob` override also keeps the tap runner on a patched `minimatch` line.
Remove an override when every affected path resolves a patched version without it.
Verify the resolved tree, a clean restore, `npm audit --audit`, and the full
gate for each removal. Inspect timeouts and runtime errors in the mutation
report separately from its score.

## Contribution terms

By submitting a contribution (code, documentation, tests or other material) to
this repository, you:

- confirm that you wrote it or otherwise have the right to submit it on these
  terms;
- license it to everyone under this repository's public license,
  `AGPL-3.0-only`; and
- also grant Ervins Strauhmanis a perpetual, worldwide, non-exclusive,
  royalty-free, irrevocable license to use, reproduce, modify, distribute and
  sublicense it, and to license it under other terms, including the commercial
  terms described in [LICENSE-COMMERCIAL.md](LICENSE-COMMERCIAL.md).

You keep the copyright in your contribution. Do not submit material you cannot
license on these terms; third-party components keep their own licenses. Each
pull request confirms these terms with the checkbox in its template.
