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
| macOS SDK (`build/config/mac/mac_sdk.gni`) | official 27.0 (`26A425`) | official **27.2 (`26B118`)** | Xcode 27.2 (27B52) carries SDK 27.2 `26B118` on both the MacBook Pro and the Mac Studio (read in Stage 2) |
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
| Mac Studio | 1.1 TiB | read in Stage 2 (Stage 1's SSH attempts used the wrong key; `~/.ssh/id_ed25519_macmini` works) |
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
800 hunks (268 paths and 989 hunks with the foundation baseline)**, against 125 patches, 233
paths and 803 hunks (266 and 992) at 159. (Stage 1 ended at 798 and 987; Stage 2's Settings lint
fixes added two hunks, below.) Two paths are new pins (`actions.h`, the About rows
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
  160's headers. It compiled unchanged in Stage 2.
- The other API changes a build found are in "Stage 2" below.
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

## Stage 2 (2026-12-05)

The owner approved Stage 2 and chose to move both machines at once, giving up a 159 beta.16
(The Betas session froze, then abandoned it). Both Mac Studio nightlies were paused at 05:20 UTC
(`records/move-160/nightlies-paused.txt` there).

**Checkouts.** The Mac Studio synced to `1247e6224261` (done 05:30 UTC) and the Linux server under
its checkout lock (05:25 UTC). `apply.py` applied 268 changes on the Mac and 295 on the server;
GN regenerated every output with unchanged `args.gn`. The guard's environment diff showed only
`clangRevision` and `clangVersion` (`llvmorg-24-init-17044-gc3223914-1` to
`llvmorg-24-init-22876-g87a9299d-2`), the inputs it records; each output's environment was
re-recorded after that review.

**What 160 broke, fixed on this branch:**

| Commit | Where | Change |
| --- | --- | --- |
| `1733f978d` | 0042, Sync settings section | 160's `createSection()` requires an icon: `cr:sync`, as the menu item has |
| `09bc42bbf` | 0038, Extensions page | `showExtensionsPinnedByDefault_` became a readonly field the template must reference; the pin switch stays hidden |
| `af45a5659` | 22 Settings patches | 160's WebUI lint: a non-nested Lit loop's variable is `item`, and members a template doesn't use are private (0111 removes `shouldShowLearnMoreLink_`, whose only use it took out). Each fix is in the patch that wrote the line |
| `eea691db1` | 0029, 0121, Appearance | the app-icon menu and mini-window links switch are Mac-only in the template, so their members are wrapped in `is_macosx` too (lint on Windows and Linux) |
| `320a2530f` | baseline, DevTools rewrite | `IsolationInfo::CreateForRedirect()` takes `update_first_party_url_on_redirect`; `true`, since the rewrite already moved the site for cookies |
| `48ad5f620` | `blocker/cosmetic_renderer.inc` | `DidSetPageLifecycleState` moved to `blink::WebLocalFrameObserver`; the cosmetic filter observes both, as `ChromeRenderFrameObserver` does |
| `72507e1bc` | window code, mini windows, baseline sessions | `GetDownloadButton()` left `ToolbarButtonProvider`; `Base64UrlEncode()` returns its string; `ResetFromCurrentBrowsers()` takes a reason, used only for a histogram Blanc never uploads (`kWebAppReparenting`) |

None changes what Blanc shows. To avoid a build per error, every `blanc/` source (28) and every
patched upstream `.cc`/`.mm` BlancPrototype compiles (116) was syntax-checked on the Mac Studio
with an overlay of the branch's `blanc/` (`records/move-160/syntax-all.sh`, `syntax-patched.sh`;
the unfixed window code reproducing the build's 7 errors was the control), and a per-platform
check of 160's member-visibility rule (the Settings and Extensions templates after `<if expr>`)
reproduced the Mac's 7 and Windows' 3 findings exactly before finding none left.

**Builds.** Mac Studio: BlancPrototype passed at 06:45 UTC (160.0.8195.7, candidate
`macos-3813f719bee67559`), BlancBeta at 07:35 (48 min 50 s). Linux server: BlancWinPrototype
passed at 06:53 UTC; the other five outputs follow one at a time.

**Fixes the Mac suite found** (all on this branch, each checked by rerunning its cases):

| Commit | Where | Change |
| --- | --- | --- |
| `f434fc759` | `blanc_prototype_ui.cc`, tab moves | Blanc folds a group by the model's flag alone, so the active tab may sit in a folded group; since 160 a move that reaches the hidden tab strip's selection unfolds it (`TabStrip::SetSelection`). `KeepGroupFolds` puts back every fold a move found |
| `7661837a1` | test adapter, first-run Start Page | a `location.reload()` inside `Runtime.evaluate` can land before its reply on 160 ("Inspected target navigated or closed"); the adapter reloads on the next turn and waits for the fresh document |
| `e7befd4f0` | test steps, Space editor | clicks during the editor's opening morph missed on the Mac too; every platform now waits for it to settle, as Windows and Linux already did |
| `94a8d561b` | 0115, Linux packaging | 160's Linux packagers leave the version out of a non-official package's name (`blanc-prototype_amd64.deb`, `blanc-prototype.x86_64.rpm`); 0115 keeps upstream's official/non-official outputs and `package-candidate.mjs` reads the built name, so candidates keep their versioned names |

**Mac suite.** BlancPrototype `macos-277d00598372c8f0` (rebuilt with the fold fix): 638 of 667
pass, 29 excluded, none fail; three passed on their retry (internal-pages.feature:17,
mini-window.feature:30, sync.feature:120). The 159 latest night passed 638. BlancBeta rebuilt
with every fix at 09:59 UTC.

**A stale 159 hook output.** The Linux beta's checkout guard (`checkout-status.mjs`) refused
BlancLinuxBeta: `build/util/MINIBRANCH`, written on November 24 by 159's `lastchange.py` hook
and ignored by 159's `build/.gitignore`, is untracked and no longer ignored on 160, which dropped
both the hook's minibranch file and its ignore line; nothing on 160 reads it. It was moved aside
on the server (`~/blanc-evidence/move-160/stale-159-hook-outputs/`). A checkout synced from 159
to 160 needs the same; a fresh 160 checkout never has the file.

**Windows and Linux builds.** All six server outputs built on 160 through the guard: the two
Linux prototypes and two Linux betas, BlancWinPrototype and BlancWinBeta (each Windows output
rebuilt with the fold fix). 160 builds `chrome_renderer.dll` apart from `chrome.dll` on Windows
(`enable_separate_renderer_binary`); `b67a41bdd` records its hash in the candidate and the
install check binds it as it binds the other two, signed or not.

**Windows and Linux suites.** Hosted full suites of the prototypes built from `94a8d561b`
(Windows `windows-x64-2b9b5d0d5abd82f5`, run 47537739576; Linux x64 `linux-x64-ca117f0ba8c9c0b7`,
run 47538446719; arm64 `linux-arm64-50f2aeb42494aee2`, run 47539126267) passed 633 of 636,
633 of 637 and 634 of 637, against 159 nights that passed all. Every failure failed its in-run
retry too. Reruns of only those cases sorted them:

| Case | Where | Cause | Fix |
| --- | --- | --- | --- |
| mini-window.feature:30 | Windows, Linux x64 | closing a window's last tab can close its Island host page before the close call replies ("CDP connection closed") | `2efebd31a`: the adapter counts a closed connection as the window going |
| internal-pages.feature:17 | Windows | the Start Page's Favorites link navigated before the evaluate that clicked it replied ("Inspected target navigated or closed"), as `7661837a1`'s reload did | `c1958bb11`: the click runs after the reply |
| F41-named-workspaces :16, :133, :141, :152, :236 (which ones varied by run) | Linux x64 and arm64 | Edit was pressed ~300ms after the Spaces menu opened, mid-morph, and landed on the row's open button: the Space switched and the menu closed (the menu evidence of :16). Reverting `8f4e47295` changed nothing (runs 47558746787, 47558761750) | `bcaed268e`: Edit is clicked once the list has settled; a `#workspaceSwitcher` timeout now carries the menu evidence |
| local-profiles.feature:27 | Windows | passed on its rerun (47558769050) | none, a flake |
| tab-migration.feature:116 | Linux arm64 | the 500-tab import passed on its rerun (47558761750) | none, a flake |

All three are test-harness timing, none a product change. With `bcaed268e`, F41-named-workspaces passed all 84 cases on the first try on Linux x64 (47564750929), Linux arm64 (47564757768) and Windows (47564764934), December 5, 2026.

**Noise in every 160 log.** Renderers print "unrecognized flag --scavenger_direct_old_allocation":
160's `testing/variations/fieldtrial_testing_config.json` sets the V8 flag
`V8Flag_scavenger_direct_old_allocation`, which 160's V8 no longer has. Only builds that apply the
field-trial testing config see it; 159 logs have none.

**Mac checks, December 6, 2026.** On the 160 Blanc Beta (`~/Projects/Blanc/src/out/BlancBeta`):
`native-environment-api-keys.mjs` passes once its control reads 160's masked key log
(`RedactKeyValue`, `68f6f1c8d`); `active-session.mjs` passes (startup-idle, relaunch and private
window reach only localhost and the probe). The pf outbound check passed for the beta in its
first run (`results/beta-20261206T164358Z`: only localhost, the probe and the blocked update
feed; every node-level control blocked), but on 160 both the controls' Blanc Prototype and the
beta stall at launch in the `blanc-test` background session (the system log shows the app
registering with the window server ~20 s after Gatekeeper's scan, then no frames for minutes),
so the browser controls failed in all four runs and the beta's scenarios completed in one. In
the owner's session the same copy starts normally. Owner decisions: "Waive for beta.16" (the
browser controls) and "Use in-session check" (beta.16's outbound gate is `active-session.mjs` on
the candidate), both `partWaivers` in `chromium/release/standing.json` ending at beta.17
(`690927e0e`, `628f20390`). The background-session launch is to be fixed before beta.17.

**The background-session stall was the session, not 160 (December 6, 2026).** A probe that
launched Blanc Beta 159.0.8154.33 (the public beta.15), the 160 beta and the 160 Prototype twice
each in the `blanc-test` session found all of them waiting ~28 to 32 s on their first window-server
connection (`sample`: `NSApplication init` -> `_NSInitializeAppContext` -> SkyLight
`SLSMainConnection`, blocked in `get_session_port`). `blanc-test` had been logged in since
December 1. After the owner logged it out and back in, every build started in 0.2 to 2.2 s
(`results/probe-blanc-test-20261206T193948Z`), and the full pf run on the 160 candidate passed
with both browser controls launching on the first try (`results/beta-20261206T194300Z`,
`analyze-beta.mjs --feed https://blanc.day/updates/chromium-beta/arm64.xml`: verdict pass, 20
controls, 14 probe lookups, no blocked update-feed attempt, only localhost and the probe in the
three network logs). `beta-root-remote.sh` now refuses to start when a browser takes 10 s or more
to start in that session (`chromium/tests/outbound/session-check.mjs`). With that, the owner removed both
beta.16 part waivers the same day ("Yes, remove both"): beta.16 takes the normal pf outbound
check, browser controls included.

**Review Focus, December 6, 2026.** (1) The command overrides that moved to Actions: on the
Mac BlancPrototype `macos-277d00598372c8f0`, `native-new-tab-reuse`, `native-favorites-manager`,
`native-utility-sheet` and `native-app-menu-about` pass (Cmd+Shift+N's private tab, Favorites,
History, Downloads, Settings and About reach Blanc's tab or sheet through `chrome::ExecuteCommand`,
the path the menu bar and accelerators take, and About from the macOS menu bar opens the sheet);
the same first three and `native-about` pass on Windows (run 47681992497, the prototype built from
`94a8d561b`) and Linux x64 and arm64 (runs 47681187099, 47681189962). A window without an Island
(a popup, an app window) keeps Chromium's behavior by construction: `InterceptBrowserActions` is
installed only in `CreateIsland`. Real-key accelerators are left to the release hand checks.
(2) About under `settingsRefresh2026`: the feature is off by default and in no field-trial config,
so the off mode is what ships; on the Mac `native-app-menu-about` passes in both modes
(`--enable-features=SettingsRefresh2026`), the import row showing and no stray Chromium name.
`native-about` is the Windows and Linux check (the Mac's trust receipt has a Runtime row it would
count); Windows and Linux ran it in the shipping mode only. (3) The RPM timer: in a Fedora 45 Cloud
VM on the build server, the 160 `blanc-beta-160.0.8195.933-1.x86_64.rpm` left
`blanc-beta-repo.timer` enabled and active (daily, persistent), its service ran once successfully
and imported the repository key `50D3 6197 4F47 7C8C 87E1 17BD 95AE 97AB CACF EE6C`, and after
`dnf remove` the timer, its units and the repository file were gone. (4) DEP-11: the 160
`blanc-beta_160.0.8195.933-1_amd64.deb` installs `usr/share/metainfo/blanc-beta.metainfo.xml`, and
the repository's `metadata.py` reads it into a valid component. App Center listing the update is
left to the first 160 Linux release's VM hand check.

**Landed.** `chromium/rebase-160` merged into `chromium/next` with merge commits `3da4fce3a`
(the move) and `fa8d751bc` (these fixes); the Mac Studio nightlies were loaded again the same
day, the Mac guard planning 0 actions for both outputs.
