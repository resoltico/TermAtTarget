# Security and data boundaries

Term At Target selects a destination and hands its path to a local terminal
app. The action reads filesystem metadata and Finder alias bookmarks. It
leaves selected objects and their contents untouched. macOS and filesystem
services may perform their normal metadata and cache operations. Commands
entered in the terminal app run outside the action's boundary.

## Path identity

The action uses the path it receives from Shortcuts. If an upstream action
copies an object or resolves its alias, the action receives the transformed
input. Check the input path on the actual host when diagnosing selection
problems. [Direct-input setup](INSTALL.txt)

The action applies the selection rule before resolving the destination to a
physical directory. It checks that an approved destination still resolves to
the same directory before handing off that physical path. When it follows a
Finder alias, it resolves the bookmark one hop at a time without UI or volume
mounting. Opening the folder containing an alias avoids resolving its target.
Operations on an already mounted filesystem can still block.

Path questions and alerts use the escaping rules in `src/core/present.js`.
Questions shorten paths inside your home folder with `~`. Path alerts show
the full path. Both escape controls and direction-changing characters and
isolate displayed path components for reading order. The filesystem and
launcher receive the path itself.

## Launch and permissions

The runtime resolves a terminal's bundle identifier to an application URL
and verifies the expected Apple or vendor signing identity. At handoff it
checks the bundle again and verifies any running instances at that bundle
location. It sends a directory file URL to the verified application through
AppKit, with running application substitution and adding to Recent Items
both disabled for that request. The action passes no shell command and
starts no helper process. The signature check and handoff are separate
operations, so concurrent changes after verification still matter. The
core checks the handoff path against known terminal constraints.
[Terminal folder constraints](README.md#settings) ·
[AppKit opening behavior](https://developer.apple.com/documentation/appkit/nsworkspace/openconfiguration)

Each action run makes at most one request. It waits up to 10 seconds for
the AppKit completion using a monotonic clock. The action disables AppKit
handoff prompts so it can report the result itself. An unconfirmed request
may still reach the app. A successful completion reports handoff. The
terminal app still opens the directory by path after validation, so another
process can rename, remove or replace it in that interval. Terminal profiles
and startup commands can affect the working directory.

The action can check filesystem access as the Shortcuts host. The terminal
has its own Files & Folders grants. For denial, check the item's permissions
in Finder's Get Info and the relevant app's protected-folder grants. A
path-length refusal shows the path supplied to the failing filesystem
operation, including during symbolic-link expansion.

## Local state

The preferences domain documented in [INSTALL.txt](INSTALL.txt) is the
action's only persistent state. Other processes running as your user can
change these preferences. Every handoff still checks the terminal's identity.
Destination planning uses a snapshot of the saved settings. Recovery can
open Settings with the current values. Saving a setting writes its key
individually.

Copy Diagnostics previews the build identifier, macOS version and build,
architecture when known, outcome code, and terminal identifier when
applicable. It leaves out paths and raw saved settings. Choosing Copy
writes the preview to the clipboard with AppKit's current-host-only option.
Local clipboard managers can read it.
[Clipboard option](https://developer.apple.com/documentation/appkit/nspasteboard/contentsoptions/currenthostonly)

## Provenance

For a release script, verify the GitHub build attestations for the script
and manifest against the project repository, then use the manifest to check
the script's bytes. A local build also generates a checksum manifest. Use
the build identifier in Settings to identify the installed script when
diagnosing a problem. The identifier is part of the editable script text.
[Verification commands](INSTALL.txt)

## Reporting

Use [GitHub's private vulnerability reporting](https://github.com/resoltico/TermAtTarget/security/advisories/new).
Include the release checksum, build identifier, macOS and Shortcuts versions,
how the action was invoked, and a minimal reproduction with synthetic
filenames, alias targets and paths. Review any copied diagnostics before sharing.
