# Quality gates

Use the [contributor setup](CONTRIBUTING.md#build-from-a-checkout), then run
`npm run quality` for the portable checks.

## Portable gate

| Check | Property | Rejecting case |
| --- | --- | --- |
| Source discovery and syntax | The gate finds repository JavaScript, including configuration and JXA, and parses it with Node. | A new JXA file has a syntax error. |
| Source text | Literal controls and invisible characters use escapes. Files have a final newline and carry no trailing whitespace or CR characters. | A literal bidi override appears in a string, or a file ends without a newline. |
| Runtime boundary | The core runs without JXA globals. The lint checks direct preference access and known filesystem-writing names. | A core module reads `ObjC`, or a runtime module calls a Foundation file-writing method. |
| Executable paths | The source gate flags literal paths to executable directories in shipped code. | A runtime module names `/usr/bin/open`. |
| Module graph and bundle | Production reaches every source module via literal local requires. The graph is acyclic and the core imports no runtime adapter. | A core import points at a runtime file, or a source module is absent from the bundle. |
| Language target | The artifact parses as ES2022 and the built-in checks target macOS 12.3. | Shipped code calls `Array.prototype.toSorted`. |
| Settings documentation | README and INSTALL.txt use the core catalog's setting and value labels. | A README settings row omits one of its values. |
| Catalog voice | Both message catalogs use contractions, straight apostrophes and “folder”. | A catalog uses “cannot”, “could not”, “directory” or a curly apostrophe. |
| Repository consistency | Version, package name, Node and npm pins, lockfile engine ranges, language year and repository URL agree where declared. Publication checks that the tagged release notes have a real date. | The lockfile has an older Node minimum, or a release date is February 30. |
| Workflow tooling and actions | Linux portable jobs use checksum-pinned actionlint. The gate parses workflow YAML and checks action and reusable workflow references for full commit SHAs. | An action uses a version tag in an inline YAML mapping. |
| Release separation | Explicit publication from the matching tag requires immutable artifacts from a successful Quality run, a matching Ubuntu rebuild, and logged-in Finder acceptance for the commit and artifact digest. The publishing job installs no dependencies. | A tag alone triggers publication, evidence is missing or from another commit, a terminal has no cold or warm check, or a job overrides the release identity. |
| Ignored outputs | Git confirms that the repository's ignore file covers generated directories. Source discovery and ESLint use the shared generated-directory list. | A later ignore rule re-includes the dist directory. |
| Unicode data | The checked-in Unicode tables are reproduced from the vendored inputs. | A generated range differs from its source data. |
| Document structure | Markdown has a title and no repeated heading path. | The document's opening section appears a second time. |
| Document hygiene | Documents contain no literal controls or invisible formatting characters. | A literal zero-width space appears in a paragraph. |
| Document references and links | Repository paths in backticks and local links resolve. The shared AGENTS.md examples are exempt from the path check. | A document names a deleted source module. |
| ESLint | JavaScript uses the all-rules preset and native JXA tests use the recommended correctness rules. Inline rule changes fail the gate. | A native test uses an undeclared identifier or tries to disable a lint rule inline. |
| Coverage and mutation | Unit and repository tests require 100% lines, branches and functions. The mutation gate checks the current run for a score of 100, test kills and no unresolved results. It lists timeouts separately. | A mutant survives, has no coverage, or the runner reports an error. |
| Fuzzing | The ordinary suite runs generated properties. The larger campaign uses 1,000 draws per property with shrinking and can replay reported seeds and paths. Mutation runs use fixed draws and stop shrinking at the first failure. | A link chain exceeds the documented hop limit and still reaches a destination. |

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
source archive and native test harness on Linux. Builds on `main` use a
clean lockfile restore without the Actions npm cache. Only after the
source job succeeds can the hosted Mac download the exact artifact by ID.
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

### Interactive modes

Run interactive modes in a logged-in macOS session. Pass the flags after
`npm run test:integration:macos --`.

- `--dialogs` shows the start, folder and link questions and the failure alert
  using Standard Additions. The probe expects an invalid-answer fault when a
  question times out.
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
disposable test shortcuts and input fixtures. Run the exact script from the
installed Finder Quick Action. The optional CLI harness and the headless
suite exercise different entry points.
[Candidate and publication commands](CONTRIBUTING.md#qualify-and-publish-a-release)

- **Installation, update and uninstall.** Follow the README's public install
  link and check that the release page offers both the JXA and its matching
  guide. Follow the candidate's own guide in a disposable shortcut. Verify the
  checksum before copying the JXA as text, then confirm the build ID in the
  action. Replace the previous script in the same shortcut and check its build
  ID, Finder integration, keyboard shortcut and saved settings. On removal,
  confirm the Finder entry and keyboard shortcut are gone and saved
  preferences have been cleared. Check the no-saved-settings case separately.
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
- **Protected folders.** Where you can change privacy grants for testing,
  grant both Shortcuts and the terminal access to a protected fixture, then
  measure each app with its grant disabled independently. Exercise an
  invocation that reaches the denied operation. Record the available error
  domain and code and whether the terminal starts in the requested folder.
  Check that the remedy describes the denied access and that completion
  reports a handoff.
- **Settings and diagnostics.** Check direct recovery on an unusable setup.
  Check that Use saves, Back discards the draft, and Done closes Settings.
  Check the build identifier, then preview and explicitly copy diagnostics.
  Use synthetic file and app paths and a synthetic invalid setting to verify
  those values are omitted from the copied text.
- **Accessibility.** Check Return, Esc, the Quick Action's shortcut and Full
  Keyboard Access. Check VoiceOver order for a path with right-to-left text
  and ASCII digits. Check that long path alerts and choices remain readable
  in light and dark appearance and with larger text.

Use the template from `node tools/verify-finder.mjs --template` to record
what passed. Include the candidate commit and JXA digest from the hosted
report. Use `sw_vers`, `uname -m`, the Shortcuts version and each tested
terminal version for the environment. Keep personal paths and raw settings
out of the report. The resulting `finder-acceptance.json` is a maintainer
attestation, and `native-macos.json` is the hosted automated report.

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
