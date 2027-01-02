# L3 hand check: Blanc Beta updating from the staging repository in the owner's Ubuntu VM

L3 Task 8 Step 2 (docs/superpowers/plans/2026-11-21-linux-fork-l3.md), the `hand-check` stage of
release `chromium-beta-linux-158.0.8127.906`. Run on November 22, 2026 (22:12–22:30 US Eastern)
in the owner's Parallels VM **Ubuntu 26.04 ARM64** (GNOME on Wayland) by Claude, at the owner's
request, the same way as `hand-checks-l1.md` and `hand-checks-l2.md`: commands through `prlctl
exec`, clicks and keys as real kernel input from a uinput device, screens read from a read-only
macOS capture of the Parallels window. The owner's Mac mouse and keyboard were never used.
Parallels Tools asked for an administrator password to update itself; it was cancelled, not
answered, and its agent was paused for the check and resumed afterwards.

**Builds.** `B-1` is 158.0.8127.905 (proof only), `B` is 158.0.8127.906, both from source
`a52e29005d6237c405ddcc2afd3b0f216c8b390b`. The `B-1` package `blanc-beta_158.0.8127.905-1_arm64.deb`
had SHA-256 `d1ca2ea95c2fae7abdcfc7477618fc8bdf15d218561fa066c94b1eb1c2668c5f` inside the VM, the
hash in the owner-signed `approved-packages.json`, whose signature verified there against
`chromium/linux/keys/blanc-repository.asc` (fingerprint 50D3 6197 4F47 7C8C 87E1 17BD 95AE 97AB CACF EE6C).
**Staging** was generation 906, digest `32459e866305910dad7bac5881b458580e4841f8b8a4c247477c166de25fce93`,
before and after the check.

## Results

