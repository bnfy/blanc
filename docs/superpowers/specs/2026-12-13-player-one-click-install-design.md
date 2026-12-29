# One click installs Blanc Player from Blanc's protected-video notice

Status: design for the owner's approval (December 13, 2026). Amends decision 1
and a non-goal of
`docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md`,
and changes how Blanc Player ships on Linux
(`docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md`).

## Why

Blanc 2.0 and Blanc Beta (the Chromium fork) don't play protected video; Blanc
Player does. Today, when a page asks for protected playback and Player isn't
installed, the notice's **Get Blanc Player** opens `blanc.day/player`, and the
person downloads an installer, runs it and comes back. The owner wants that to
be as seamless as possible (December 13, 2026): Blanc installs Player itself.

Owner decisions, December 13, 2026:

1. **One click, not none.** Player installs when the person clicks the notice's
   install button. Nothing installs just because a page asked for protected
   video: that signal also fires for ad players and sites probing what the
   browser supports, Player is 160 to 175 MB, and Blanc would contact GitHub
   without a click.
2. **On Linux, Player becomes a package in Blanc's own repository**
   (`pkg.blanc.day`), now, rather than Mac and Windows going first. Blanc's own
   AppImage was refused at launch in the owner's Ubuntu 26.04 VM
   (`docs/linux-appimage-troubleshooting.md`): recent Ubuntu blocks the user
   namespaces Chromium's sandbox needs unless an AppArmor profile allows the
   app, Blanc won't start without its sandbox, and an AppImage can't install a
   profile. A package can. On Linux the install is one click plus the system's
   password prompt.
3. **How it's built is Claude's call.** On Mac and Windows, Blanc reads a small
   signed install file on blanc.day (approach 2 below).

Claude's calls the owner can still correct:

- The install file's signing key is new and made by the owner with a one-time
  command, and the step that writes and signs the install file goes into
  `scripts/release-player.sh` (bnfy/blanc#1959) before Player's first release.
- Player's releases stop publishing an AppImage (see "Player's Linux package").

This replaces the handoff spec's decision 1 ("Blanc never downloads or runs an
installer") and its non-goal "Downloading or installing Player from inside
Blanc". Its rule "nothing leaves Blanc without a click" still holds: the click
on the install button is what sends anything.

## Goals

- On a Mac (Apple Silicon) and Windows (x64), one click on the notice
  downloads Player, checks it, installs it and opens the page in it, without
  the person leaving Blanc or answering a system prompt.
- On Linux (x64), one click installs Player from Blanc's repository; the
  system asks for the person's password once.
- The person sees progress in the notice and can cancel.
- Nothing Blanc can't prove came from Bananify Creative is ever opened.
- If the install fails, the person still has a way forward
  (`blanc.day/player`).
- Player on Linux starts with its sandbox on current Ubuntu, Debian and Fedora.

## Non-goals

- Updating Player from Blanc. Player updates itself from `bnfy/blanc-player`
  on Mac and Windows, and from Blanc's repository with the system's updates on
  Linux.
- Uninstalling Player from Blanc.
- Installing on machines Player isn't built for: Linux arm64, Windows on Arm,
  Intel Macs. There the notice keeps today's **Get Blanc Player** link.
- Private tabs. The notice there offers only **Not now**, unchanged.

## Anti-goals: this fails if

- anything is downloaded or installed without the person's click on the
  install button;
- Blanc opens or runs a Mac or Windows download whose size and SHA-256 it
  hasn't checked against the signed install file, and whose Apple or Windows
  code signature it hasn't checked;
- on Linux, Blanc installs a `blanc-player` package from anywhere but Blanc's
  signed repository;
- an install that fails, or is cancelled, leaves a half-installed Player that
  Blanc then counts as installed;
- the install asks for an administrator password on Mac or Windows;
- Player's install file, packages or download go public before Player's first
  release (see "Going public").

## Approaches considered

1. **Ask GitHub for Player's latest release, then check Apple's or Windows'
   signature.** No new pieces. Rejected: GitHub limits signed-out API calls to
   60 an hour per address, which shared networks reach, and blanc.day couldn't
   hold back a bad release.
2. **Chosen for Mac and Windows: a signed install file on blanc.day.** One file
   lists Player's version and, per platform, the download address, size and
   SHA-256, signed with a new Blanc key whose public half is compiled into the
   fork. blanc.day decides which version is offered (a bad release is held back
   by republishing the previous file). Cost: one new key, one more signed file
   per Player release.
3. **Each platform's own install machinery.** Rejected for Mac (it has none) and
   Windows (Blanc Beta's updater would need Player repackaged as CRX3). **Chosen
   for Linux**, by the owner's decision 2: Blanc's repository already signs and
   serves Blanc Beta's packages, and PackageKit installs from it.

## Design

### The install file (Mac and Windows)

`https://blanc.day/player-install.json`, with a detached signature at
`https://blanc.day/player-install.json.sig`:

```json
{
  "schemaVersion": 1,
  "version": "1.56.0",
  "files": {
    "mac-arm64":   { "url": "https://github.com/bnfy/blanc-player/releases/download/v1.56.0/Blanc-Player-1.56.0-arm64-mac.zip", "size": 0, "sha256": "…" },
    "windows-x64": { "url": "https://github.com/bnfy/blanc-player/releases/download/v1.56.0/Blanc-Player-Setup-1.56.0.exe", "size": 0, "sha256": "…" }
  }
}
```

- The signature is Ed25519 over the file's exact bytes (base64 in the `.sig`
  file). The key is new, **Blanc Player Install Signing**, kept in 1Password
  (Dev) like the Sparkle key, made by the owner with a one-time command that
  prints only the public half. The public half is a constant in the fork.
  Chromium's BoringSSL has `ED25519_verify`. (Claude's call; the builder may
  pick another Chromium-supported scheme if it fits better, keeping one key
  held only in 1Password.)
