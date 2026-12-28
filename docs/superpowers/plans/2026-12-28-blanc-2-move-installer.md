# Blanc 2's Side of the Move: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blanc 2.0's release holds everything Blanc 1.57 needs to move someone: a Windows move installer, a Mac ZIP, and Blanc 1's own update files.

**Architecture:** On Windows, a signed NSIS program carries Chromium's offline updater setup (Blanc's updater plus the browser). It installs, hands over the link type and shortcuts, opens Blanc 2, then removes Blanc 1's app. On the Mac the release adds a ZIP of the finished app. A release check refuses 2.x without Blanc 1's update files.

**Tech Stack:** NSIS 3, PowerShell and Node on hosted Windows runners, Chromium's `chrome/updater/win/signing/sign.py`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-28-blanc-1-to-blanc-2-upgrade-design.md`. Blanc 1's half is `2026-12-28-blanc-1-offers-blanc-2.md`.

## Global Constraints

- Work on `chromium/next`; run `refresh-source-map.py` in the same commit as any `chromium/blanc/` change, and check both lanes before pushing.
- Nothing here publishes. Signing runs need the owner's approval on GitHub, one by one.
- Blanc 1's data folder (`%APPDATA%\Blanc`) is only ever read.
- Order on Windows: install and check, hand over, open, remove. A failed install changes nothing and reopens Blanc 1. A failed hand-over leaves Blanc 1 installed.
- Names come from `chromium/windows/identity.md`; the publisher is Bananify Creative.
- The stable release commands (gate G6, due January 12) come first for Tasks 5 and 6.

## What Blanc 1.57 does (built December 28, 2026)

- Windows runs `Blanc-2-Move-<version>.exe --updated /S --force-run` from `%LOCALAPPDATA%\blanc-updater\blanc-2\pending`, then quits. The installer clears that folder when it is done, except for itself.
- The Mac hands the ZIP to the same native updater Blanc 1's own updates use. Its name needs `arm64` in it.
- Blanc quits once Windows says the installer started. If a page keeps Blanc open and the person clicks again, a second installer starts: only one may work at a time, and the other exits quietly.
- Linux counts Blanc 2 as installed when `/opt/bnfy/blanc/chrome` and `/usr/bin/blanc` can both run, and starts the second. The offer names a `blanc_<build>-1_amd64.deb` and a `blanc-<build>-1.x86_64.rpm` of one GitHub release.
- `node scripts/blanc-2-offer.mjs` on `main` writes the offer. For a rehearsal, a staging copy reads `BLANC_2_OFFER_URL`.

## Review Focus

1. Blanc 1 still has a page asking "Leave site?" or is slow to close: the installer waits, then closes it as Blanc 1's own updates do, and never deletes a running app (Task 2).
2. The PC loses power or restarts halfway: running the installer again finishes the move (Task 2).
3. Blanc 1 was installed in another folder, or a folder with other things in it: only files Blanc 1 installed are removed (Task 2).
4. Blanc 2 is already installed: it is kept, never downgraded, and the rest of the move still happens (Task 2).
5. Someone uninstalls Blanc 2 later: links don't point at a program that's gone (Task 3).

---

### Task 1: An offline installer that keeps updating

**Files:** Create `chromium/windows/offline-setup.ps1`, `chromium/windows/OfflineManifest.gup`. Modify `.github/workflows/chromium-windows-candidate.yml` (an `offline` input). Test: `chromium/tests/windows-offline-setup.mjs`.

**Interfaces, produces:** `offline-setup.ps1 -Setup UpdaterSetup.exe -Installer mini_installer.exe -AppId GUID -Version V -Output Blanc-Offline-Setup.exe`, around `sign.py --appid --installer_path --manifest_path`.

- [ ] **Step 1: Failing check**, on a clean runner with outbound network blocked: the setup exits 0; the browser is at its version; Blanc's updater is installed and knows the app id; with the network back, an update offered by the staging server installs. The control is the bare `mini_installer.exe`, which must fail the updater part.
- [ ] **Step 2–4:** Fail, implement, pass, first unsigned with `--disable_tag_and_sign` and the beta's identity, then with the stable build. **Step 5:** Commit.

### Task 2: The move installer

**Files:** Create `chromium/windows/move/blanc-2-move.nsi`, `chromium/windows/move/build.ps1`. Test: `chromium/tests/windows-move.mjs`, with the public Blanc 1.56.1 installer as its starting point.

**Interfaces, consumes:** Task 1's setup. **Produces:** `Blanc-2-Move-<version>.exe`; accepts and ignores the arguments electron-updater passes (`--updated`, `/S`, `--force-run`). Exit codes: 0 moved, 2 install failed and Blanc 1 reopened, 3 Blanc 2 installed but Blanc 1 kept. Log: `%TEMP%\blanc-2-move.log`, without addresses or names.

