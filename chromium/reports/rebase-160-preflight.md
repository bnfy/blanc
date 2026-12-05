# Desktop lane: Chromium 160 preflight and patch rebase

Plan: `docs/superpowers/plans/2026-12-05-desktop-fork-chromium-160.md`, Stage 1 (side branch
`chromium/rebase-160` from `chromium/next` at `8f4e47295`, no build tree touched). Prepared
2026-12-05.

## The revision

| | |
| --- | --- |
| From | 159.0.8154.33 at `ab2e5d8ad16ca47ad4361c9517225f1ac884d255` (the Mac Studio's and the Linux server's checkouts, and every public desktop beta) |
| To | **160.0.8195.7** at **`1247e6224261a4f7bbb02bff4cd09d699abc590d`** |
| Channel | Beta, the same version and commit for Mac, Windows and Linux on chromiumdash, released 2026-12-02 17:41 UTC |

Chromium 159 goes stable on December 8, 2026 and 160 on January 5, 2027, so by the owner's
November 24 rule all three desktop betas should be on 160 by January 12. This branch gets the
source ready early; nothing on it ships until Stage 2 is approved.

The pinned files came from a sparse, blobless copy of `chromium/src` fetched at that commit on the
MacBook Pro, with `chrome/VERSION` reading 160.0.8195.7. No checkout on the Mac Studio or the
Linux server was changed.

## Toolchain changes (each needs an approval in Stage 2)

Compared with the 159.0.8154.33 tree:

| Input | 159.0.8154.33 | 160.0.8195.7 | Effect |
| --- | --- | --- | --- |
| clang (`tools/clang/scripts/update.py`) | `llvmorg-24-init-17044-gc3223914`-1 | `llvmorg-24-init-22876-g87a9299d`-2 | **Changed**: a sync downloads a new clang; every output's recorded build environment changes |
| Rust (`tools/rust/update_rust.py`) | `96a18bf5ffa2`-4 | `b8794ab3b96c`-1 | **Changed** |
| Siso (`DEPS` `siso_version`) | `59d84e3b0543` | `253ebfc3d644` | **Changed** |
| GN (`DEPS` `gn_version`) | `4df39f484f1f` | `265bd2c1415c` | **Changed** |
| ninja (`DEPS`) | `1.12.1.chromium.4` | same | unchanged |
| Windows (`build/vs_toolchain.py`) | `TOOLCHAIN_HASH 3bfcb536c8`, SDK 10.0.28000.0 | identical file | **No new Windows toolchain package needed** |
| macOS SDK (`build/config/mac/mac_sdk.gni`) | official 27.0 (`26A425`) | official **27.2 (`26B118`)** | The MacBook Pro's Xcode 27.2 (27B52) carries SDK 27.2 `26B118`. The Mac Studio's could not be read this session (below); check `xcrun --show-sdk-build-version` there before Stage 2 |
| Linux sysroots (`build/linux/sysroot_scripts/sysroots.json`) | | identical file | unchanged |
| `.gn` | | changed | 160 lists its Python `script_executable` with `-ES` and imports one more `.gni`; GN regenerates with unchanged `args.gn` |

Because clang, Rust, Siso and GN change, every output's next build is a cold rebuild (a plan far
over 1000 actions), and `build.mjs --check` will refuse each output until its environment is
re-recorded after review. Expect about the same times as 159's move: 53 min (Mac BlancBeta) to
1 h 45 min (Linux arm64) per output.

## Disk room (2026-12-05)

| Machine | Free | Notes |
| --- | --- | --- |
| Linux server (`~/chromium-desktop/src`, six desktop outputs) | 393 GB of 905 GB | at 159.0.8154.33, checkout lock free, no build running |
| Mac Studio | **not read** | SSH from this session was refused (`Permission denied (publickey,…)`) with every key tried; at the 159 move it had 1.1 TiB free |
| MacBook Pro | 790 GiB of 1.8 TiB | holds only the sparse copy |

## Patch rebase

`refresh-upstream.py --lane desktop` first exited 1: 160 renamed two pinned files and split one
template.

- `chrome/browser/ui/browser_window/internal/browser_window_interface_iterator_non_android.cc` is
  now `browser_window_interface_iterator.cc`.
