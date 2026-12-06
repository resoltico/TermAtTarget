# Security and data boundaries

Term At Target selects a destination and hands its path to a local terminal
app. The action reads filesystem metadata, leaves selected objects and their
contents untouched, and saves its preferences. macOS and filesystem services
may perform their normal metadata and cache operations. Commands entered
in the terminal app run outside the action's boundary.

## Path identity

The action uses the path it receives from Shortcuts. If an upstream action
copies an object or resolves its alias, the action receives the transformed
input. Check the input path on the actual host when diagnosing selection
problems. [Direct-input setup](INSTALL.txt)

The action checks the final folder before handing it to the terminal app.
The path can retain its selected spelling even when validation traverses a
symbolic link. When the action follows a Finder alias, it resolves the alias’s
bookmark one hop at a time without UI or volume mounting. Opening the folder
containing an alias avoids resolving its target. Operations on an already
mounted filesystem can still block.

Questions and alerts display paths using the escaping rules in
`src/core/present.js`. Alerts keep the full path and visibly escape controls
and direction-changing characters, then isolate the displayed path components
for reading order. The filesystem and launcher receive the path itself.

## Launch and permissions

The launcher passes the destination as a distinct argument to the macOS
`open` helper through NSTask. The app bundle identifier comes from
`src/runtime/executables.js`. The core refuses paths a supported app is
known to reinterpret and folders the selected app requires read access to but
cannot read. [Terminal folder constraints](README.md#settings)

`src/runtime/supervise.js` bounds the wait on a monotonic clock and stops the
helper through its task object. An unconfirmed request may still reach the
app. Each action run makes at most one open request. The failure alert
identifies the exit status or signal when available. If the result is
unconfirmed, it reports when the command may still be running.

The terminal app receives a path after validation. Another process can
rename, remove or replace the folder in that interval. A successful
helper exit confirms the handoff to macOS. The terminal's profile and
startup commands can still affect the shell's working directory. Ordinary filesystem
permissions and Shortcuts access controls apply throughout. The access
denial alert points to the item's permissions in Finder's Get Info and,
for protected folders, to the access Shortcuts has been given. Foundation
can reach a path-length limit while resolving a path, including during
symbolic-link expansion. The refusal shows the path supplied to the
failing filesystem operation.

## Local state

The preferences domain documented in [INSTALL.txt](INSTALL.txt) is the
action's only persistent state. The source gate flags known filesystem-writing
call names and confines direct NSUserDefaults references to
`src/runtime/preferences.js`. Each run reads settings once and handles
its own request. Saving a setting writes its key individually.

## Provenance

For a release script, verify the GitHub build attestations for the script
and manifest against the project repository, then use the manifest to check
the script's bytes. A local build also generates a checksum manifest.
[Verification commands](INSTALL.txt)

## Reporting

Use [GitHub's private vulnerability reporting](https://github.com/resoltico/TermAtTarget/security/advisories/new).
Include the script's SHA-256 checksum, the macOS and Shortcuts versions,
how the action was invoked, and a minimal reproduction with synthetic
filenames, alias targets and paths.