- Addresses must start with
  `https://github.com/bnfy/blanc-player/releases/download/`; Blanc refuses any
  other. Redirects to GitHub's download host are allowed.
- `scripts/release-player.sh` writes the file from the published assets and
  signs it after reading the draft back, through `op`, never printing the key.
  It is a release output, not yet on the site.
- It reaches blanc.day in the same website PR that names the release in
  `site/src/data/blanc-player.json`, so making `/player` public and offering
  one-click install are one change. Until then the address answers 404.

### The notice

Wording is Claude's proposal for the owner to approve:

| State | Title / body | Buttons |
| --- | --- | --- |
| Player missing, machine supported | unchanged | **Not now**, **Install Blanc Player** |
| Player missing, machine not supported | unchanged | **Not now**, **Get Blanc Player** (today's link) |
| Installing | **Installing Blanc Player…** and a progress bar with the percent | **Cancel** |
| Failed | **Blanc Player couldn't be installed.** | **Not now**, **Try again**, **Get it from blanc.day** |
| Installed | the page opens in Player, as **Open in Blanc Player** does today | none |

- One install runs at a time, in the browser process, not tied to a tab.
  Every notice shows the same install's state; a click in another tab joins it.
- Moving on doesn't cancel it (Claude's call). The notice only shows on the
  active tab while it shows the page that asked for protected video, so a
  person who switches tabs or navigates stops seeing progress; the install
  keeps going, and its progress and **Cancel** show again on any notice.
- Cancel, quitting Blanc or closing the last window stops the install and
  deletes what was downloaded.
