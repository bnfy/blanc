# Blanc for Windows and Linux: the stable update channels

December 21, 2026. Readiness gate G4, the Windows and Linux part (spec §8),
beside `2026-12-18-mac-stable-update-channel-design.md`. The Electron bridge
release and the rehearsal are separate pieces of G4.

`blanc_channel = "release"` becomes a build of its own on Windows x64 and on
Linux x64 and arm64: its own names, the embedded blocker engine, and updates
from Blanc's servers. The betas and previews compile and behave as before.
Everything an installed copy needs has to be in 2.0.0 itself: names, addresses,
keys and app ids. Rollout and withdrawal live on the server and can change later.

## Version numbers

Both use Chromium's four parts with the build number last, as the betas do
(`161.0.8219.970`), because the updater, apt and dnf all compare them. Stable
and beta builds share one count of build claims. `blanc_release_version`
(`2.0.0`) is the name people see; `blanc_release_build` is the last part.

## Windows

- **Updater:** the same Blanc Updater the beta installs (same ids, address and
  CUP key), so a PC with both has one updater. Only the browser's app id and
  the installer's name differ.
- **Names:** `chromium/windows/identity.md` has the table. The stable build
  shares no registry key, ProgID, folder or taskbar id with the beta, the
  preview or Electron Blanc.
- **Rollout:** the update server gives each installation a random place from
  0 to 99, which the updater sends back with each check. A hundred places are
  shared by every installation, so a place identifies no one. For each release
  the places are shuffled by an exact permutation, so 25% is exactly 25 places
  and the same people aren't first every time.

| Who asks | What they get |
| --- | --- |
| Rollout 0 | Nothing, whoever asks |
| A new installation, or **Check for Updates…** | The release, once its rollout is above 0 |
| A version that was withdrawn | The release at once, once its rollout is above 0 |
| Anyone else | The release when their place is within the rollout |

If the newest release is paused or withdrawn, new installations and withdrawn
versions get the newest earlier release that is neither. Nobody is ever offered
a lower version: Chromium's installer refuses one.

`cloudflare/update-worker/src/stable.json` holds the releases, newest first.
`chromium/release/windows-stable-channel.mjs` shows and changes it. A change
takes effect when the Worker is deployed and needs no key and no new build.

## Linux

- **Packages:** `blanc` as `.deb` and `.rpm` for x64 and arm64. This replaces
  the AppImage (owner, November 21, 2026; Linux fork design, decision 2).
- **Names:** `chromium/linux/identity.md`. The data folder is
  `~/.config/blanc-browser` and the keyring entry `Blanc Browser Safe Storage`,
  so neither is Electron Blanc's.
- **Its own repository:** `https://pkg.blanc.day/stable/`, with its own
  generations, beside the beta's at the root. Two reasons:
  - apt refuses *every* source when two files name the same repository with
    different key files, and each Blanc package installs its own key file. Beta
    packages already published can't be changed.
  - Publishing a beta never rewrites what stable users read.
- **Rollout on Debian and Ubuntu:** apt's own `Phased-Update-Percentage`. apt
  chooses by machine and version, on the machine, and nothing is reported back.
  A plain `apt install blanc` always gets the newest. The lowest value, 0,
  still lets about 1 machine in 100 upgrade (measured with apt 2.8.4).
- **Rollout on Fedora:** dnf has no phasing, so Fedora keeps the last fully
  released generation until the new one reaches 100%. The uploader reads the
  percentage from the signed apt index, so the two can't disagree, and records
  the generation Fedora stays on in the repository's pointer (`rpmGeneration`).
- **Changing a rollout** signs and publishes a new generation with the same
  packages, so generation numbers can run ahead of build numbers. The rollout
  is part of the owner's signed approval
  (`repository-approve.command --rollout=PERCENT`).
- **Withdrawing** takes two steps:
  1. Publish the last good packages again as a new generation. From then on
     nobody is offered the bad build, new installations included. A rollout of
     0 isn't enough: it lets some machines through and every new installation.
  2. Publish a higher build for the people who already have the bad one.
     Neither apt nor dnf installs a lower version by itself.

## Limits

- No withdrawn notice in the app on Windows or Linux. The Mac has one because
  Sparkle's feed can carry it; Chromium's updater and apt can't.
- Someone on an AppImage has to install the package once. Installing it needs an
  administrator, so the app can't do it silently. The bridge release has to ask.
- Taking over Electron Blanc's place on Windows (its files, its uninstall
  entry, its shortcut and the default-browser choice) belongs to the bridge.
- A rollback to Electron Blanc needs an installer that doesn't exist yet. It
  belongs to the rehearsal.
