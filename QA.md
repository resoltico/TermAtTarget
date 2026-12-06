# Quality gates

Use the [contributor setup](CONTRIBUTING.md#build-from-a-checkout), then run
`npm run quality` for the portable checks.

## Portable gate

| Check | Property | Rejecting case |
| --- | --- | --- |
| Source discovery and syntax | The gate finds repository JavaScript, including configuration and JXA, and parses it with Node. | A new JXA file has a syntax error. |
| Source text | Literal controls and invisible characters use escapes. Files have a final newline and carry no trailing whitespace or CR characters. | A literal bidi override appears in a string, or a file ends without a newline. |
| Runtime boundary | The core runs without JXA globals. The lint checks direct preference access and known filesystem-writing names. | A core module reads `ObjC`, or a runtime module calls a Foundation file-writing method. |
| Executables | The published external executable surface comes from `src/runtime/executables.js`. | A second module names an absolute executable path. |
| Module graph and bundle | Production reaches every source module via literal local requires. The graph is acyclic and the core imports no runtime adapter. | A core import points at a runtime file, or a source module is absent from the bundle. |
| Language target | The artifact parses as ES2022 and the built-in checks target macOS 12.3. | Shipped code calls `Array.prototype.toSorted`. |
| Settings documentation | README and INSTALL.txt use the core catalog's setting and value labels. | A README settings row omits one of its values. |
| Catalog voice | Both message catalogs use contractions, straight apostrophes and “folder”. | A catalog uses “cannot”, “could not”, “directory” or a curly apostrophe. |
| Repository consistency | Version, package name, Node and npm pins, lockfile engine ranges, language year and repository URL agree where declared. Release notes have a real date. | The lockfile has an older Node minimum, or a release date is February 30. |
| Workflow tooling and actions | Linux portable jobs use checksum-pinned actionlint. The gate parses workflow YAML and checks action and reusable workflow references for full commit SHAs. | An action uses a version tag in an inline YAML mapping. |
| Release separation | Portable success, native evidence and a read-only Ubuntu rebuild are prerequisites for publication. Both the JXA and manifest must match. All release jobs inherit one build identity from the tag. The publishing job installs no dependencies. | Native evidence is absent, has a different SHA or digest, reports a cancelled run, or a job or step overrides the release tag variable. |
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
- Real process exit status, signal death, deadlines and cleanup. The same
  presentation corpus is checked in Node and osascript. Preferences are
  read back across processes, including after overlapping writers update
  different keys.

The report records the source commit, working tree cleanliness, artifact
digest, OS build, architecture, exercised scope and result. Hosted
qualification requires a passed headless report from macOS 15 ARM64 for
the exact clean commit and artifact. It checks compilation, the detached
alias volume, the entire fixture inventory and presentation corpus,
process supervision, and cross-process preferences.

Measured host behavior is documented where it affects the code. See
`src/runtime/shortcuts-input.js` for the Shortcuts envelope,
`src/runtime/bridge.js` for Objective-C out-parameters and NSError codes,
`src/runtime/preferences.js` for named domains, and
`src/runtime/supervise.js` for the process supervision choices.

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

For `--shortcuts`, run `node tests/integration/shortcuts/build.mjs`, open
the two files it prints, and add **Term At Target QA (Selection)** and
**Term At Target QA (Input)**. Give the app running the suite Accessibility
access. The harness uses a dedicated staging directory and a new preferences
domain for each run. If the controller is interrupted or a loader result
cannot be verified, the staging lease stays in place. Confirm the QA
invocations have ended in Shortcuts, or restart the Mac, before removing the
QA staging directory named in the diagnostic.

## Interactive acceptance

- Invoke the installed Quick Action from Finder and its assigned keyboard
  shortcut. Check each selection from the [README input table](README.md#what-opens-where)
  against the shell's physical working directory.
- Check Return, Esc, Full Keyboard Access, VoiceOver, larger text, and light
  and dark appearance. Check the reading order and spoken name of a folder
  with both right-to-left text and ASCII digits. Cancel each question and
  confirm that the next run opens normally.
- Select a folder such as `~/…/א/ב/ג/kid` with the folder policy set to
  Ask each time. Check that the parent components appear in order and that
  VoiceOver reads them in that order.
- With each supported app installed, select a search-only folder (mode `100`).
  Ghostty should refuse it before launch. The other apps should reach it.
- In the QA shortcut, measure the native error domain and code after revoking
  privacy access to a protected fixture, then record where macOS restores
  access. The Cocoa 257 and alias bookmark Cocoa 513 cases in the headless
  suite measure POSIX permissions. The alert points to Finder's Get Info
  for permissions and to Shortcuts access for protected folders.
- Open Settings from a run with nothing selected. Check that Use saves
  immediately, Back leaves the current setting alone, and Done closes the
  list. Use a test preferences domain for unfamiliar saved values.

## Verification limits

The script targets macOS 12.3. Hosted headless checks run on macOS 15 ARM64.
The release report identifies the measured OS build and exercised scope.
Native compatibility at the 12.3 floor remains unmeasured. To qualify that
floor, build the JXA artifact on a host that supports the [pinned Node toolchain](CONTRIBUTING.md#build-from-a-checkout)
and transfer it to a Mac or VM running macOS 12.3. On that host, verify the
artifact digest, compile
it with osacompile, and exercise the Finder Quick Action, settings, aliases,
and real shell working directories. Record the OS build, architecture,
artifact digest and exercised scope with the report.
[Quality workflow](.github/workflows/quality.yml) · [Release assets](https://github.com/resoltico/TermAtTarget/releases/latest)

Hosted automation checks the action through JXA. The Finder harness and
dialog, terminal and Accessibility modes require an interactive macOS session.
The acceptance steps above cover the installed Quick Action, settings and
accessibility behaviour that a hosted run leaves open. Terminal app profiles
and startup commands can independently change the directory. Older JavaScript
engines can escape more characters because their emoji data differs. The full
Ideographic Variation Database is outside the bundled data.

[Security and data boundaries](SECURITY.md) explains the time between
filesystem validation and application handoff.