- When it finishes, Blanc hands to Player only the page in the tab where
  **Install** was clicked, and only if that tab still shows a page of the same
  site (Claude's call). Otherwise nothing opens; the next notice offers
  **Open in Blanc Player**. The tab stays open, as with **Open in Blanc
  Player** today (`OpenProtectedMedia` never closes it). **Always for site**
  is not set by an install.
- The notice lives in the Island (`chromium/blanc/island/host.js`, the
  `protectedMedia` snapshot) and `chromium/blanc/browser/ui/protected_media.inc`.

### Installing on a Mac (Apple Silicon)

- Fetch the install file, then the `-mac.zip` it names (Player's updater zip,
  already published), in the browser process with `network::SimpleURLLoader`
  through the system network context: no cookies or profile data, not in
  Downloads. Caps: 64 KB for the install file; the package's `size`, under
  400 MB. Write to a new folder under the browser's temp directory, removed
  when the install ends either way. Size and SHA-256 must match first.
- Unpack with `ditto -x -k`, which keeps the code signature.
- Check `Blanc Player.app` with `SecStaticCodeCheckValidity`
  (`kSecCSStrictValidate | kSecCSCheckAllArchitectures |
  kSecCSCheckNestedCode`) against `anchor apple generic and identifier
  "me.bnfy.blanc.player" and certificate leaf[subject.OU] = "XYGUCY4498"`, and
  run a Gatekeeper assessment (`SecAssessmentCreate`, what `spctl --assess`
  does) so a notarization failure stops it.
- Move it to `/Applications` when the person can write there, else
  `~/Applications` (created if needed). A `Blanc Player.app` already at the
  destination is replaced only after the new copy passed its checks.
- Register it with LaunchServices (`LSRegisterURL`) so detection finds it at
  once. No quarantine attribute is set, because Blanc fetched it itself; the
  checks above are the ones Gatekeeper would have made.

### Installing on Windows (x64)

- Fetch the install file and `Blanc-Player-Setup-<version>.exe` as on the Mac.
- `WinVerifyTrust` must pass, with the signer's name `Bananify Creative` (as
  `trust_receipt.inc` checks Blanc's own).
- Run it with `/S`: Player's installer is per-user, so it needs no
  administrator prompt. Wait for it to exit (at most 5 minutes) and require
  exit code 0.
- `RefreshBlancPlayer()`; detection reads the uninstall entry the installer
  wrote.

### Installing on Linux (x64)

Blanc asks PackageKit, over the system D-Bus, to install `blanc-player` from
Blanc's repository. Blanc Beta's own `.deb` and `.rpm` already add that
repository to the system.

- **Install** is offered on x64 when PackageKit
  (`org.freedesktop.PackageKit`) is on the system bus; otherwise the notice
  keeps **Get Blanc Player**.
- On the click: refresh the package lists, resolve `blanc-player`, and require
  the result to come from Blanc's repository (the builder confirms how each
  backend names the origin; a same-named package from elsewhere is refused).
  Then `InstallPackages` with `ONLY_TRUSTED`, so apt and dnf check the
  repository's signature. The system shows its own password prompt.
- Progress comes from the transaction's percentage; **Cancel** cancels the
  transaction.
- Then `RefreshBlancPlayer()`; the package's desktop entry, with
  `StartupWMClass=blanc-player`, is what detection already looks for.
- When the package can't be found (Blanc Beta installed from the tarball, so
  no repository is set up), the person declines the password prompt, or
  PackageKit fails, the notice shows the failed state, whose **Get it from
  blanc.day** leads to instructions for adding the repository.

### Player's Linux package

Player's Linux release becomes `blanc-player` `.deb` and `.rpm` packages for
x64, built by the native workflow's `player-linux` job from the same source and
ECS runtime, and published to Blanc's repository.

- It installs Player's ECS build with Blanc's launcher
  (`scripts/ecs-linux-launcher.cc`, which loads the Widevine pieces) as the
  program the desktop entry runs.
- It starts with its sandbox on default Ubuntu 24.04 and 26.04, Debian 12 and
  Fedora: electron-builder's package already installs an AppArmor profile on
  Ubuntu 24 and later (`templates/linux/after-install.tpl`); the builder makes
  sure that profile covers the program that starts the sandbox, and that
  nothing ever runs it without one.
- Player's own updater stays off when Player was installed from a package:
  updates come from the repository with the system's updates.