- [ ] **Step 1: Failing checks**, each from a fresh Blanc 1.56.1 install with a made-up profile:
  - After a move: Blanc 2 runs; `BlancURL`'s command names Blanc 2; Start menu, desktop and pinned `Blanc.lnk` point at Blanc 2 with its app id; Settings → Apps lists one Blanc; Blanc 1's app folder is gone; every file under `%APPDATA%\Blanc` has the same hash.
  - The offline setup replaced by one that fails: exit 2, registry and files as before, Blanc 1 running.
  - The link key made read-only: exit 3, both installed, Blanc 1 still opens links.
  - Blanc 1 open on a page that asks before closing: the move still finishes, and nothing in the app folder is removed while `Blanc.exe` runs.
  - Killed after the install, then run again: exit 0 and the same end state.
  - Blanc 1 in `D:\Tools\Blanc` beside `notes.txt`: `notes.txt` survives.
  - A newer Blanc 2 already installed: its version doesn't change.
- [ ] **Step 2:** They fail: no installer. **Step 3:** Implement. Four decisions to keep:
  - Find Blanc 1 through its uninstall entry's `UninstallString`, because `InstallLocation` is empty (seen in 1.54.0).
  - Don't run Blanc 1's uninstaller: it deletes `BlancURL`. Remove the files its installer wrote, its uninstall entry, `StartMenuInternet\Blanc`, the `RegisteredApplications` value, and `BlancHTML` with its `OpenWithProgids` values. Keep `BlancURL`.
  - Wait for `Blanc.exe` with the same loop as `build/installer.nsh`'s `customCheckAppRunning`.
  - Shortcuts: `WinShell::SetLnkAUMI` for the app id, then `SHChangeNotify`, without which the taskbar keeps the old button.
- [ ] **Step 4:** All pass on a hosted runner. **Step 5:** Commit.
- [ ] **Step 6: In the owner's Windows 11 VM**, with Blanc 1 chosen as the default browser and pinned to the taskbar by hand: links and the pin open Blanc 2, the pin and the window are one button, and both hold after Windows restarts. The default browser part passed on December 28 by registry alone (`~/blanc-vm-scripts/2up/route.ps1`); the pin and the restart have not been tried. If the pin fails, leave the shortcut step out and add a line to the design.

### Task 3: Blanc 2 knows it took over

**Files:** Modify the shell integration and setup patches for Windows (`chrome/browser/shell_integration_win.cc`, `chrome/installer/setup/uninstall.cc`), `chromium/windows/identity.md`. Test: `chromium/tools/windows-identity.test.mjs`, `chromium/tests/windows-move.mjs`.

- [ ] **Step 1: Failing checks.** After a move, Blanc 2 reports itself as the default browser and shows no "make default" prompt. Uninstalling Blanc 2 removes `BlancURL` only when its command names that install, as patch 0164 does for `blanc-import`.
- [ ] **Step 2–5:** Fail, implement for the release channel only, pass, refresh the source map, commit.

### Task 4: The Mac ZIP

**Files:** Create `chromium/release/mac-move-zip.mjs`. Test: `chromium/release/mac-move-zip.test.mjs`.

**Interfaces, produces:** `packMoveZip({app, output}) → {size, sha512}`; the name is `Blanc-<version>-mac-arm64.zip`, because electron-updater picks the Mac file by "arm64" in its name.

- [ ] **Step 1: Failing tests.** It refuses an app without a stapled ticket or with another team or bundle id; the ZIP unpacks to an app that passes strict deep `codesign` with the same code hash.
- [ ] **Step 2–4:** Fail, implement with `ditto -c -k --keepParent`, pass. **Step 5:** Commit.
- [ ] **Step 6:** Blanc 1's packaged updater installs it over a signed 1.57 on the Mac Studio. This is the first proof that Squirrel accepts Blanc 2 in Blanc 1's place.

### Task 5: 2.x releases carry Blanc 1's update files

**Files:** Create `chromium/release/blanc-1-files.mjs`. Modify the stable release command's draft and publish stages. Test: `chromium/release/blanc-1-files.test.mjs`.

**Interfaces, produces:** `collect({release, dir}) → string[]` downloads `latest.yml`, `latest-mac.yml`, `latest-linux.yml` and every file they name from the last Blanc 1 release, checked against its signed manifest; `requireBlanc1Files(assets)` throws, naming what's missing.

- [ ] **Step 1: Failing tests.** One file removed from the list throws with its name; a changed byte throws; the three files name nothing outside the list.
- [ ] **Step 2–4:** Fail, implement, pass; draft and publish both call `requireBlanc1Files`. **Step 5:** Commit.

### Task 6: The rehearsal

**Files:** Create `docs/chromium-replacement/2027-01-15-move-rehearsal.md`; update gates G3 and G4 in the readiness plan (1.57 public after the rehearsal, about January 16).

- [ ] Publish nothing: a staging offer (`BLANC_2_OFFER_URL`) names signed 2.0 files on a private draft or test host.
- [ ] Run the design's "What has to be proven" list from an installed, signed 1.57 on Windows 11, an Apple Silicon Mac, an Intel Mac, Ubuntu and Fedora. Record each with its build, evidence and result; say what wasn't checked.
- [ ] On a test repository laid out like 2.0.0's release, a 1.56.1 copy still reaches 1.57.
- [ ] Owner's checks: camera and microphone permissions, Touch ID passkeys, their own profile.
- [ ] 1.57 is released only when every row passes or the owner has waived it in writing.