- The stable release commands don't exist: `windows-release.mjs` and
  `linux-release.mjs` accept only betas (G6).
- Blanc Player: the stable repository, its release command (`--stable`) and the
  hosted proof carry it. Player's own setup script, on `main`, adds stable's
  source unless either browser's is there. Player has no public release and
  the stable repository has no packages, so nothing is published. Stable Blanc
  has to be published before Player's first Linux release, because a computer
  with only Player would otherwise ask for a repository that doesn't exist.
  Blanc's one-click Player install on Linux stays off for both channels until
  its list of PackageKit origins is filled from a hosted run
  (`player_install_linux.cc`).
- The picture in the "make default" dialog still has "Blanc Beta" drawn in it
  (`settings_illustration.svg`, patch 0109).

## Checked so far (December 21, 2026)

- **Build files:** GN generates all three stable outputs. The Windows and Linux
  betas' build files are unchanged.
- **C++:** every changed file passes a syntax-only compile with the real flags
  of the stable and beta builds on Windows and Linux x64, and of the preview and
  beta on the Mac.
- **Full builds:** `BlancWinRelease` (67,233 steps, 1 h 14 min) and
  `BlancLinuxRelease` x64 (58,984 steps, 1 h 5 min) built from `f70bd7d6b` on the
  first try, with the betas' toolchain and only the arguments different. The
  build number is the placeholder 1 (`161.0.8219.1`). Both are unsigned test
  builds and were never uploaded. The betas' arguments and build flags didn't
  change. Logs: `~/blanc-evidence/stable-20261221` on the build server.
- **The Windows build's files:** every program is named Blanc, by Bananify
  Creative; setup registers `BlancHTM` and has no beta or preview name; the
  updater asks `blanc.day/update/win`; the pinned blocker engine is inside. The
  installer has the beta's file list, less 35 old version manifests left in the
  beta's output folder. It has not been installed or started on Windows.
- **The Linux packages:** `blanc` as `.deb` and `.rpm`, in `/opt/bnfy/blanc`, with
  the `https://pkg.blanc.day/stable/` source, Blanc's key and the pinned blocker
  engine; the beta's file list but for the desktop file's name.
- **The Linux build running:** started from the unpacked `.deb` on the build
  server's virtual display, it loaded a local page, refused an EasyList address
  and showed Settings. The sandbox was off for that run, because Ubuntu allows it
  only for an installed copy, so the sandbox isn't shown for this build.
- **apt 2.8.4:** beta and stable at one address are refused; with stable's own
  address both work. apt follows the phased index Blanc's own code builds.
- **dnf:** the Fedora hold passes against the repository Worker's code, not yet
  with dnf itself.
- **Not checked:** arm64 packages, an installed stable build, or a real update.

## Found in the first stable build, and fixed (patches 0152 and 0153)

Seen in Settings › About on Linux. The owner asked for both fixes the same day.

- **Version:** About showed `161.0.8219.1`. A release now shows its own version,
  2.0.0, on every platform; the Runtime row and `chrome://version` keep
  Chromium's. The number comes from `blanc_release_version`, compiled into
  `//blanc:release_version`. It isn't a generated flag header, because the
  Windows and Linux nights refuse to build when one appears.
- **Build row:** Linux showed an empty `()`. It now gives the build number, the
  version's last part, as Windows does. The betas get this too.
- **"Version & security":** the row opened a notice saying "Not released" and
  "unsigned development build", in the betas as well. It now shows only in
  private previews. "Get help with Blanc" stays.
- **Channel (Linux):** Chromium called every unbranded build's channel unknown.
  The Linux release now says stable (`channel_info_posix.cc`), however it was
  started. An unknown channel gets unfinished extension APIs, allows policies
  from the command line and uses the push service's staging server. Chromium
  also stopped the browser when an unbranded stable build showed its logo, as the
  Extensions page does (`current_channel_logo.cc`); that is fixed with it.
- **Channel (Windows and Mac, patch 0153):** the same, in `install_util.cc` and
  `channel_info_mac.mm`. The Windows flag is a plain define on `install_static`,
  because that library is built in more than one toolchain and a generated flag
  header there could make the nights refuse. Blanc doesn't take the names
  Chromium keeps for Chrome on that channel: the "Chrome Apps" folder on a Mac
  (`apps_folder_support.mm`) and the capability name for the network service's
  data on Windows (`chrome_content_browser_client.cc`).
  Chromium's network sandbox is off on Windows by default, so that name isn't in
  use yet. Checked in the unpacked Windows release, against the installed beta;
  the Mac files compile with the release's flags, and there is no stable Mac
  build to run yet.
- **Betas** still report no known channel, by choice.
