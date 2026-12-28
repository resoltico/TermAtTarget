# Term At Target

Term At Target opens Terminal, Ghostty, iTerm2 or kitty from Finder. Select a
file to open the folder it lives in, or select a folder to open inside it or
one level up. You can also choose whether to follow a Finder alias or a
symbolic link that Shortcuts passes to the action.

## Install

Open the [latest GitHub release](https://github.com/resoltico/TermAtTarget/releases/latest).
Under Assets, download `Term-At-Target.jxa` and use `INSTALL.txt` from that
same page for verification, first-time setup, updates and removal.
Select the version tag on the release page for the matching README.

Install the Quick Action in Shortcuts without an Apple Account or iCloud.
The script targets macOS 12.3 and later. Check the release's test reports for
the macOS builds and terminal app versions actually tested.
[Verification scope](QA.md#verification-limits)

## Build and install from source

The rest of this README describes this source checkout. Follow
[Building from source](CONTRIBUTING.md#build-from-a-checkout), then use the
[checkout installation guide](INSTALL.txt) with the script you built.

## What opens where

After setup, Control-click a file or folder in Finder and choose
**Quick Actions > Term At Target**. To choose a folder without a Finder selection
or change settings, open the shortcut in Shortcuts and click **Run**.

Finder's path bar already offers commands to open a Terminal window or tab
at a folder. Term At Target also supports other terminal apps and lets you
choose how to open from the selected item.
[Apple's Finder path bar commands](https://support.apple.com/guide/terminal/trmlb20c7888/mac)

| Input | Behaviour |
| --- | --- |
| No input | Choose **Choose Folder…** to pick a folder or **Settings…** to change your saved choices. If a setting is unrecognised or the selected terminal app is missing or unverified, the prompt offers **Settings…** and **Cancel**. |
| One file | Opens the folder containing the file. |
| One folder or package | Asks whether to open inside it or one level up unless you've chosen a default in Settings. The Mac's root folder (`/`) opens directly. |
| One Finder alias | Asks whether to follow it or open the folder where the alias is stored unless you've chosen a default in Settings. You can open the alias's folder even if its original item is missing. |
| One symbolic link | When Shortcuts passes the link itself, the same choices apply as for an alias. When Shortcuts passes the item it points to, the normal file or folder rule applies. |
| Followed target is a folder | Treats that folder as the selected folder. |
| Followed target is a file | Opens the folder containing the target. |
| Multiple ordinary files in the same folder | Shows the folder for confirmation. Choose **Open Folder** to open it once. |
| Other multiple selections | Asks you to select one item or ordinary files in one containing folder. |
| Cancel | Opens nothing. |

The interface uses English. Questions show the item's name, its containing
folder and the chosen terminal app. The home folder and locations inside
it appear with a leading `~`. Return takes the default button and Esc
cancels. If only one location is available, the question explains why.

```
Where should Ghostty open?

Folder: Projects
In: ~/Downloads

            Cancel   Open in Parent   Open Inside
```

The action checks the actual destination folder before asking the verified
terminal app to open it. Each terminal controls whether it opens a tab or a
window. The terminal's startup settings can affect the working directory.
If an alert says the window may still appear, check before running the
shortcut again. See the installation guide for help with access errors and
other alerts.
[Launch and path guarantees](SECURITY.md)

## Settings

Open the shortcut in Shortcuts, click **Run**, then choose **Settings…**.
Its heading shows the running build. You can also reach Settings from a
setup alert. Select a setting and choose **Change…**, then pick a value.
Choose **Use** to save or **Back** to return without saving. Choose **Done**
to close Settings. [Checkout input setup](INSTALL.txt)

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

A path ending in `/` must name a folder. A symbolic link passed with
that ending must lead to a folder even when the action opens the folder
containing the link. For other links, the action checks the target when it
follows the link.
Finder aliases and symbolic links share a 32-hop limit, including mixed
chains and links along the path.

Shortcuts can supply a link's target, copy an item to a temporary path, or
discard an unavailable input. The action applies its rules to the item it
receives. Pass **Shortcut Input** directly into the JavaScript action to
avoid further conversion. [Checkout installation and removal](INSTALL.txt)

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
