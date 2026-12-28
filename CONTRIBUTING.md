# Contributing

## Build from a checkout

Use Git, the Node version in `.node-version` and the npm version declared by
`packageManager` in `package.json`. From the checkout, install dependencies
with the declared npm version and build the script.

```sh
npx -y npm@12.2.3 ci --ignore-scripts
npm run build
```

Find the paste-ready script and its SHA-256 manifest in `dist`.
[Installation guide](INSTALL.txt)

## Run checks

Install actionlint and ShellCheck, then run `npm run quality` for portable
lint, coverage, fuzz and mutation tests. On macOS, install them with
`brew install actionlint shellcheck`. Hosted jobs install checksum-pinned
actionlint and use the Linux image's ShellCheck. [Quality gates](QA.md#portable-gate)

Run the native suite on a Mac that can run the pinned Node binary.

```sh
npm run test:integration:macos
```

Use `--dialogs`, `--terminal` or `--shortcuts` to exercise the relevant
interactive paths. [Native scope and setup](QA.md#native-macos-suite)

- Put isolated tests with supplied inputs in `tests/unit/` and tests of
  repository contents in `tests/repo/`. Mutation testing runs the isolated
  tests against altered source.
- Investigate surviving mutations and add a test or remove redundant code.
  The gate rejects wall-clock timeouts and reports execution hit limits
  separately from test kills.
- Record shared ESLint exceptions in `tools/eslint/rules.mjs` and file-specific
  exceptions in `eslint.config.mjs`. Inline rule changes fail the gate.
- Review native calls when changing how the action accesses the filesystem or
  preferences. [Data boundaries](SECURITY.md)

Run `npm run test:fuzz` for 1,000 draws per property with a fresh seed.
The portable quality gate runs this campaign on every invocation. Fast-check
reports the seed and replay path for a failure. Replay one property by setting
`TERM_AT_TARGET_FUZZ_SEED` and `TERM_AT_TARGET_FUZZ_PATH` to those values,
then select that property by name and file. For example:

```sh
TERM_AT_TARGET_FUZZ_SEED=123 TERM_AT_TARGET_FUZZ_PATH=0:1 \
  npm run test:fuzz -- --name 'a URL whose host is localhost is the same path' \
  tests/unit/core/paths-properties.test.cjs
```

Use the reported seed without a path to repeat a full fuzz campaign with
the same input sequence. A replay must select exactly one property.
Use `npm run test:mutation -- --mutate src/core/writing.js` for a focused
mutation run. The full gate checks the current run for a result from every
handwritten shipped module and rejects unresolved results. Repository tests
exhaustively compare the joining and virama tables against their vendored
Unicode data. Mutation testing uses focused Unicode lookup tests.

## Source layout

The Shortcuts adapter decodes the host input. The portable core decides
what to open, including whether several selected files share one destination.
`src/core/paths.js` takes path text
at the input boundary and preserves the directory requirement of a trailing
slash. `src/core/resolve.js` validates the physical directory through filesystem
facts supplied by the runtime. The launch port takes the terminal and physical
path as one request. `src/core/outcome-definitions.js` declares refusals, faults
and their report composition and remedies. `src/core/messages.js` supplies
English wording with named parameters. Its renderer takes an explicit locale
and falls back to English. `src/core/questions.js` declares each question and
its offered answers. `src/core/settings.js` declares stored values and which
ones require an installed app.

The runtime implements Foundation access, preferences, terminal launching
and Standard Additions dialogs. `src/runtime/shortcuts-input.js` owns the
Shortcuts input envelope. The host converts Shortcuts items and folder chooser
results to path text before calling the workflow. The terminal adapter
verifies the receiving app and hands off one directory URL through AppKit. `src/runtime/entry.js`
exports `run` and returns an empty list to Shortcuts.
`src/core/failure-report.js` supplies refusal and fault wording for the runtime
to show. The native suite uses a separate entry in `tests/integration/entry.cjs`
with the production bundler settings.

The module graph is discovered from `src/`. It requires literal relative
imports, forbids core dependencies on the runtime and rejects cycles. The
bundle must reach every source module.

Adding a terminal requires a vendor-signed app and delivery to the verified
recipient. Declare the core vocabulary and path capabilities in
`src/core/vocabulary.js`. Put bundle identity, signer and delivery in the
runtime adapter. Test the actual shell's working directory with the app
closed and already running, a path containing `$NAME`, `$(...)`, backticks,
`~` and a literal percent sequence, and folders with modes `100`, `300` and
`500`. Measure protected-folder access for Shortcuts and the app separately.
Add the app only when the path behavior is understood and qualifying evidence
covers its supported version. [Release acceptance](QA.md#interactive-acceptance)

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
tag link as approximate. Quality derives `TERM_AT_TARGET_RELEASE_TAG` from
`package.json` when building on `main`. Release rebuilds those bytes with
the requested tag. Rendering requires that tag to match the package version.

The release includes the paste-ready script and its checksum manifest,
plain-text `INSTALL.txt`, [LICENSE](LICENSE), the hosted macOS report, the
logged-in Finder acceptance record, and a source archive with its checksum.
GitHub Actions builds and publishes the assets to GitHub Releases. Users
create the Quick Action locally in Shortcuts.

## Qualify and publish a release

1. Prepare one release commit on `main` with the final code, dependencies,
   documentation and dated `CHANGELOG.md` section. Keep the version in
   `package.json`, `package-lock.json` and `INSTALL.txt` aligned, including the
   guide's source tag link. When the package version changes, refresh the
   lockfile with the pinned npm and `npm install --package-lock-only --ignore-scripts`.
2. Use the successful [Quality workflow](.github/workflows/quality.yml) run
   started by the push of that exact commit to `main`. Download the source
   candidate and native macOS evidence from the successful producer attempts
   in that run. Their names start with `source-candidate-attempt-` and
   `native-macos-evidence-attempt-`. For missing or expired artifacts and
   cancelled jobs, follow the [runner recovery instructions](QA.md#hosted-runner-recovery).
3. Check `Term-At-Target.jxa` against its candidate manifest. Take the commit
   and JXA digest from the hosted report. Install those exact script bytes for
   [logged-in Finder acceptance](QA.md#interactive-acceptance) and save the
   completed record as `finder-acceptance.json`. A change to the release commit
   needs a new successful Quality run and acceptance record.
4. Once both reports cover the exact candidate, push the release tag on that
   commit. Dispatch the Release workflow from the tag with the Quality run's
   numeric ID and Finder report. For example:

   ```sh
   gh workflow run release.yml --ref v4.0.0 -f release_tag=v4.0.0 \
     -f candidate_run_id=123456789 -F finder_acceptance=@finder-acceptance.json
   ```
5. After Release succeeds, open the public GitHub release. Check that the
   tag and published notes match the release commit, and that the assets
   include the JXA, installation guide, manifests and both reports. Confirm
   that the README's latest-release link opens the expected release.

Publication checks the matching tag, the dated changelog section for that
version and a successful Quality run on the exact commit on `main`. It
selects the immutable artifacts from the actual successful producers, even
if the Mac job ran in a later attempt. A separate cache-free Ubuntu ARM64
rebuild must match the JXA and manifest. The source archive must match the
tagged checkout. The publishing job checks both reports for the same commit
and JXA digest. It attests each release asset and checks that the tag still
points to the built commit. The publishing job uses only Node's built-ins and
modules in the checkout.

`npm run package` archives the last commit with `git archive` and writes a
SHA-256 checksum. Git uses the commit time for archive entries. Commit any
source changes before packaging them.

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
