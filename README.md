# Term At Target

Term At Target is a macOS Finder Quick Action that opens Terminal, Ghostty,
iTerm2 or kitty at a location you choose. Select a file to open its containing
folder, select a folder to open inside it or at its parent, or choose whether
to follow a Finder alias or symbolic link the action receives.

[Source and releases](https://github.com/resoltico/TermAtTarget)

## Install

Download [Term-At-Target.jxa](https://github.com/resoltico/TermAtTarget/releases/latest/download/Term-At-Target.jxa)
from GitHub and paste it into a local Shortcuts Quick Action. Installation
works without an Apple Account or iCloud. The installation guide covers
verification, first-time setup, in-place updates and removal.
[Installation guide](INSTALL.txt) · [Manifest and release evidence](https://github.com/resoltico/TermAtTarget/releases/latest)

macOS 12.3 is the script's language and API target. GitHub Actions runs
headless checks on macOS 15 Apple silicon. The release includes the
logged-in Finder acceptance record with the tested macOS build,
architecture and terminal versions. [Verification scope](QA.md#verification-limits)

You can also build the script from a development checkout.
[Building from source](CONTRIBUTING.md) · [Verification scope](QA.md#verification-limits)

For a direct Terminal window or tab at a folder, Finder already offers
those commands in its path bar. Term At Target adds a choice of terminal
app and rules for selecting the destination from the supplied item.
[Apple's Finder path bar commands](https://support.apple.com/guide/terminal/trmlb20c7888/mac)

## What opens where

| Input | Behaviour |
| --- | --- |
| No input | **Choose Folder…** opens inside the folder you choose. **Settings…** changes the saved choices. If a setting is unrecognised or the selected terminal app is missing, the start prompt offers Settings and Cancel. |
| One file | Opens the folder containing the file. |
| One folder or package | Asks whether to open inside or at its parent unless the folder policy supplies the answer. The filesystem root opens directly. |
| One Finder alias | Asks whether to follow the alias or open its containing folder unless the alias and link policy supplies the answer. Its own folder can open even if the target is unavailable. |
| One symbolic link | When Shortcuts supplies its target, the target follows the file or folder rule. When the action receives the link's own path, the link and folder policies determine where to open. |
| Followed target is a folder | Applies the folder policy to the target. |
| Followed target is a file | Opens the folder containing the target. |
| Multiple ordinary files in one containing folder | Shows that folder for confirmation and makes one handoff if accepted. |
| Other multiple selections | Asks you to select one item or ordinary files in one containing folder. |
| Path ending in `/` | Requires a folder. A symbolic link with that spelling must lead to a folder even when the configured choice is to open the link's containing folder. |
| Cancel | Opens nothing. |

The interface uses English. Questions show the item's name, its containing
folder and the chosen terminal app. The home folder and locations inside
it appear with a leading `~`. Return takes the default button and Esc
cancels. If only one location is available, the question explains why. A
link question checks the target when you choose to follow it. The action
hands off the resolved physical location after applying the selection rule.

```
Where should Ghostty open?

Folder: Projects
In: ~/Downloads

            Cancel   Open in Parent   Open Inside
```

Path alerts show full paths and explain missing selections, missing link or
alias targets, overlong paths, inaccessible locations and destinations that
disappear. A path-length alert shows the path macOS was asked to resolve.
A link can cause this alert even when the displayed path looks short.
If macOS denies access, check the item's permissions in Finder's Get Info
window. For a protected folder such as Desktop or Documents, check the
separate Files & Folders grants for Shortcuts and the terminal app.
Finder aliases and symbolic links share a 32-hop limit. It includes mixed
chains, links in path prefixes and loops. Questions and alerts isolate
names and path components for right-to-left display. They escape invisible
controls such as line breaks and direction marks using forms like
`\u{202E}`. Edge spaces remain visible inside quotes, and supported emoji
and writing-system joiners stay as written.

The action checks the destination again before handing it to the verified
terminal app. If macOS hasn't confirmed the handoff within the deadline,
the alert says the window may still appear. A successful handoff is quiet.
Each terminal controls its windows, tabs, profile and shell working directory.
[Launch and path guarantees](SECURITY.md)

## Settings

Run the shortcut with no input and choose **Settings…**. Its heading shows
the running build. You can also reach Settings from a failed setup. Choose
a setting, select its value, and choose **Use** to save it or **Back** to
return without saving. Choose **Done** to close Settings. [Input setup](INSTALL.txt)

| Setting | Values | Default |
| --- | --- | --- |
| Terminal app | Terminal, or Ghostty, iTerm2 or kitty when installed | Terminal |
| When a folder is selected | Ask each time, Open inside, Open in parent | Ask each time |
| When an alias or link is selected | Ask each time, Follow it, Open where it is | Ask each time |

Term At Target verifies each terminal app's signing identity. Use Apple's
Terminal or a build signed by its terminal vendor. Settings identifies the
resolved application. Open a newly downloaded app once from Applications
before choosing it here. Term At Target refuses to hand kitty a path
containing `$` because kitty may expand it. It also refuses to hand Ghostty
a folder it cannot read because Ghostty may open your home folder instead.

Settings identifies unrecognised saved values so you can replace them.
Run `defaults read com.resoltico.TermAtTarget` to inspect the preference
domain from Terminal.

## Path input

The action accepts absolute POSIX paths, local file URLs, and native JXA
Path, NSString and NSURL values. Use `file:///path` or
`file://localhost/path` for text file URLs. The action decodes them once and
rejects other authorities, queries, fragments and percent-encoded slashes.
It also refuses relative paths, leading `~`, malformed Unicode, NUL and
direct `.` or `..` components. Relative components inside a symbolic-link
target follow filesystem semantics.

Shortcuts can supply a link's target, copy an item to a temporary path, or
discard an unavailable input. The action applies its rules to the item it
receives. Pass **Shortcut Input** directly into the JavaScript action to
avoid further conversion. [Installation and removal](INSTALL.txt)

## License

Term At Target is licensed under the [GNU Affero General Public License,
version 3 only](LICENSE) (`AGPL-3.0-only`). You may use it, including
commercially, and copy, modify and share it under those terms. It comes
without warranty. If you distribute the script or a modified version, keep
its notices and make the corresponding source available as the license
requires. The generated JXA names the source for its version.
Third-party material keeps its own license terms.
[Commercial licensing](LICENSE-COMMERCIAL.md)

## Project documentation

- [Contributing](CONTRIBUTING.md) covers source layout, development and builds.
- [Quality assurance](QA.md) describes verification and its limits.
- [Security](SECURITY.md) describes data boundaries and private reporting.
