# Desktop lane: Chromium 161 preflight and patch rebase

Plan: `docs/superpowers/plans/2026-12-15-desktop-fork-chromium-161.md`, Stage 1 (side branch
`chromium/rebase-161` from `chromium/next` at `1ccc3fb8b`, no build tree touched). Prepared
2026-12-15.

## The revision

| | |
| --- | --- |
| From | 160.0.8195.19 at `5a8465c2f0d8a642643ed08b19b7070c354b5cad` (the Mac Studio's and the build server's checkouts, and every public desktop beta) |
| To (Stage 1) | **161.0.8212.2** at **`d4c01893454798a2089aac803822d6132e6f2a5a`**, the head of `refs/branch-heads/8212` on 2026-12-15 |
| To (release) | **161.0.8219.4** at **`3dacba2955826493d51e29f0f3ef29a9812225af`**, the first 161 Chrome Beta (the same version and commit on Mac, Windows and Linux on chromiumdash on 2026-12-16), from branch 8219; the pin moved to it on 2026-12-16 (below) |

Chrome 161 branched on 2026-12-14 (branch 8212); its first Beta is due 2026-12-16 and stable
2027-01-19 (chromiumdash). By the owner's December 15 decisions the three desktop betas are due on
161 by 2026-12-23, and 161 is their last milestone move. Stage 1 ran a day early against the branch
head so the conflicts were known before the Beta; on Beta day expect only context changes.

The pinned files came from a sparse, blobless copy of `chromium/src` fetched at that commit on the
MacBook Pro, with `chrome/VERSION` reading 161.0.8212.2. No checkout on the Mac Studio or the
build server was changed. Every pinned file exists at 161: nothing was renamed or moved this
milestone, so the manifest still pins 469 files.

## Toolchain changes

Compared with the 160.0.8195.19 tree (read from the Mac Studio's checkout with `git show`):

| Input | 160.0.8195.19 | 161.0.8212.2 | Effect |
| --- | --- | --- | --- |
| clang (`tools/clang/scripts/update.py`) | `llvmorg-24-init-22876-g87a9299d`-2 | `llvmorg-24-init-22876-g87a9299d`-**3** | **Changed** (same LLVM revision, a rebuilt package): a sync downloads it and every output's recorded environment changes. Needs the owner's OK (toolchain). |
| Rust (`tools/rust/update_rust.py`) | `b8794ab3b96c`-1 | same | unchanged |
| Siso (`DEPS` `siso_version`) | `253ebfc3d644` | `9d159666ea23` | **Changed** |
| GN (`DEPS` `gn_version`) | `265bd2c1415c` | `8bd5f7a61c5b` | **Changed** |
| ninja (`DEPS`) | `1.12.1.chromium.4` | same | unchanged |
| Windows (`build/vs_toolchain.py`) | `TOOLCHAIN_HASH 3bfcb536c8`, SDK 10.0.28000.0 | identical file | **No new Windows toolchain package** |
| macOS SDK (`build/config/mac/mac_sdk.gni`) | official 27.2 (`26B118`) | identical file | unchanged; the Mac Studio's `xcrun --show-sdk-build-version` reads `26B118` |
| Linux sysroots (`build/linux/sysroot_scripts/sysroots.json`) | | identical file | unchanged |
| `.gn` | | identical file | unchanged |

Because clang's package, Siso and GN change, every output's next build is a cold rebuild (a plan
over 1000 actions) after its environment is re-recorded. Expect about .19's times: 44 to 70
minutes per server output, about the same per Mac output.

## Disk room (2026-12-15)

| Machine | Free | Notes |
| --- | --- | --- |
| Build server (`~/chromium-desktop/src`, six desktop outputs, 119 GB of outputs) | 235 GB of 905 GB | at 160.0.8195.19; checkout lock free, no Siso build running. Down from 393 GB at the 160 move; the Android trees use 146 GB and 83 GB |
| Mac Studio | 1.1 TiB of 1.8 TiB | at 160.0.8195.19; the 04:00 desktop night was rerunning (stamp `20261215-0718`) |
| MacBook Pro | | holds only the sparse copy |

## Patch rebase

`refresh-upstream.py --lane desktop` found every pinned file, then stopped at exit 3 (patches no
longer applying). The patch series was replayed as commits on the 161 files with three-way merges
(zdiff3), each conflict resolved by hand, and the 37 patches whose text no longer applies were
regenerated from their rebased commits (`git diff --binary`); the other 100 are byte-for-byte
unchanged. 27 patches conflicted:

- **0001 foundation baseline**: 161 gave `ChromeContentBrowserClient` a Windows-only constructor
  taking `launched_from_main_dll_loader`, with the plain constructor delegating to it; Blanc's
  URL-loader and WebSocket wrappers sit after the `#endif`, so both constructors install them.
  161's zoom commands act on `GetZoomTargetWebContents()` (a focused side panel, else the active
  tab); Blanc's always-available zoom actions and its Electron-style clamping use that target.
