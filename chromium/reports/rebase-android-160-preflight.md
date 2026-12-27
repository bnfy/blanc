# Android lane: Chromium 159 to 160, stage 1

Started December 26, 2026 (Eastern) on the side branch `chromium/android-rebase-160`, from `main`
at `b195ab96a`. The first build and its checks are under "Build and checks".

| | |
| --- | --- |
| From | 159.0.8154.112 at `320e043c27115e490236803d38a3bac84239eff5` (Blanc for Android 2.0.0) |
| To | 160.0.8195.60 at `c63758ea9983d2ff472db32bdb71892d3cae06c5`, the newest 160 for Android on December 26 |
| Due | January 12, 2027; 160's stable date is January 5 (`docs/chromium-upgrade-schedule.md`) |

160.0.8195.60 is an **Early Stable** build, which doesn't count as public stable. The pin moves to
160's newest stable build on or after January 5 before anything ships. The branch stays off `main`
until then, so an urgent 159 security update can still ship from `main`.

## Patches

All 77 pinned files still exist at the same paths. The 34 patches were replayed one by one with
three-way merges. 21 are unchanged, 12 were regenerated and one is gone; the patched files were
compared with the reviewed merge and are identical.

| Patch | What 160 changed | Result |
| --- | --- | --- |
| 0102 | A new import beside Blanc's | Both kept |
| 0104 | The Undo bar's snapshot call gained a parameter | Blanc still replaces the whole method. `UndoableTabClosureRework`, the other route to Chromium's Undo bar, is off by default in both versions |
| 0106 | `WillInterceptWebSocket` also takes the browser context | Blanc's hook before the new call, as the desktop has it on 161 |
| 0108 | A new background task took ID 120 | See below |
| 0110 | Help is also removed while Settings search is open | Blanc already removes it everywhere |
| 0119 | The permission check was split into two methods | Both go through the one Blanc changes, so Chrome's explainer card stays unreachable |
| 0121 | `mLastUrl` is now `mLastCommittedUrl` | Same crash fix, new name |
| 0124 | "Ask Gemini" for links is placed in three possible positions; "Copy link to highlight" moved; autofill items for the text menu | All of the Gemini link code is removed; the other two stay. The autofill items come from the phone's own autofill service |
| 0126 | Dependency handling beside the version name | Both kept |
| 0129 | A new import beside one Blanc removes | Only the new one kept |
| 0132 | 160 checks only arm64's bundle expectations itself | **Dropped**. The file stays pinned, so a test sees if a later version undoes it |
| 0105, 0118 | Nearby lines | Regenerated, same change |

**Task ID 120 (0108).** Blanc's background Sync has been task 120 since it shipped, and Android
keeps scheduled jobs across app updates. 160 gave 120 to its in-app update restart task, so after an
update the saved Sync job would have started that task instead. Blanc keeps 120, and Chromium's task
is 1120. Every later milestone keeps that renumbering, and
`chromium/tools/android-background-task-ids.test.mjs` fails if two tasks share a number. Test it as an update over 2.0.0 with Sync on,
not only as a fresh install.

160 also shows a copy, save and share menu on canvas images for a mouse or keyboard right-click.
Nothing in it goes to Google, so it stays.

Every name 160 removed from a pinned file was searched for in the patches and in `blanc/android`:
none is still used. That can't see changes in files Blanc doesn't pin; the first build will.

## Tests

The fork unit suite ran on the Mac Studio on this branch and on `main`. Three tests failed only here,
because they matched 159's text (0119, 0121, 0132); they now check the same behavior in 160's code
and pass. The other 18 failures are the same on `main` there.

## Toolchain

| | 159.0.8154.112 | 160.0.8195.60 |
| --- | --- | --- |
| clang | `llvmorg-24-init-17044-gc3223914`-1 | `llvmorg-24-init-22876-g87a9299d`-2 |
| Rust | `96a18bf5ffa2`-4 | `b8794ab3b96c`-1 |
| JDK | 25.0.5+8 | 25.0.5.1+2 |
| Siso, GN | `59d84e3b0543`, `4df39f484f1f` | `253ebfc3d644`, `265bd2c1415c` |
| Android SDK (`sdk.gni`) | | unchanged |

clang and Rust are the versions the desktop used on 160. **The owner approved the clang, Rust and
JDK changes on December 26, 2026.** The downloads, the checkout move and the large rebuilds are
covered by the standing approval of December 15, 2026.

160 turns Android lint off by default. Blanc's release arguments set `android_static_analysis = "on"`,
so release lint still runs.

## Build and checks

Built on December 27, 2026 in the second Android tree (`AndroidDebugX64`, x64 debug, APK SHA-256
`730260ae97bc3446…`). The release tree stayed on 159. One file needed a change to compile:
`ChromiumTabStore.java`, for 160's `TabGroupId` type and `createFrozenTab`'s launch type. A group id's
text is the same as in 159, so saved group colors carry over.

On two emulators of its own, that build passed the full A5c gate:

| Check | Result |
| --- | --- |
| Update from 159 with Sync on (`update-sync.mjs`, new) | 11 of 11; task 120 saved by 159 ran Sync in 160 |
| Sync, Spaces, Shared Spaces | 38, 15 and 6 passed |
| Blocking | 14 passed |
| Main scenarios | 35 scenarios, 241 steps |
| Robolectric | 1,224 passed |
| Network gate | passed, with real traffic: DuckDuckGo and the pages opened, nothing else |
| Settings, Favorites, Reader Mode, Start Page, welcome, pages, tabs | all passed |

A first try at the second lane failed only because its emulator had closed; it was rerun in full on the
same APK. Fresh emulators start with mobile data off, which would have let the network gate pass on
nothing; `prepare-emulator.mjs` now turns it on.

Not checked: a release (arm64, optimized) build, release lint, the split install, a real phone, and an
update over the 2.0.0 that Google Play installs, which needs a build signed with the same key.

## Next

1. On or after January 5: move the pin to 160's stable build, rebuild and rerun the checks.
2. Merge, build the release, and run the release gates, with an update over the real 2.0.0.
3. Upload by January 12, with the owner's approval to sign and upload.
