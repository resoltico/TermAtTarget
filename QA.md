# Quality gates

Use the [contributor setup](CONTRIBUTING.md#build-from-a-checkout), then run
`npm run quality` for the portable checks.

## Portable gate

| Check | Property | Rejecting case |
| --- | --- | --- |
| Source discovery and syntax | The gate finds repository JavaScript, including configuration and JXA, and parses it with Node. | A new JXA file has a syntax error. |
| Source text | Literal controls and invisible characters use escapes. Files have a final newline and carry no trailing whitespace or CR characters. | A literal bidi override appears in a string, or a file ends without a newline. |
| Runtime boundary | The core runs without JXA globals. The source checks recognize static references to preference, code loading and filesystem-writing APIs. | A core module reads `ObjC`, or a runtime module calls a Foundation file-writing method. |
| Executable paths | The source gate flags literal paths to executable directories in shipped code. | A runtime module names `/usr/bin/open`. |
| Module graph and bundle | Production reaches every source module via literal local requires. The graph is acyclic and the core imports no runtime adapter. | A core import points at a runtime file, or a source module is absent from the bundle. |
| Language target | The artifact parses as ES2022 and the built-in checks target macOS 12.3. | Shipped code calls `Array.prototype.toSorted`. |
| Settings documentation | README and INSTALL.txt use the core catalog's setting and value labels. | A README settings row omits one of its values. |
| Catalog voice | Both message catalogs use contractions, straight apostrophes and “folder”. | A catalog uses “cannot”, “could not”, “directory” or a curly apostrophe. |
| Repository consistency | Version, package name, Node and npm pins, lockfile engine ranges, language year and repository URL agree where declared. Publication checks that the tagged release notes have a real date. | The lockfile has an older Node minimum, or a release date is February 30. |
| Workflow tooling and actions | The gate requires actionlint and ShellCheck, pins action and reusable workflow references to full commit SHAs, and refuses job and step failure exemptions. Linux portable jobs use checksum-pinned actionlint. | An action uses a version tag, a shell command fails ShellCheck, or a step suppresses a failed gate. |
| Release separation | Publication from the matching tag requires immutable artifacts from a successful Quality run, a matching Ubuntu rebuild, a source archive matching the tagged checkout, and logged-in Finder acceptance for the commit and artifact digest. The publishing job installs no dependencies. | A tag alone triggers publication, an archive comes from another commit, or Finder evidence omits a terminal app. |
| Ignored outputs | Git, source discovery and ESLint scope generated directories to the repository root. | A later rule re-includes root `dist` or hides a source file in a nested directory with the same name. |
| Unicode data | The checked-in Unicode tables are reproduced from the vendored inputs. | A generated range differs from its source data. |
| Document structure | Markdown has a title and no repeated heading path. | The document's opening section appears a second time. |
| Document hygiene | Documents contain no literal controls or invisible formatting characters. | A literal zero-width space appears in a paragraph. |
| Document references and links | Repository paths in backticks and local links resolve. The shared AGENTS.md examples are exempt from the path check. | A document names a deleted source module. |
| ESLint | JavaScript uses the all-rules preset and native JXA tests use the recommended correctness rules. Inline rule changes fail the gate. | A native test uses an undeclared identifier or tries to disable a lint rule inline. |
| Test discovery and coverage | Each discovered file must run tests. Unit and repository coverage includes every shipped module and requires 100% of lines, branches and functions. | A file has zero tests, a test is skipped, or a shipped module is absent from the coverage report. |
| Mutation | The gate checks the current run for every handwritten shipped module. It reports Stryker execution hit limits separately from test kills. | A mutant survives, has no coverage, hits a wall-clock timeout or reports a runner error. |
| Fuzzing | The quality gate runs 1,000 draws per property with shrinking. A seed and path replay must select exactly one property. | A replay selects zero cases, or a link chain exceeds the hop limit and still reaches a destination. |

The portable tests also load the production bundle in a bare Node VM and
exercise its `run` export with stand-in JXA globals. Their simulated bridge
uses the arguments and return shapes recorded by native tests.

## Native macOS suite

Run `npm run test:integration:macos` to compile the production script with
`osacompile` and exercise the real adapters through the test bundle from
`tests/integration/entry.cjs`. The headless suite checks:

- Foundation input types, package metadata, Finder alias bookmarks, and
  file and folder destinations. Alias checks cover a moved target, a
  recreated symlink, an unreadable alias, and a detached target volume that
  must stay detached.
- Component-ordered traversal, the 32-hop boundary for symbolic links,
  Finder aliases and mixed chains, and cycle handling. Staying at a cyclic
  or unreadable alias must open its containing folder.
- Refusals for missing items, unsearchable parents, and overlong paths. A
  short link to an overlong target shows that target. A selection through
  the same link as a prefix shows the path passed to macOS. Neither case
  launches a terminal. Renaming a folder while its question is open
  exercises final destination validation.
- Real signature validation for Terminal, rejection by a different signed
  identity requirement, and a native failure result for an absent app. The
  same presentation corpus is checked in Node and osascript. Preferences are
  read back across processes, including after overlapping writers update
  different keys.

The report records the source commit, working tree cleanliness, artifact
digest, OS build, architecture, exercised scope and result. Hosted
qualification requires a passed headless report from macOS 15 ARM64 for
the exact clean commit and artifact. It checks compilation, the detached
alias volume, the entire fixture inventory and presentation corpus,
AppKit launch and signing checks, and cross-process preferences.

On GitHub Actions, `source-quality` builds and uploads the script, manifests,
source archive and native test harness on Linux. The source job verifies the
candidate files against their manifests before upload. Builds on `main` use
a clean lockfile restore without the Actions npm cache. The hosted Mac
downloads the exact artifact by ID after the source job succeeds.
The Mac runs the suite with the pinned Node and macOS tools, then uploads its
passed report separately. GitHub retains both artifacts for 30 days. The
same candidate survives a Mac retry and the release workflow uses the
passed native report from Quality.

Measured host behavior is documented where it affects the code. See
`src/runtime/shortcuts-input.js` for the Shortcuts envelope,
`src/runtime/bridge.js` for Objective-C out-parameters and NSError codes,
`src/runtime/preferences.js` for named domains, and
`src/runtime/terminal-apps.js` for app verification and handoff.

### Hosted runner recovery

A newer push supersedes an older run of the same pull request. Pushes to
`main`, scheduled runs and manual runs have distinct concurrency groups.
If GitHub cancels the Mac job or cannot assign a runner, rerun only the
`macos-integration` job in the same Quality run. For example:

```sh
gh run rerun RUN_ID --job JOB_ID
```

Use the numeric job ID from the failed job's URL. The retry downloads the
same source candidate produced by Linux and uploads native evidence for its
own attempt. If that source artifact is missing or expired, start a fresh
Quality run on the same ref. If you change the source, run Quality for the
new commit. Only successful Quality runs on the exact release commit on
`main` supply publication evidence.

### Terminal privacy qualification

Dispatch [Terminal Privacy Qualification](.github/workflows/terminal-privacy-qualification.yml)
on `main` with the candidate's successful Quality run ID. It downloads the
verified candidate by immutable artifact ID and records the candidate commit.
Reusing the same run ID lets a later workflow revision qualify those same bytes.
The workflow installs pinned vendor-signed Ghostty, iTerm2 and kitty builds on
one disposable hosted Mac and reads a synthetic file over a read-only loopback
network mount. It uses the retained native harness to exercise each terminal
handoff, verifies the shell's working directory and attempts both macOS consent
states. The harness returns a structured launch outcome and leaves enough time
for AppKit's completion deadline. A launch that macOS has yet to confirm still
needs independent shell and consent observations. Before changing consent, the
runner waits for the terminal to exit. If Quit stalls, it stops only the verified
app processes from that quit attempt on the disposable runner.

Qualification requires the exact read with access granted and a failed read
with access denied. The report flags consent coverage as unavailable if both
reads succeed without a prompt. If neither candidate attempt produces a fixture
shell or receipt, the workflow tries the native macOS open command as an
independent control. An unavailable native control leaves the handoff
unqualified. An unexpected result in a measured check fails the workflow.
The report includes the released JXA and native harness digests, macOS build,
architecture and app versions.

This production workflow covers terminal-side consent in the hosted
environment. Its report supplements the Finder release record, which
identifies the macOS session used for Finder and records the Shortcuts-side
probe and all supported terminals, including Apple Terminal.

### Interactive modes

Run interactive modes in a logged-in macOS session. Pass the flags after
`npm run test:integration:macos --`.

- `--dialogs` shows the start, folder, link and shared-folder questions and
  the failure alert using Standard Additions. The gate checks each observed
  dialog and expects an invalid-answer fault when a question times out.
- `--terminal` opens each installed supported app, checks the exact working
  directory of a real shell, then stops the fixture shell. It asks apps
  started by the suite to quit and leaves previously running apps open.
  A search-only folder is refused for Ghostty and must be opened exactly
  by the other apps. A separate Terminal check passes a path with a
  literal percent sequence and checks the kernel working directory after
  symlink traversal.
- `--shortcuts` tests both input routes through installed QA shortcuts. It
  stages the script with a unique preferences domain and checks invocation
  evidence. The Accessibility watcher matches a request-specific title and the
  refusal text before dismissing the alert, and stops if its child fails.

For `--shortcuts`, create two local shortcuts in Shortcuts and paste
`tests/integration/shortcuts/loader.jxa` into a Run JavaScript for Mac
Automation action in each. Set up **Term At Target QA (Input)** with
Shortcut Input, using the [Finder input setup](INSTALL.txt). In
**Term At Target QA (Selection)**, add Get Selected Files in Finder as the
first action and use its output as the JavaScript action's input. Give the
app running the suite Accessibility access. The harness stages a copy with
an isolated preference domain. If it reports an unconfirmed run, confirm
the QA invocation has ended or restart the Mac before removing the staging
directory named in the diagnostic.

## Interactive acceptance

Use the GitHub-built candidate in a logged-in macOS session with the required
terminal apps available. Keep your existing Shortcuts sync settings and use
disposable test shortcuts and input fixtures. Use a separate test account if
you need to isolate preferences, app profiles or privacy grants. Run the exact
script from the installed Finder Quick Action. The optional CLI harness and
the headless suite exercise different entry points. Reserve the complete Finder
acceptance record for the exact release commit and JXA bytes you tested.
[Candidate and publication commands](CONTRIBUTING.md#qualify-and-publish-a-release)

- **Installation, update and uninstall.** Use the installation guide from the
  same candidate artifact as the JXA. Verify the checksum before copying the
  JXA as text, then confirm the build ID in a disposable shortcut. Replace an
  installed script with the candidate in the same shortcut and check the new
  build ID, Finder integration, keyboard shortcut and saved settings. On
  removal, confirm that the Finder entry and keyboard shortcut are gone and
  the test preferences are cleared. Check the no-saved-settings case separately.
- **Finder inputs.** Check one file, folder, package, alias to a file, alias to
  a folder, a symbolic link as Finder delivers it, a shared-folder selection,
  a refused multiple selection and a no-input run. Check the options, Cancels,
  and the shell's physical working directory against the
  [input table](README.md#what-opens-where). Also check a dangling alias can
  open where it is without resolving its target.
- **Terminal apps.** For every app in Settings, record the installed version
  and reach the exact shell working directory in both a cold start and an
  already-running app. Include literal dollar, backtick, tilde and percent
  spellings where the app allows them. Verify any documented refusal. Check
  modes `100`, `300` and `500` against the known app constraints.
- **Protected folders.** Use disposable files in a folder governed by Files &
  Folders privacy controls. With both apps allowed, verify the shell reaches the
  intended folder and the receiving app reads a sentinel for every supported
  terminal. Record the protected resource type for each app. Separately attempt
  a Shortcuts-side denial with one supported terminal and an independent
  terminal-side denial for each app. Keep the other app allowed in each case.
  Use an operation that needs the protected access, then check where the shell
  opens and which app reports a refusal. A terminal may report its own refusal
  after macOS accepts the handoff. Record `observed` only with evidence of a
  denied operation in the app under test. Record `unavailable` if the test
  environment cannot establish the denied state. Keep the reason, observed
  behavior and any error domain and code in the local test notes. Investigate
  unexpected results after a denial is established before publishing. Restore
  the privacy grants after testing. [Files & Folders settings](https://support.apple.com/guide/mac-help/mchld5a35146/mac)
- **Settings and diagnostics.** Check direct recovery on an unusable setup.
  Check that Use saves, Back discards the draft, and Done closes Settings.
  Check the build identifier, then preview and explicitly copy diagnostics.
  Use synthetic file and app paths and a synthetic invalid setting to verify
  those values are omitted from the copied text.
- **Accessibility.** Check Return, Esc and the Quick Action's shortcut. Use
  Full Keyboard Access to navigate the dialog. With VoiceOver enabled, check
  the announced order for a path with right-to-left text and ASCII digits.
  Check that long path alerts and choices remain readable in light and dark
  appearance and with larger text. Restore the accessibility and appearance
  settings after testing. [VoiceOver caption panel](https://support.apple.com/guide/voiceover/unac078/mac)

Use the template from `node tools/verify-finder.mjs --template` to record
what passed. Include the candidate commit and JXA digest from the hosted
report. Use `sw_vers`, `uname -m`, the Shortcuts version and each tested
terminal version for the environment. Keep personal paths and raw settings
out of the report. The resulting `finder-acceptance.json` is a maintainer
attestation, and `native-macos.json` is the hosted automated report. Publication
requires passing Finder and terminal checks, including successful protected-folder
access for every terminal. The attestation reports unavailable denial coverage
explicitly.

## Verification limits

The language and API target is macOS 12.3. Hosted headless checks run on
macOS 15 Apple silicon. The release's two reports identify the macOS and
architecture actually used for their respective checks. The oldest macOS
version that has passed the logged-in checks is the oldest qualified for
that release. Native compatibility at the language floor and on other
architectures depends on running the same checks there.

Terminal app profiles and startup commands can independently change the
working directory. Older JavaScript engines can escape more characters if
their emoji data differs. The full Ideographic Variation Database is outside
the bundled data.
[Quality workflow](.github/workflows/quality.yml) · [Release workflow](.github/workflows/release.yml) · [Release assets](https://github.com/resoltico/TermAtTarget/releases/latest)

[Security and data boundaries](SECURITY.md) explains the interval between
filesystem validation and application handoff.