- `chrome/installer/linux/common/appdata.xml.template` is now `metainfo.xml.template`; packages
  install `/usr/share/metainfo/<package>.metainfo.xml` instead of
  `/usr/share/appdata/<package>.appdata.xml`.
- The About page's action rows moved out of `about_page.html.ts` into a new
  `about_page_action_rows.html.ts`, now pinned.
- `ui/actions/actions.h` is newly pinned for 0012 (below).

The manifest pins 268 files (266 at 159). The patch series was replayed as commits on the 160
files with three-way merges (zdiff3, renames followed), and each patch was regenerated from its
rebased commit. 107 of the 126 patches (the baseline included) merged without help; 19 conflicted:

- **0001 foundation baseline**: 160 removed the Autofill custom form controls isolated world, so
  the Java mirror's `ISOLATED_WORLD_ID_BLANC_COSMETICS` is `CONTENT_END + 6` again (and the
  unused extensions slot `+ 7`), matching the C++ enum's order on the Mac.
- **0006 external schemes**: context only. 160 also handles `chromium:` and `google-chrome:`
  inner URLs near Blanc's refusal; Blanc's check still runs first. Worth a look in the run.
- **0011 private tabs, 0076 About, 0086 New Tab reuse, 0012, 0019**: 160 moved browser command
  handling from `BrowserCommandController`'s switch into Actions (`browser_actions.cc`), so the
  switch cases Blanc edited are gone. See "Fewer patches" below.
- **0021 (Privacy)**: 160 draws the Clear browsing data row's icon from its route
  (`routes.CLEAR_BROWSER_DATA.getIcon()`); Blanc's `hr` class stays.
- **0022, 0025, 0034, 0042, 0047, 0102, 0114**: context only; their added lines are unchanged.
- **0027 (People page)**: 160 renamed `shouldHideSyncSetupLinkRow_()` to `isSyncing_()`; Blanc's
  hidden rows follow it.
- **0029 (Patron rows), 0037 (About), 0111 (Windows About), 0127 (first-launch import)**: the
  About rows Blanc adds or hides now sit in `about_page_action_rows.html.ts`, two spaces
  shallower; 0037's hidden update status follows 160's new markup (`heading` class, throbber).
- **0115 (Linux installer)**: 160 added a systemd timer that runs the RPM repository job where
  there's no cron daemon (crbug.com/325838110), moved the cron script under the install folder,
  and lists the timer and service in `%files`. Blanc keeps the timer (Fedora often has no cron,
  and Blanc's key rotation runs from that job): the spec enables it after `configure_rpm_repo`
  and disables it on uninstall. Blanc's own repository code replaces Chromium's key and
  `PACKAGEMANAGERS` code as before. The snap and Flatpak targets stay removed;
  `enable_snap_package` stays declared, defaulting to false.
- **0118 (Windows video decoding)**: 160 made `showProcessIsolationSetting_` a plain constant;
  Blanc's two reactive fields keep their own `is_win` property block.
- **0119 (Settings rail)**: Blanc's collapsed-rail rules follow 160's new management rules in
  `settings_menu.css`; 160 dropped `isSettingsSearch2026Enabled_` from the reactive properties,
  so only `blancRail_` is added there.
- **0124 (Extensions button)**: 160 refreshes the button's tooltip after setting the icon
  (`UpdateCachedTooltipText`); that call follows Blanc's dimming code.

`check-patches.py` passes for the desktop lane (275 patched files) and the Android lane.

## Fewer patches

The owner's standing goal is fewer upstream patches. 160's Actions move made one patch go away and
three smaller:

- Blanc's command overrides (Cmd+Shift+N opening a private tab; Favorites, History, Downloads,
  Settings and About opening in the utility sheet) now live in `blanc_prototype_ui.cc`'s
  `InterceptBrowserActions`, installed once per Island in `CreateIsland`. Each handler wraps the
  window's own `ActionItem`, so every path that runs the action (menu, accelerator, app menu,
  Mac menu bar) gets Blanc's behavior, and a handler that declines (a non-Island window, an
  off-the-record profile, a sheet that can't open) falls back to Chromium's callback.
- **0012** is now one hunk adding `ActionItem::GetInvokeActionCallback()` to `ui/actions/actions.h`
  (four lines), so the wrapper can call Chromium's callback. **0019** is deleted (empty).
  **0011**, **0076** and **0086** lose their `browser_command_controller.cc` hunks.