- Installed by itself (downloaded from GitHub or blanc.day), the package adds
  Blanc's repository the way `blanc-beta`'s does, so it gets updates; with
  both installed there is still exactly one working repository source.
- It carries an AppStream file, and the repository's DEP-11 catalog lists it,
  so Ubuntu's App Center shows Player and its updates.
- Player's GitHub release carries the two packages instead of an AppImage
  (Claude's call): the AppImage may not start on current Ubuntu, and a second
  Linux path would need its own updates and checks. The release's checksums,
  Sigstore signature and provenance cover them like every other file.

### Blanc's repository carries Player

The repository tooling on `chromium/next` (`chromium/linux/repository/`, the
owner commands in `chromium/linux/owner/`) is built around `blanc-beta` alone:
its file names, its version numbers, the two-builds-by-two-architectures
layout, and a tree's generation equal to Blanc Beta's build number.

- Every published tree carries the newest approved build of each package,
  `blanc-beta` (x64 and arm64) and `blanc-player` (x64), so publishing either
  makes a new generation that keeps the other's packages.
- Generation numbers are never reused; the builder decides how a Player
  publication numbers its generation (for example, by claiming the next desktop
  build number in `chromium/release/build-reservations.json`).
- Signing stays the owner's, on the owner's Mac: Player's RPMs, the apt
  `Release` and the RPM metadata, as for Blanc Beta. Staging comes first, with
  an update proof that installs Player, then production.
- `release-player.sh` drives Player's Linux publication through those owner
  commands; it never holds the repository key.

### Going public

- Release and beta builds offer **Install Blanc Player** only once
  `kBlancPlayerPublic` is true, like the rest of the Player notice. Betas keep
  today's notice until then.
- `blanc-player` reaches production `pkg.blanc.day` with Player's first
  release; until then it is only on staging.
- The install file goes on blanc.day in the website PR that makes `/player`
  public. `test/unit/site-blanc-player.test.js` gains a check that the install
  file exists only when the site data names a release, and that its version,
  addresses, sizes and hashes equal the release's.
- `/player`'s Linux line changes from the AppImage to the package and the
  repository, with its claims ledger.

### Order of work

1. The repository carries a second package (`chromium/next`).
2. Player's Linux packages, the install file and its key, in Player's release
   (`release-player.sh` and the native workflow on `main`, in #1959 or a PR
   after it).
3. Player's first release, run by the owner. It waits for steps 1 and 2.
4. The website PR that makes `/player` public and publishes the install file.
5. One-click install in the fork (`chromium/next`), then `kBlancPlayerPublic`
   turned on in the next beta.

### Testing

- The install file's parsing and signature check are plain C++ with a unit
  test the fork runs with the system compiler, like `typed_https_fallback`
  (`chromium/tools/*.test.mjs`).
- Suite scenarios on prototype builds, through the test hooks
  (`blanc::BlancTestLaunch()`): a local install file signed by a test key, a
  stand-in package and a stand-in PackageKit, with the platform checks
  replaced, covering progress, cancel, a bad signature, a wrong SHA-256, a
  refused password prompt, a failed install and a successful handoff. Test
  keys and overrides are compiled out of beta and release builds.
- Player's package: the native workflow installs it on hosted Ubuntu 24.04
  with `kernel.apparmor_restrict_unprivileged_userns=1` (the default the
  validation run had to switch off), Debian 12 and Fedora, and plays protected
  video in it with `test/desktop/player-drm-smoke.mjs`.
- A native check per platform installs the real Player through Blanc's notice
  and opens a protected page in it: on the Mac Studio, and on hosted Windows
  and Ubuntu runners through `run-native-check.mjs`, against staging before
  the release and production after it.

## Left to the builder

- Exact Island markup and progress drawing, within the table above.
- Timeouts beyond those named, and retry of a dropped download (none needed).
- How the Player package's maintainer scripts and the AppArmor profile are
  written, within the constraints above.
- How the repository tooling generalizes from one package to two.
- Splitting the work into PRs and patches.