| # | Check | Result |
|---|---|---|
| 1 | Install `B-1` from its verified `.deb` | Pass. `apt-get install` added `/etc/apt/sources.list.d/blanc-beta.list` (`https://pkg.blanc.day/deb stable main`, `signed-by=/usr/share/keyrings/blanc-beta.gpg`) and the daily cron job; `blanc-beta --product-version` read 158.0.8127.905. |
| 2 | Production source off, staging's on | The production list was set aside and `deb [arch=arm64 signed-by=/usr/share/keyrings/blanc-beta.gpg] https://pkg-staging.blanc.day/deb stable main` added. `apt-get update` verified staging's `InRelease` with the package's own keyring; `apt-cache policy blanc-beta` showed 906-1 as the candidate from staging. |
| 3 | The desktop offers `B` | **Partial: see below.** Ubuntu 26.04 does not install Software Updater (`update-manager`), so the plan's check cannot apply as written. PackageKit, which the desktop's update tools read, lists `blanc-beta;158.0.8127.906-1;arm64;blanc-stable-main` among its 186 updates. App Center's Manage page listed 13 updates and **not** Blanc Beta: it shows only updates it can match to an app, and it matches by package name from the AppStream catalog (DEP-11) that a repository publishes. Blanc's repository publishes none, and the `blanc-beta.appdata.xml` the package installs names no package. With a local DEP-11 entry naming `Package: blanc-beta` (experiment only, removed afterwards), App Center listed **Blanc Beta 158.0.8127.905-1 → 158.0.8127.906-1** with an Update button. `apt` (`sudo apt upgrade`) offers and installs it. |
| 4 | Restart to update | Pass. With 905 running (launched with `--check-for-update-interval=10`, as the hosted proof does, because Chromium polls the installed version every 2 hours by default), `apt-get install --only-upgrade blanc-beta` installed 906 from staging. About 40 seconds later the Island showed **Restart to update** beside the address. A real click relaunched Blanc: new browser process (pid 1124442 → 1134328, `/opt/bnfy/blanc-beta/chrome`, installed version 158.0.8127.906), both restored tabs back, no update button. |
| 5 | Dock icon | Pass. One Sunrise icon, before and after the relaunch. |
| 6 | Keyring prompt | Pass. None appeared; the key is stored through the desktop's Secret portal (`os_crypt.portal.prev_init_success: true`). |
| 7 | Default browser | As in L1. `gio mime x-scheme-handler/https` names `blanc-beta.desktop` because it is the only registered browser (Firefox's snap registers none); nothing was written to `~/.config/mimeapps.list`. |
| 8 | Screen sharing | Pass, as in L2. A local page called `getDisplayMedia` on a click; Blanc's picker offered Blanc Tab, Window and Entire Screen; Window handed over to GNOME's Share Screen portal, which listed "Share check - Blanc" with the Sunrise icon; Share gave the page a live `window` track; the Island showed its red screen-sharing chip and GNOME its indicator; Stop sharing ended the track and cleared both. |
| 9 | Restore | Staging's list removed and the production list put back; `apt-get purge blanc-beta` removed the program, its source list and cron job; the test profile was deleted; Parallels' agent resumed. |

## App Center and DEP-11

Ubuntu's own packages get their catalog entries from DEP-11 files the archive publishes beside the
package lists (`main/dep11/Components-<arch>.yml.gz`, fetched by apt into `/var/lib/swcatalog/yaml`).
For App Center to list Blanc's updates on Ubuntu 26.04, the repository must publish one for
`blanc-beta` and sign it in `Release`. This is a repository change only: no package changes, and once
it is published App Center shows the next update to every existing install. It does not affect this
first release, which nobody updates to. Until then the Download page's update wording must not
promise that the desktop lists Blanc's updates on Ubuntu 26.04.

Screens: `chromium/reports/l3-hand-check/` (App Center without and with the DEP-11 entry, Restart
to update, after the relaunch, screen sharing live).

## 909: the first update, with App Center (November 23, 2026)

The same VM, the same way, for release `chromium-beta-linux-158.0.8127.909` (Chromium
158.0.8127.37, source `b82e4fab7`): `B-1` is 908 (`blanc-beta_158.0.8127.908-1_arm64.deb`,
SHA-256 `d68902cf4d9f175c5b2d2d2c286233ebdeddfc4e8e18b45b9c7f7a092055e7ee`, the hash in the
owner-signed approval, verified in the VM), staging generation 909, digest
`7dc9f99f87d48f40e57810baab839ec5a5336642aa3e13c47e90e104adf0eb45`. The VM's clock had fallen
10½ hours behind while suspended, so apt first refused staging's `Release` as not yet valid; it
was set from the Mac before the check.

| # | Check | Result |
|---|---|---|
| 1 | Install 908, staging source | Pass. 908 installed; apt verified staging's `InRelease` and offered 909. |
| 2 | **App Center offers the update** | **Pass.** apt fetched Blanc's DEP-11 catalog with the package lists (`…dep11_Components-arm64.yml.gz`), AppStream reported `blanc-beta.desktop` → `Package: blanc-beta`, and App Center's Manage page listed **Blanc Beta 158.0.8127.908-1 → 158.0.8127.909-1** with an Update button — from the repository's own catalog, with nothing added by hand. |
| 3 | Restart to update | Pass. With 908 running (`--check-for-update-interval=10`), apt installed 909 from staging; the Island showed **Restart to update**; a real click relaunched Blanc (pid 1336612 → 1346409, started after the upgrade), both tabs restored, no update button. |
| 4 | Dock, keyring | Pass. One Sunrise icon before and after; no keyring prompt, Secret portal in use. |
| 5 | Screen sharing | Pass, as in L2: Window through GNOME's portal gave a live `window` track with the Island's chip and GNOME's indicator; Stop sharing ended it and cleared both. |
| 6 | Restore | Staging list removed, `apt-get purge blanc-beta` (removed the program, source, key and cron job), test profile deleted, Parallels' agent resumed. |

Getting here took two repository fixes found by this release's checks: the update proof's
staging copy now captures a by-hash file the two architectures share once (c45d61473), and the
repository publishes the catalog under its plain name `Components-<arch>.yml` as well as `.gz`,
because apt only fetches an index whose plain name `Release` lists (5537dcf13). Staging, which
had generation 909 without the plain name, was reset to 906 with the owner's approval and 909
re-signed and re-staged.

Screens: `chromium/reports/l3-hand-check-909/`.

## 912: the first Chromium 159 beta (November 26, 2026)

The same VM, the same way, for release `chromium-beta-linux-159.0.8154.912` (Chromium
159.0.8154.33, source `afd08df8d`): `B-1` is 911 (`blanc-beta_159.0.8154.911-1_arm64.deb`,
SHA-256 `053b09629eef371aa203c7ac91d3f96f0dad46ef0a495a24b4451cb706e9ccc9`, the hash in the
owner-signed approval, verified in the VM), staging generation 912, digest
`129df1b4c9c11e195b624e6c95f966ed6d169fba2ff53bbb5074af6e9984d6fa`.

| # | Check | Result |
|---|---|---|
| 1 | Install 911, staging source | Pass. 911 installed; apt verified staging's `InRelease` and offered 912, and PackageKit (which App Center reads) listed the 912 update. |
| 2 | Restart to update | Pass. With 911 running, apt installed 912 from staging; the Island showed **Restart to update**; a real click relaunched Blanc (pid 21218 → 31416, started 00:41:14, after the upgrade) with no update button. |
| 3 | Dock, keyring | Pass. One Sunrise icon before and after; no keyring prompt. |
| 4 | Restore | Staging list removed, `apt-get purge blanc-beta`, test profile deleted, Parallels' agent resumed. |

Not repeated by eye this time: App Center's own Manage page (PackageKit offered the update it
reads, and the repository's DEP-11 catalog is unchanged since 909) and screen sharing (no change
to the portal or capture code since 909).