- **0021, 0023, 0024, 0026, 0029, 0042, 0063, 0086, 0088, 0139, 0144 (Settings allowlist)**: 161
  turned `PrefsUtil::GetAllowlistedKeys()` from a lazily filled map into one
  `base::NoDestructor<TypedPrefMap>` initializer list, so every Blanc pref entry became
  `{"blanc.…", settings_api::PrefType::k…},` at the list's head. 0139's visual-theme setter and
  include were carried by hand. Three tests (`island-indicators`, `reuse-new-tab`,
  `visual-theme`) read the new form.
- **0022, 0042 (Settings build)**: 161 dropped `base_mixin.ts` from the build list and retired the
  Settings `web_component_files` list (every page is now a `.html.ts` source). Blanc's Sync page
  keeps its `.html` template through a one-entry `web_component_files`, which `build_webui.gni`
  still accepts.
- **0029, 0030, 0047 (About page)**: 161 put the About page's update imports behind
  `<if expr="not is_chromeos">`; Blanc's imports (Patron, tour, beta updater) sit before it.
  `currentUpdateStatusEvent_` moved into that block, so 0047 adds only `betaUpdateState_`.
- **0037, 0119 (Settings rail)**: 161 added collapsed-rail padding rules for
  `settings-refresh-2026`; Blanc's pill navigation rules follow them.
- **0046 (Beta identity)**: 161 added an `app_mte_entitlements` target for ad-hoc signed builds
  with memory tagging; Blanc's `blanc_beta_app_plist` action follows it. Worth a look in Stage 2:
  with `mac_adhoc_codesign_mte_entitlements` on, those entitlements don't include Blanc Beta's.
- **0058 (certificate bound)**: 161 records `hosts_with_cert_allow_exception_in_session_` when a
  certificate exception is granted or honored. Blanc keeps it: it is never cleared, even by
  Chromium's revoke, so Blanc's 64-decision bound needn't touch it.
- **0065 (closed-tab batches)**: 161 dropped `base/values.h`; Blanc adds only `base/uuid.h`.
- **0072 (Glance over a split)**: 161 asks `ShouldShowSplitView(active_tab)` instead of
  `IsSplit()`; Blanc releases its Glance first, as before.
- **0109 (default-browser dialog)**, **0143 (page visual theme)**: include context only.
- **0113 (Linux identity)**: 161's `FreedesktopSecretKeyProvider` remembers the working keyring
  backend in Local State (a new `local_state` argument) and handles KWallet 5 and 6; Blanc's
  keyring label comes before `local_state()`, and its `GetLinuxStorageBackend()` still reads
  `kwallet_proxy_`.
- **0115 (Linux installer)**: 161 moved `update_defaults_list()` into a shared
  `defaults_list.include` and added a `prerm.include` block that removes the package from
  `/usr/share/applications/defaults.list`. Blanc never registers there (0115 already removed the
  install side), so 0115 now removes the cleanup too rather than pinning the new include.
- **0117 (Settings spacing)**: 161 added a comment above the People page's subpage arrow; Blanc's
  chevron icon stays.
