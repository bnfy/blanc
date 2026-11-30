# How Blanc Player receives an address on the Mac (spike, 2026-11-30)

Question (design `docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md`):
Blanc Player declares no `CFBundleURLTypes`. Does
`NSWorkspace openURLs:withApplicationAtURL:configuration:` still deliver an
`https` address to it?

**Answer: yes, both when Player is running and when it isn't.** Blanc 2.0
uses that call, as `OpenInElectronBlanc` does; no fallback is needed.

## Setup

- Player from `origin/main` at `b61d6a81f`, packaged with
  `build/player.config.cjs` (`electron-builder --mac dir --arm64`, official
  Electron, unsigned, then signed ad hoc because packaging left Electron's
  linker signature invalid and macOS killed it at launch). Bundle ID
  `me.bnfy.blanc.player`; `CFBundleURLTypes` absent (checked with `plutil`).
- A five-line Swift script calling
  `NSWorkspace.shared.open([page], withApplicationAt: app, configuration:)`.
- On the MacBook Pro (macOS 27.3, 26C5047e), temporary profiles.

## Results

1. **Player running** (launched with `--user-data-dir=<temp>
   --remote-debugging-port=55940`), then the script with
   `https://example.com/?player-spike`. The completion handler reported no
   error; Player's `/json/list` then listed `https://example.com/?player-spike`
   as a page, beside its own `blanc-chrome://index/`, `blanc://newtab/` and
   `blanc-chrome://overlay/`.
2. **Player not running:** the script with
   `https://example.com/?player-cold` and launch arguments for a temporary
   profile and port 55941. LaunchServices launched Player, and its
   `/json/list` listed `https://example.com/?player-cold`.

Afterwards the spike app was unregistered from LaunchServices
(`lsregister -u`) and the temporary profiles removed.

## Not covered

A signed, notarized Player; LaunchServices treats it the same way for this
call, but the real handoff with a signed candidate is still checked in the
plan's Task 7.