- `tools/browser-actions.test.mjs` checks every interception and the fallback;
  `reuse-new-tab.test.mjs` now reads the private-tab rule from the interception.

Totals (counting `+++ b/` paths and `@@` hunks): **124 incremental patches over 235 paths and
798 hunks (268 paths and 987 hunks with the foundation baseline)**, against 125 patches, 233
paths and 803 hunks (266 and 992) at 159. Two paths are new pins (`actions.h`, the About rows
template).

More room to shrink, not done here:

- **About page**: 0029, 0030, 0036, 0037, 0047, 0090, 0093, 0111 and 0127 each edit the About
  page, and four of them conflicted this milestone. One Blanc-owned `<blanc-about-rows>` element with a single
  hook in `about_page_action_rows.html.ts` would turn most of that into Blanc source.
- **Settings**: 0021–0025, 0027, 0037, 0038, 0042 and 0119 edit Chromium's Settings templates
  and conflict at every milestone (159 and 160 both). Chromium 160's `settingsRefresh2026` work
  keeps moving them; it is worth asking whether Blanc's Settings should host its own sections
  and leave Chromium's pages unpatched.
- **Other `BrowserCommandController` hunks** (0074's Glance focus, the location-bar and zoom
  rules) could also move to action callbacks or `CommandActionUpdater` observers; they merged
  cleanly this time, so they were left alone.

## Blanc source on 160, as far as can be told without building

- `InterceptBrowserActions` is new code against 160's `BrowserActions::From`,
  `actions::ActionManager::FindAction` and `ActionItem::SetInvokeActionCallback`, written from
  160's headers. It has not been compiled.
- Not checkable without a build: other API changes inside headers that still exist, in
  particular in `blanc_prototype_ui.cc` and the platform code.
- Needs a run, not only a compile: 160's About page shows the action rows in the main section
  only when `settingsRefresh2026` is off, otherwise in a later section, so where Blanc's import,
  Patron and update rows appear needs a look in both modes; the same for the Settings rail and
  the management footer CSS; and the RPM timer on a Fedora install (`systemctl list-timers`).

## Release and repository tooling

- `release/policy.mjs` names 160.0.8195.7 at `1247e6224261`; `pin-consistency.test.mjs` keeps it
  equal to `lanes/desktop.json`. The release fixtures that model the current pin name it.
- `linux/repository/metadata.py` reads the AppStream file from `usr/share/metainfo/` (160) or
  `usr/share/appdata/` (earlier betas), so the DEP-11 catalog keeps working across the move; the
  fixture packages use the new path and `check-index.py` tests both.
- The L1 and L3 Linux plans' patch footprints were re-measured on 160 (0115: 45 hunks; the queue
  through 0116: 263 files in 920 hunks).
- Fork unit suite: 1763 pass, 0 fail, 16 skipped (`chromium/next`: 1761, 0, 16; the two extra are
  `browser-actions.test.mjs`).

## Approvals Stage 2 needs

The same shape as 159's move (`reports/rebase-159-preflight.md`):

Mac Studio (`~/Projects/Blanc/src`, outputs BlancPrototype, BlancBeta):

1. A window with both Mac Studio nightlies paused and no beta between preflight and publish.
2. The download and hooks: `git fetch --depth 1 origin 1247e6224261`, checkout,
   `gclient sync -D --no-history` (new clang, Rust, Siso and GN), with `/opt/homebrew/bin` on
   PATH for `git-lfs`.
3. A check that Xcode there carries SDK 27.2 `26B118` (160's official SDK).
4. Re-recording each output's build environment after reviewing its diff.
5. Cold builds over 1000 actions (`--allow-large-build`) for BlancPrototype and BlancBeta.

Linux server (`~/chromium-desktop/src`, six desktop outputs):

1. The same window, with the Windows and Linux nights paused, the checkout lock free, and no
   Windows or Linux release in progress.
2. The download and hooks with `~/depot_tools-desktop`, then `mount-toolchain.sh` (the Windows
   toolchain package is unchanged).
3. Re-recording each of the six outputs' environments after review.
4. A cold build over 1000 actions for each output, one at a time.

Also before Stage 2: reconnect this agent's SSH to the Mac Studio, or run its steps from the
owner's Terminal.