- **0124 (Extensions button)**: 161 returns early when the button's state hasn't changed and keeps
  it in `button_state_`; Blanc's plain-icon dimming runs after that check. After `chromium/next`
  gave 0124 the attention dot (#1997, merged into this branch on 2026-12-15), the patch was
  replayed on 161 the same way: 161's `button_state_` stays beside Blanc's `blanc_state_`, which
  the tooltip's attention notice reads.

`check-patches.py` passes for the desktop lane (476 patched files) and the Android lane.

Totals (counting `+++ b/` paths and `@@` hunks): **136 incremental patches over 435 paths and
1133 hunks (468 paths and 1322 hunks with the foundation baseline)**, against 434 paths and 1131
hunks (467 and 1320) on `chromium/next` at 160.0.8195.19 (`912f2fbf7`). The one new path is `prerm.include`.

More room to shrink, not done here:

- **The Settings allowlist**: eleven patches each add one or two entries to
  `GetAllowlistedKeys()`, and all eleven conflicted this milestone. One Blanc header listing every
  Blanc pref, expanded once inside the initializer list, would leave one hunk in one patch.
- The About page and Settings templates (as in the 160 report) conflicted again.

## Blanc source on 161, as far as can be told without building

Unknown until Stage 2's builds: API changes in headers Blanc's own code uses (`chromium/blanc/`).
Worth watching first: `blanc_prototype_ui.cc` (Actions, split view), the Settings allowlist's new
initializer list (a duplicate key would be a silent overwrite now), and the Linux keyring provider.

## Release and repository tooling

- `release/policy.mjs` names 161.0.8219.4 at `3dacba29` (161.0.8212.2 at `d4c01893` before Beta day); `pin-consistency.test.mjs` keeps it equal
  to `lanes/desktop.json`, and the release fixtures that model the current pin name it.
- The L1 and L3 Linux plans' patch footprints were re-measured on 161 (0115: 18 files, 47 hunks;
  the queue through 0116: 262 files in 921 hunks).
- Fork unit suite: 2088 pass, 0 fail, 16 skipped.

## Approvals Stage 2 needs

The owner's December 15 standing approval covers the downloads, checkout moves, environment
re-records and large rebuilds of this calendar move. Still asked for:

1. **The clang package change** (`llvmorg-24-init-22876-g87a9299d`-2 to -3): a toolchain change,
   downloaded by `gclient sync`. **Approved by the owner on 2026-12-15** (in chat).
2. Signing and publishing each platform's first 161 beta, as always.

## Beta day: 161.0.8219.4 (2026-12-16)