Screens: `chromium/reports/l3-hand-check-912/`.

## 915: Open With opens local pages (November 28, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-159.0.8154.915` (Chromium 159.0.8154.33, source `83a118d5b`): `B-1` is 914
(`blanc-beta_159.0.8154.914-1_arm64.deb`, SHA-256
`e2ab388e2880abf9a4c3a18430083614cfe990ffddee74e3c72f98a006f6ea31`, the hash in the owner-signed
approval, verified in the VM), staging generation 915, digest
`02775a9bf8347286bdce5dc3019220f227853653ef587e8059c982e159897fbf`.

| # | Check | Result |
|---|---|---|
| 1 | Install 914, staging source | Pass. 914 installed; apt verified staging's `InRelease` and offered 915. |
| 2 | Restart to update | Pass. With 914 running, apt installed 915 from staging; the Island showed **Restart to update**; a real click relaunched Blanc (started 14:00:55 before, 14:02:05 after) into 915 with no update button. |
| 3 | Open With into the running browser (#1630, patch 0120) | Pass. `blanc-beta --user-data-dir=<the same profile> <file>/index.html` opened the page as a second tab of the same browser process, no new window. Inline and neighboring scripts ran and the neighboring image loaded; a module script and `fetch()` of a neighboring file did not (Chromium's `file://` rules). A real click on the page's button worked on the second try (the first focused the page). |
| 4 | Dock, keyring | Pass. One Sunrise icon before and after; no keyring prompt. |
| 5 | Restore | Staging list removed, `apt-get purge blanc-beta`, test profile and page deleted; the VM's existing `~/.config/blanc-beta` was never used. |

The VM's clock had to be set again after resuming: apt refused staging's `Release` as not yet
valid until it was. `prlctl exec` passes `bash -c '…'` arguments unquoted, so run steps from
script files in the shared folder.

Screens: `chromium/reports/l3-hand-check-915/`.

## 918: the top of the page takes clicks with Auto-hide on (November 29, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-159.0.8154.918` (Chromium 159.0.8154.33, source `18a444031`): `B-1` is 917
(`blanc-beta_159.0.8154.917-1_arm64.deb`, SHA-256
`e6d7eb73f469171b6478b86d45ec26c177e4e254c9b78a96040cf9bd75e7539b`, the hash in the owner-signed
approval, verified in the VM), staging generation 918, digest
`467d11df42d83348e22132f659950d5cf81f4b0dc4236d96b3375230f07880eb`.

| # | Check | Result |
|---|---|---|
| 1 | Install 917 over the VM's public 915, staging source | Pass. 917 installed; apt and PackageKit verified staging's `InRelease` and offered 918. |
| 2 | Restart to update | Pass. With 917 running (started 16:59:41), apt installed 918 from staging; the Island showed **Restart to update**; a real click relaunched Blanc (started 17:02:55, the old executable deleted) into 918 with no update button. |
| 3 | Auto-hide top band (#1808, patch 0122) | Pass. With Auto-hide on (float) and the Island hidden, real clicks at three points along the top band (below the Island's middle and left, and at the top edge) reached a text field on a local test page; public 915 missed all three that morning. Log: `autohide-top-band-918.log`. |
| 4 | Dock, keyring | Pass. One Sunrise icon before and after; no keyring prompt. |
| 5 | Restore | Test profiles deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 918 installed (now production's generation); the prototype's source, set aside during the check because apt refuses one URL with two keys, put back. |

Screens and log: `chromium/reports/l3-hand-check-918/`.

## 921: the update path, and the plainer Extensions button (December 1, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-159.0.8154.921` (Chromium 159.0.8154.33, source `624dee881`): `B-1` is 920
(`blanc-beta_159.0.8154.920-1_arm64.deb`, SHA-256
`2096e469069f018f97c1633a7caecd7611faad7041209aad97793cd54f6420bd`, the hash in the owner-signed
approval, verified in the VM), staging generation 921, digest
`c833733e0f3e307e8219c15337233a85ab07a9076e0b03b35e5890b965838f95`.

| # | Check | Result |
|---|---|---|
| 1 | Install 920 over the VM's public 918, staging source | Pass. 920 installed; apt verified staging's `InRelease`, and PackageKit (which App Center reads) offered `blanc-beta;159.0.8154.921-1;arm64`. |
| 2 | Restart to update | Pass. With 920 running on blanc.day, apt installed 921 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 921 with no update button. |
| 3 | Extensions button | Pass. With a test extension loaded, the Island's Extensions button was the plain puzzle piece on example.com and dimmed on Blanc's own page. |
| 4 | Restore | Test profiles and the extension deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 921 installed (now production's generation); the prototype's source, set aside during the check, put back. |

Screens: `chromium/reports/l3-hand-check-921/`.

## 924: the update path, and the open panel at rest (December 2, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-159.0.8154.924` (Chromium 159.0.8154.33, source `8e287a0ad`): `B-1` is 923
(`blanc-beta_159.0.8154.923-1_arm64.deb`, SHA-256
`222a5a8bc4e6857c01446993277da5d261613ba99e210c96bd798057f0d827f4`, the hash in the owner-signed
approval, verified in the VM), staging generation 924, digest
`cd4e099900941ff4f9ae8b901c4daac56a10196e4f164ab7edb2d662421830e3`.

| # | Check | Result |
|---|---|---|
| 1 | Install 923 over the VM's public 921, staging source | Pass. 923 installed; apt verified staging's `InRelease`, and PackageKit (which App Center reads) offered `blanc-beta;159.0.8154.924-1;arm64`. |
| 2 | Restart to update | Pass. With 923 running on blanc.day, apt installed 924 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 924 with no update button. |
| 3 | The open panel at rest | Pass. With two tabs, Ctrl+L open and the pointer resting on a tab row, five captures over about 3 s showed the row's highlight unchanged (only the row's tooltip went after the first). |
| 4 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 924 installed (now production's generation); the prototype's source, set aside during the check, put back. |

Screens: `chromium/reports/l3-hand-check-924/`.

## 936: the update across Chromium milestones (December 7, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-160.0.8195.936` (Chromium 160.0.8195.7, source `fdd8b1225`), the first Linux
beta on Chromium 160. The hosted update proof moved its proof-only `B-1`, 935, to 936; this check
started instead from the VM's public 924 on Chromium 159, so the update crossed the milestone the
way people's installs will. Staging generation 936, digest
`91353cec750e59f39fe5b6f5ae0b71ff6d1af8b8ff98fe426fcb7a2035121932`.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 924, staging source | Pass. apt verified staging's `InRelease` and offered `160.0.8195.936-1`; PackageKit (which App Center reads) offered `blanc-beta;160.0.8195.936-1;arm64`; the DEP-11 catalog listed by staging's `InRelease` matched the file apt fetched. |
| 2 | Restart to update | Pass. With 924 running on blanc.day, apt installed 936 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 936 (`--version` 160.0.8195.936) with no update button, the page restored. |
| 3 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 936 installed (now production's generation); the prototype's source, set aside during the check, put back. |

Screens: `chromium/reports/l3-hand-check-936/`.

## 944: the update from 936, and the new panel icons (December 11, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-160.0.8195.944` (Chromium 160.0.8195.19, source `dbe3e8b97`). The hosted update
proof moved its proof-only `B-1`, 943, to 944; this check started from the VM's public 936. Staging
generation 944, digest `2ce0cfd46898fa1b48a76e6acd3d824ed0208766bdf3f3e268cd43bbedad59f8`.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 936, staging source | Pass. apt verified staging's `InRelease` and offered `160.0.8195.944-1`; PackageKit (which App Center reads) offered `blanc-beta;160.0.8195.944-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 936 running on blanc.day, apt installed 944 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 944 (a new browser process; the profile's `Last Version` 160.0.8195.944) with no update button, the page restored. |
| 3 | Start Page and panel | Pass. Ctrl+T opened the Start Page with the Island panel, its footer drawing the Hairline icons. |
| 4 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 944 installed (now production's generation); the prototype's source, set aside during the check, put back. |

`prlctl exec` running apt in the foreground returned "PrlJob_GetResult: Invalid argument" without
running it; the upgrade ran as a `systemd-run` unit from a script in the shared folder instead.

Screens: `chromium/reports/l3-hand-check-944/`.

## 951: the update from 944, and the Blanc 2.0 look (December 14, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-160.0.8195.951` (Chromium 160.0.8195.19, source `7d0ade4f5`). The hosted update
proof moved its proof-only `B-1`, 950, to 951; this check started from the VM's public 944. Staging
generation 951, digest `1a3553e7053d45d23fd7cb259467e92f4c1ce87fb1da1d1e709455614b704011`.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 944, staging source | Pass. apt verified staging's `InRelease` and offered `160.0.8195.951-1`; PackageKit offered `blanc-beta;160.0.8195.951-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 944 running on blanc.day, apt installed 951 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 951 (a new browser process running the installed 951 binary), the page restored. |
| 3 | The new look | Pass. The Start Page in Allo with the wordmark and the open-sea wallpaper; Settings → Appearance lists the eight themes with Champagne selected; Blanc Canvas opens from the Start Page; the closed Island shows tab icons. On the Canvas page the Island names the page `blanc-prototype`, a cosmetic oddity not claimed either way. |
| 4 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 951 installed (now production's generation); the prototype's source, set aside during the check, put back. |

`prlctl exec` sometimes answered "PrlJob_GetRetCode: Invalid argument" without running a step; running
it again worked. The VM's screen had blanked, so a pointer move woke it before the first capture.

Screens: `chromium/reports/l3-hand-check-951/`.

## 960: the update from 951, on Chromium 161 (December 18, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.960` (Chromium 161.0.8219.4, source `f9162c219`). The hosted update
proof moved its proof-only `B-1`, 959, to 960; this check started from the VM's public 951, launched
with a fresh profile, which starts on Appearance's "Theme: GTK". Staging generation 960, digest
`bd0e2b6c46e681247aeeca1ccef5f8365bc9ebc4c47b0401c33caa9549885e1b`.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 951, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.960-1`; PackageKit offered `blanc-beta;161.0.8219.960-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 951 running on blanc.day, apt installed 960 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 960 (a new browser process running the installed 960 binary), the page restored. |
| 3 | The Extensions button under the GTK theme | Pass. On 951 its icon drew gray (darkest pixel 107,107,107) beside the Island's warm buttons (Reload 70,60,42); on 960 it draws the same warm ink as Reload (70,60,42), the fix from `9e6e3b123`. |
| 4 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 960 installed (now production's generation); the prototype's source, set aside during the check, put back; the VM suspended again. |

Screens: `chromium/reports/l3-hand-check-960/`.

## 969: the update from 960 (December 20, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.969` (Chromium 161.0.8219.4, source `54628ae6a`). The hosted update
proof moved its proof-only `B-1`, 968, to 969; this check started from the VM's public 960, launched
with a fresh profile. Staging generation 969, digest
`d5b74286655685b849c9b215d4970b287771c3068e7f82d40cfe2c48dd3e140a`. The release's fixes were checked
on the night's x64 and arm64 prototypes by `native-mini-island`, `native-space-record`,
`native-glance-escape`, `native-extension-open-popup` and `native-private-look` (runs 50672562146
and 50668223006), not again here.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 960, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.969-1`; PackageKit offered `blanc-beta;161.0.8219.969-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 960 running on blanc.day, apt installed 969 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 969 (a new browser process running the installed 969 binary), the page restored, with no update button. |
| 3 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 969 installed; the prototype's source, set aside during the check, put back; the VM suspended again. |

The first click returned "PrlJob_GetResult: Invalid argument" from `prlctl exec` without running;
sending it again worked.

Screens: `chromium/reports/l3-hand-check-969/`.

## 973: the update from 969 (December 21, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.973` (Chromium 161.0.8219.4, source `6485afbae`). The hosted update
proof moved its proof-only `B-1`, 972, to 973; this check started from the VM's public 969, launched
with a fresh profile. Staging generation 973, digest
`88e0597a6856d70468c0d3299912df7768e1e3997dd5cc4a91c48275f6eb46a0`. The release's one change, the
switch that keeps the closed Island still, was checked on the night's x64 and arm64 prototypes by
`native-island-swell` (runs 50889572573 and 50889599859, 12 checks each), not again here.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 969, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.973-1`; PackageKit offered `blanc-beta;161.0.8219.973-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 969 running on blanc.day, apt installed 973 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 973 (a new browser process running the installed 973 binary), the page restored, with no update button. |
| 3 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 973 installed; the prototype's source, set aside during the check, put back; the VM suspended again. |

Screens: `chromium/reports/l3-hand-check-973/`.

## 976: the update from 973 (December 23, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.976` (Chromium 161.0.8219.4, source `02ddec76a`). The hosted update
proof moved its proof-only `B-1`, 975, to 976; this check started from the VM's public 973, launched
with a fresh profile. Staging generation 976, digest
`a608a64deeb63bbca9f0338d821e9e81a40f94ca79e9afba3a5537b8962d0a09`. The release's change, the
reordered Appearance settings and the redesigned Mouse gestures, was checked on the night's x64 and
arm64 prototypes by `native-mouse-gestures` (runs 51335246251 and 51335251322, 13 checks each) and
pictured in light and dark by `native-appearance-captures` (runs 51335431185 and 51335435564), not
again here.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 973, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.976-1`; PackageKit offered `blanc-beta;161.0.8219.976-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 973 running on blanc.day, apt installed 976 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 976 (a new browser process running the installed 976 binary), the page restored, with no update button. |
| 3 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 976 installed; the prototype's source, set aside during the check, put back; the VM suspended again. |

Ubuntu's own updater held apt's lock during the first refresh, so that step was run again.

Screens: `chromium/reports/l3-hand-check-976/`.

## 982: the update from 976 (December 24, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.982` (Chromium 161.0.8219.4, source `f787ecbd5`). The hosted update
proof moves its proof-only `B-1`, 981, to 982; this check started from the VM's public 976, launched
with a fresh profile. Staging generation 982, digest
`480a71d083bf4c2fda11b0c7d92d218583403989a73e48c77ec16a2c379aa5c6`. The night's x64 and arm64 prototypes passed
`native-blocker-pages`, `native-favorites-manager` (export included), `native-start-devices`,
`native-recheck-f50` and `native-appearance-captures` (runs 51596454210 and 51596458142), and
`native-start-widgets` once it followed the Kickturn layout (runs 51597502713 and 51597506562).

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 976, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.982-1`; PackageKit offered `blanc-beta;161.0.8219.982-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 976 running on blanc.day, apt installed 982 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 982 (a new browser process running the installed 982 binary), the page restored, with no update button. The dock changed from Sunrise to Ink. |
| 3 | Setup and the Start Page | Pass. The setup screens and the Kickturn Start Page drew correctly at 1024x768. |
| 4 | Launch counting (first Linux beta that has it) | Pass. With a network log, nothing went to blanc-ping before setup finished; with **Help improve Blanc** left on, one `/ping` followed and the collector answered 204. This is a real launch in the beta's counts. |
| 5 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 982 installed; the prototype's source, set aside during the check, put back; the VM suspended again. |

Ubuntu's own updater was replacing libc during the first install attempt, which ended without installing
anything, so that step was run again.

Screens: `chromium/reports/l3-hand-check-982/`.

## 994: the update from 982 (December 28, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.994` (Chromium 161.0.8219.4, source `5cbe83327`). The hosted update
proof moves its proof-only `B-1`, 993, to 994; this check started from the VM's public 982, launched
with a fresh profile. Staging generation 994, digest
`dac9459fe679cb3ebf4b4ef42e47a610de2bd09b3bd8d93390ba229d933518dc`.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 982, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.994-1`; PackageKit offered `blanc-beta;161.0.8219.994-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 982 running on blanc.day, apt installed 994 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 994 (a new browser process running the installed 994 binary), the page restored, with no update button. |
| 3 | The new look | Pass. The first setup screen, the open Island and the restored page drew correctly at 1024x768. Setup was not finished; launch reports were not watched this time. |
| 4 | Commands by keyboard | Pass. Ctrl+L, `/` and two Down presses moved the highlight to the third command. |
| 5 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 994 installed; the prototype's source put back; the VM suspended again. |

`prlctl exec` answered `PrlJob_GetResult: Invalid argument` to the first restore without running it, so
read the state back before suspending the VM.

Screens: `chromium/reports/l3-hand-check-994/`.

## 997: the update from 994 (December 29, 2026)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.997` (Chromium 161.0.8219.4, source `b4a3a8022`). The hosted update
proof moves its proof-only `B-1`, 996, to 997; this check started from the VM's 994, launched with a
fresh profile. Staging generation 997, digest
`9cc44d2083a1f1dffc66e8d03401149d5e8da8a11aa39bbe62ed46c0a7bb9c32`.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 994, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.997-1`; PackageKit offered `blanc-beta;161.0.8219.997-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 994 running on blanc.day, apt installed 997 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 997 (a new browser process running the installed 997 binary), the page restored, with no update button. |
| 3 | The new icon | Pass. Ubuntu's dock changed from the dark tile to the orange Sunrise on a white tile as soon as the package was installed, and kept it after the relaunch. |
| 4 | Setup screen and commands by keyboard | Pass. The first setup screen drew correctly at 1024x768. On the blanc.day tab, Ctrl+L, `/` and two Down presses moved the highlight to the third command. Setup was not finished, so the Start Page's small Blancmail button and launch reports were not looked at here; the button was checked on the night's prototypes (runs 52419551268 and 52419555162). |
| 5 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 997 installed; the prototype's source put back; the VM suspended again. |

Screens: `chromium/reports/l3-hand-check-997/`.

## 1009: the update from 997 (January 2, 2027)

The same VM, by real kernel input (`vin.py`) with read-only captures, for release
`chromium-beta-linux-161.0.8219.1009` (Chromium 161.0.8219.4, source `a22f853f4`). The hosted update
proof moves its proof-only `B-1`, 1008, to 1009; this check started from the VM's 997, launched with a
fresh profile. Staging generation 1009, digest
`7060401631d00d85e4a4bce0d49a8acc23b9b2e33a52aad6c3d94c46a8ba3ed6`.

| # | Check | Result |
|---|---|---|
| 1 | Offered over the public 997, staging source | Pass. apt verified staging's `InRelease` and offered `161.0.8219.1009-1`; PackageKit offered `blanc-beta;161.0.8219.1009-1;arm64`; AppStream listed `blanc-beta.desktop`. |
| 2 | Restart to update | Pass. With 997 running on blanc.day, apt installed 1009 from staging; the Island showed **Restart to update**; a real click relaunched Blanc into 1009 (a new browser process running the installed 1009 binary), the page restored, with no update button. |
| 3 | Setup screen and commands by keyboard | Pass. The first setup screen drew correctly at 1024x768. On the blanc.day tab, Ctrl+L, `/` and two Down presses moved the highlight to the third command. Setup was not finished, so Settings, Password Manager and the profile window were not looked at here; yesterday's night built the same prototypes (the same candidate ids), and runs 53216005539 (x64) and 53216013736 (arm64) checked them there. |
| 4 | Restore | Test profile deleted; Blanc Beta's source pointed back at production pkg.blanc.day, leaving 1009 installed; the prototype's source put back; the VM suspended again. |

Screens: `chromium/reports/l3-hand-check-1009/`.