The first 161 Chrome Beta is **161.0.8219.4** at `3dacba29`, built from branch 8219, not 8212, so
the move from the Stage 1 pin was more than a context refresh: 100 of the 469 pinned files
changed. Before it, `chromium/next` (`9378097aa`, 48 commits past the first merge) was merged into
the branch; only 0124 had changed there (the Extensions button's glass tone), and its change was
carried onto the 161 patch as a three-way interdiff from the 160 files.

The series was replayed again from the 161.0.8212.2 commits onto the 161.0.8219.4 files. Six
patches conflicted:

- **0001 (baseline)**: 161 stopped requiring Google as the default search engine for the OS-wide
  omnibox launcher; Blanc's `return false` stays. `tab_restore_service.h` gained
  `raw_ptr.h` beside Blanc's `callback.h`.
- **0037, 0119 (Settings)**: 161 added a `@keydown` handler on the Settings toolbar; Blanc's
  narrow thresholds (600, then 0) stay.
- **0052 (quiet tabs)**: 161's discard now fast-kills first and holds the old contents as a weak
  pointer; Blanc's create-params line (the original browser context) sits after that check.
- **0140 (Island window mouse)**: 161 replaced the Top Chrome URL checks with per-WebContents
  `ChromeRenderWidgetHostViewMacDelegateOptions`. Blanc keeps its Island-host URL check beside the
  option in all three places. Setting those options on the Island host instead would let this
  patch go; not done here.
- **0141 (print preview theme)**: 161 renamed `pluginController_` to `pluginController`.

Two patches merged cleanly but would not compile against 161 and were fixed in their own commits:
**0017** passes `old_contents.get()` to `InheritedSandboxFlags` (the weak pointer above), and
**0137** calls `pluginController` (the rename above). They were found by listing every identifier
161 removed from a pinned file and searching the patched file for it. **0113** was regenerated
only so its hunk line numbers are exact again (`linux-identity.test.mjs` reads them).
Fourteen patches were regenerated in all; the totals are unchanged (435 paths and 1133 hunks
incremental, 468 and 1322 with the baseline), as are 0115's and 0116's Linux queue footprints.

Toolchain at 161.0.8219.4 against 160.0.8195.19: clang is the same rebuilt package as at 8212
(-3, approved by the owner on 2026-12-15); Rust, the macOS SDK, the Linux sysroots, `.gn` and the
Windows toolchain hash and SDK (`3bfcb536c8`, 10.0.28000.0) are unchanged. Siso (`96f37400f55b`)
and GN (`0bedf0d49f7c`) moved again, and `build/vs_toolchain.py` only learned to rebase
`win_toolchain.json` paths under a virtual build path. No other approval is needed.

`check-patches.py` passes for both lanes (476 patched desktop files, 71 Android); the source map is
current; the fork unit suite passes 2149, 0 failing, 16 skipped.

## Stage 2: checkouts, builds and compile fixes (2026-12-16 to 2026-12-17)

Under the owner's standing approval for scheduled moves, the Mac Studio's tree and the build
server's desktop checkout moved to 161.0.8219.4 on 2026-12-16. Every output's recorded
environment differed only in clang's package (-2 to -3, approved), and was re-recorded. The
nightlies were unloaded for the move. Building found what patch reconstruction can't, in six
commits on `chromium/rebase-161`:

- **`5b686ac50`**: 161 builds Settings with `noUncheckedIndexedAccess`. 0090 (`about_page.ts`),
  0139 (`blanc_settings_proxy.ts`) and 0066 (`people_page.ts`) check or assert their indexes.
- **`6cb7acb0f`**: V8 16.1 deprecated `FunctionCallbackInfo::DataV2()` (an error under
  `-Werror`); the sync runner calls `Data()` from V8 16.1 on, `DataV2()` before it.
- **`95c36e1f1`**: `BookmarkNode::children()` is a view on 161. The desktop's Favorites code reads
  children through `ChildNode()` and `ChildNodes()` in `favorite_helpers.h`. Android's
  `favorites_ops.cc` and `sync_bridge.cc` need the same change when that lane passes 160.
- **`6e1cc42bb`**: `blanc_prototype_ui.cc` and its includes follow 161's interface changes:
  `WindowOpenDisposition` is `ui::mojom::`, a tab strip selection change carries
  `TabStripModelSelectionState`, `TabRestoreService::RestoreEntryById` returns a `RestoreResult`
  and `RestoreMostRecentEntry` returns nothing, the toolbar provider gains
  `GetAgentToolbarButtonsContainer()`, `OnFencedFramesStart` is gone, `chrome::AttemptRestart`
  takes a `RestartReason`, and `BookmarkModel::GetNodeById` replaced `GetBookmarkNodeByID`.
  0011's navigator hunk uses the `ui::mojom::` name.
- **`fc45b02a9`**: 161 records where every browser window came from and CHECKs it in
  `InitialWebUIWindowMetricsManager::OnBrowserWindowShowRequested`. Seven Mac suite cases
  crashed on windows the fork creates. The fork now creates them through
  `waap::CreateBrowserWindowAndRecordCreationSource` (`CreateBlancWindow`), naming a source:
  a new empty window by default, moved tabs for Spaces and tab handoff, session restore for
  profile import, navigation for link routes.
- **`9e653f38d`**: the Linux beta's Restart to update gate, compiled only in Linux beta builds,
  passes `RestartReason::kMenuRelaunch`.

Builds through the guard: the Mac Studio's BlancPrototype and BlancBeta (BlancBeta cold, 58
minutes); the build server's six outputs, cold, then incrementally on `9e653f38d`
(BlancLinuxArm64Beta cold in 1h38m), the checkout lock released at 09:24 UTC on 2026-12-17.
The Mac suite on BlancPrototype `macos-ceea7274b00042a0` (`fc45b02a9`): 577 passed, and the 12
cases that had failed (seven of them the crash above) all passed when run again. The fork unit
suite passes on `9e653f38d` (2153 tests; six Linux harness tests timed out once while Spotlight
indexed the MacBook Pro and passed alone). Hosted full suites on the Windows and Linux
prototypes from `9e653f38d` are running; then the nights.
