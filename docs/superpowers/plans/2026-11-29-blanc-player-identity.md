# Blanc Player Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Blanc Player, the Electron build under its own identity, as signed, verified candidates on Mac (Apple Silicon), Windows and Linux that coexist with Electron Blanc and Blanc 2.0.

**Architecture:** One source, two builds. A `player` flavor is baked into the packaged `package.json` by a Player electron-builder configuration (`build/player.config.cjs`, derived from `package.json`'s `build`), and one runtime module (`src/main/flavor.js`) reads it to switch off what Player must not do. Candidates are built and checked; publishing to `bnfy/blanc-player` is the first public release's work, with G1.

**Tech Stack:** Electron (castLabs ECS), electron-builder 26, electron-updater, Node's `node:test`, NSIS, AppImage, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md` (approved by the owner, November 29, 2026)

## Global Constraints

- Player: product name `Blanc Player`, app ID `me.bnfy.blanc.player`, flavor value `player`.
- Electron Blanc stays exactly as it is: `build.appId` `me.bnfy.bowser`, product name `Blanc`, every Blanc test unchanged and passing.
- Player registers for no scheme or file type (`protocols: []`, no `CFBundleDocumentTypes`, no `MimeType`), and its installer writes none of `build/installer.nsh`'s browser registration.
- Player's data folder comes from its product name; it never reads, writes or copies `Blanc` or `Bowser` data.
- Player publishes to GitHub `bnfy/blanc-player` (provider `github`, owner `bnfy`, repo `blanc-player`); nothing in this plan publishes or creates that repository.
- Mac: Apple Silicon only, same pinned Developer ID (`build.mac.identity`), notarized, no provisioning profile, no `keychain-access-groups` entitlement.
- Windows: signed with the Bananify Creative publisher (`WINDOWS_EXPECTED_PUBLISHER`); Linux: AppImage.
- Player runs no Sync, telemetry, tab relay, What's New, default-browser offer, Bowser migration or app-icon catalog.
- Artifacts: `Blanc-Player-<version>-arm64.dmg`, `Blanc-Player-<version>-arm64-mac.zip`, `Blanc-Player-Setup-<version>.exe`, `Blanc-Player-<version>.AppImage`.
- Icon: the Sunrise mark with a play triangle set into the sun, from `assets/sunrise-mark.svg`; the owner signs off renders before any candidate ships to anyone.
- Release checks are recorded as passed or not applicable, never skipped silently (spec, decision 7).

## Review Focus

1. A Blanc-flavor build after this change: every Blanc identifier, hook and test is byte-for-byte as before (Task 2's Blanc snapshot test).
2. Player launched while Electron Blanc runs: both open their own windows; neither hands its arguments to the other (Task 5's side-by-side check, single-instance locks by data folder).
3. Player's updater handed Blanc's update metadata: it refuses to install it (Task 6).
4. A Windows machine where Blanc is the default browser: installing and uninstalling Player leaves Blanc's registration and the user's choice untouched (Task 4).
5. A packaged Player whose `package.json` lacks `blancFlavor`: it behaves as Blanc only if its product name is `Blanc` too; any other name fails closed as Player (Task 1).

---

### Task 1: The flavor and its runtime gates

**Files:**
- Create: `src/main/flavor.js`
- Modify: `src/main/app-identity.js`, `src/main/bananify-services.js`, `src/main/default-browser-status.js`, `src/main/main.js` (the Bowser migration at about line 1544, and where the app-icon catalog is applied and offered), `src/main/app-icon.js`
- Test: `test/unit/flavor.test.js`

**Interfaces:**
- Produces: `flavor.js` exports `FLAVOR` (`'blanc' | 'player'`), `flavorOf(pkg: {productName, blancFlavor?}) -> 'blanc' | 'player'`, `isPlayer(flavor = FLAVOR) -> boolean`; `app-identity.js` exports `APP_ID` (for the running flavor) and `appIdFor(flavor) -> string`.

- [ ] **Step 1: Write the failing tests** in `test/unit/flavor.test.js`:
  - `flavorOf({productName: 'Blanc'})` is `'blanc'`; `flavorOf({productName: 'Blanc Player', blancFlavor: 'player'})` is `'player'`; `flavorOf({productName: 'Blanc Player'})` and `flavorOf({productName: 'Fork', blancFlavor: 'blanc'})` are `'player'` (fail closed: only product name `Blanc` with no or `blanc` flavor is Blanc).
  - `appIdFor('blanc') === 'me.bnfy.bowser'`, `appIdFor('player') === 'me.bnfy.blanc.player'`, and `appIdFor('blanc') === require('../../package.json').build.appId`.
  - `bananifyServiceAllowed('https://blanc.day/x', 'Blanc', 'player') === false`; `('https://blanc.day/x', 'Blanc', 'blanc') === true`; a non-Bananify URL is allowed for both.
  - `canSetDefaultBrowser({app: {isPackaged: true}, platform: 'darwin', flavor: 'player'}) === false`, and `true` for `flavor: 'blanc'`.
  - `appIconCatalogEnabled({platform: 'darwin', flavor: 'player'}) === false`, `true` for `blanc` on darwin.
  - `shouldMigrateBowserData({isPackaged: true, flavor: 'player'}) === false`, `true` for `blanc`.
- [ ] **Step 2: Run** `node --test test/unit/flavor.test.js`. Expected: FAIL (`Cannot find module '../../src/main/flavor'`).
- [ ] **Step 3: Implement** `flavor.js` reading the packaged `package.json` as `bananify-services.js` does today; `appIdFor` in `app-identity.js`; add a third `flavor = FLAVOR` parameter to `bananifyServiceAllowed` (official only when the product name is `Blanc` and the flavor is `blanc`); add `flavor` to `canSetDefaultBrowser`'s argument object; export `appIconCatalogEnabled({platform, flavor})` from `app-icon.js` (darwin and Blanc only) and make the Dock switching and the Settings icon picker use it; export `shouldMigrateBowserData({isPackaged, flavor})` from `flavor.js` and gate the migration in `main.js` with it.
- [ ] **Step 4: Run** `node --test test/unit/flavor.test.js test/unit/app-icon.test.js test/unit/webauthn-packaging.test.js test/unit/default-browser-packaging.test.js`. Expected: PASS.
- [ ] **Step 5: Run** `npm run test:unit` and `npm run browser-api:check`. Expected: PASS (Blanc unchanged).
- [ ] **Step 6: Commit** `Blanc Player: one flavor value gates what Player must not do`.

### Task 2: Player's electron-builder configuration

**Files:**
- Create: `build/player.config.cjs`, `build/entitlements.player.mac.plist`, `build/player-installer.nsh`
- Modify: `package.json` (scripts `dist:player`, `dist:player:dir`), `scripts/after-pack-app-icons.js`, `scripts/after-sign-verify.js`, `scripts/preflight-mac-signing.mjs`
- Test: `test/unit/player-packaging.test.js`

**Interfaces:**
- Consumes: `appIdFor('player')` (Task 1).
- Produces: `build/player.config.cjs` exports the full electron-builder configuration; `npm run dist:player` and `dist:player:dir` build Player; the three hooks branch on `context.packager.appInfo.id === 'me.bnfy.blanc.player'`.

- [ ] **Step 1: Write the failing tests** in `test/unit/player-packaging.test.js`, loading `build/player.config.cjs`:
  - `appId === 'me.bnfy.blanc.player'`, `productName === 'Blanc Player'`, `extraMetadata` equals `{productName: 'Blanc Player', blancFlavor: 'player'}`.
  - `publish` equals `{provider: 'github', owner: 'bnfy', repo: 'blanc-player', releaseType: 'release'}`.
  - `protocols` deep-equals `[]`; `mac.provisioningProfile === undefined`; `mac.extendInfo.CFBundleDocumentTypes === undefined`; `mac.extendInfo.CFBundleDisplayName === 'Blanc Player'`; every `*UsageDescription` value contains `Blanc Player`; `mac.target` builds arm64 only; `mac.identity === package.json build.mac.identity`.
  - `build/entitlements.player.mac.plist` equals `build/entitlements.mac.plist` with the `keychain-access-groups` key removed, and nothing else changed.
  - `nsis.include === 'build/player-installer.nsh'`, and that file defines `customInstall` and `customUnInstall` empty of registry writes (no `WriteRegStr`, `RegisteredApplications`, `StartMenuInternet`, `BlancURL`, `BlancHTML`).
  - `linux.executableName === 'blanc-player'`; `linux.desktop.entry.Categories === 'AudioVideo;Network;'`; `linux.desktop.entry.StartupWMClass === 'blanc-player'`; no `MimeType`.
  - The four artifact names from Global Constraints.
  - Blanc snapshot: `package.json`'s `build` is unchanged (compare to a committed copy, `test/unit/fixtures/blanc-build-config.json`, written in this step from the current `build`).
- [ ] **Step 2: Run** `node --test test/unit/player-packaging.test.js`. Expected: FAIL (`Cannot find module '../../build/player.config.cjs'`).
- [ ] **Step 3: Implement** `player.config.cjs` as a deep copy of `require('../package.json').build` with the overrides the tests pin (delete `mac.provisioningProfile`; replace `mac.extendInfo`; icons point at `build/player-icons/` from Task 3); the entitlements and NSIS files; the two scripts (`electron-builder --config build/player.config.cjs`, with `--dir` for the second) preceded by `node scripts/preflight-mac-signing.mjs --flavor player`. In the hooks: `after-pack-app-icons.js` skips the Icon Composer colorways for Player; `after-sign-verify.js` requires no embedded profile and no `keychain-access-groups` for Player and keeps every other check; `preflight-mac-signing.mjs --flavor player` checks the pinned identity and skips the profile.
- [ ] **Step 4: Run** `node --test test/unit/player-packaging.test.js test/unit/webauthn-packaging.test.js`. Expected: PASS.
- [ ] **Step 5: Run** `npm run dist:player:dir` on the Mac. Expected: `dist/mac-arm64/Blanc Player.app` with `CFBundleIdentifier` `me.bnfy.blanc.player` (`/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier'`), no `CFBundleURLTypes`, `Contents/Resources/app.asar`'s `package.json` showing `blancFlavor: "player"`.
- [ ] **Step 6: Commit** `Blanc Player: its own electron-builder configuration`.

### Task 3: The icon (Sunrise with a play triangle)

**Files:**
- Create: `assets/player-mark.svg`, `scripts/player-icons.mjs`, `build/player-icons/icon.png` (1024 × 1024), `build/player-icons/icon.ico` (the nine frames `build-windows-icons.js` writes), `assets/player-mark.lock.json`
- Modify: `package.json` (scripts `player-icons:build`, `player-icons:check`)
- Test: `test/unit/player-icons.test.js`

**Interfaces:**
- Consumes: `assets/sunrise-mark.svg`; the ico writer in `scripts/build-windows-icons.js`.
- Produces: the three files `build/player.config.cjs` points at.

- [ ] **Step 1: Draw** `assets/player-mark.svg` from `assets/sunrise-mark.svg`: the sun's disc carries a play triangle cut through it (pointing right, centred on the disc, about 40% of its diameter), rays and water lines unchanged.
- [ ] **Step 2: Render** with `node scripts/player-icons.mjs --write` (sharp, as `brand:build` renders the Sunrise; the ico via `build-windows-icons.js`'s writer), and send the 1024 px PNG and a 32 px and 16 px preview to the owner. **Stop until the owner signs off the render;** redraw on their notes.
- [ ] **Step 3: Write the failing test** `player-icons.test.js`: the lock file's SHA-256 of `player-mark.svg`, `icon.png` and `icon.ico` match the files; `icon.png` is 1024 × 1024; `icon.ico` has the nine frame sizes Blanc's has.
- [ ] **Step 4: Run** `node --test test/unit/player-icons.test.js`. Expected: FAIL before `--write` records the lock, PASS after; `npm run player-icons:check` passes.
- [ ] **Step 5: Commit** `Blanc Player: its icon, signed off by the owner`.

### Task 4: Windows and Linux Player candidates in CI

**Files:**
- Modify: `.github/workflows/release-windows-linux.yml` (a `flavor` input, `blanc` by default), `scripts/verify-windows-browser-registration.ps1` (a `-Flavor player` mode)
- Test: `test/unit/release-windows-linux-player.test.js`

**Interfaces:**
- Consumes: `build/player.config.cjs` (Task 2), the icons (Task 3).
- Produces: `gh workflow run release-windows-linux.yml --ref <branch> -f mode=validation -f platform=windows|linux -f flavor=player` uploads a signed `Blanc-Player-Setup-<version>.exe` or `Blanc-Player-<version>.AppImage` as a three-day Actions artifact.

- [ ] **Step 1: Write the failing test**: the workflow declares `flavor` with options `blanc` and `player`, default `blanc`; with `flavor: player` every `electron-builder` call carries `--config build/player.config.cjs`; `mode: release` with `flavor: player` fails the job before building; the Windows signature step still compares the subject with `WINDOWS_EXPECTED_PUBLISHER`; the registration step runs `verify-windows-browser-registration.ps1 -Flavor player`.
- [ ] **Step 2: Run** `node --test test/unit/release-windows-linux-player.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the input and branches. `verify-windows-browser-registration.ps1 -Flavor player` installs Player silently on a runner where Blanc is installed and set up, then asserts: no `RegisteredApplications` value and no `StartMenuInternet`, `BlancURL` or `BlancHTML` key for Player; Blanc's own keys and `UserChoice` unchanged; after Player's uninstall, Blanc's keys still present and Player's uninstall entry gone.
- [ ] **Step 4: Run** the unit test (PASS), then dispatch both validation runs from the branch. Expected: both green; the Windows run's signature record names the Bananify Creative publisher; the AppImage's embedded desktop entry has `Categories=AudioVideo;Network;` and no `MimeType`.
- [ ] **Step 5: Commit** `Blanc Player: Windows and Linux candidates in CI (validation only)`.

### Task 5: The Mac candidate and Player's packaged checks

**Files:**
- Create: `scripts/player-candidate.sh` (owner-run, like `release.sh`'s Mac build: `op run --env-file=.env.1password --no-masking -- npm run dist:player`), `scripts/verify-player-candidate.mjs`, `test/desktop/player-side-by-side-smoke.mjs`
- Modify: the ECS acceptance entry point (`scripts/build-ecs-production.cjs` or the script `release.sh`'s `ecs-acceptance` step runs) to accept an app path, so it runs against Player
- Test: `test/unit/verify-player-candidate.test.js`

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces: `node scripts/verify-player-candidate.mjs --mac <app> | --windows <exe> | --linux <AppImage>` prints one JSON line per check (`{"check": name, "result": "pass" | "fail" | "not-applicable", "detail"}`) and exits non-zero on any `fail`.

- [ ] **Step 1: Write the failing test** for `verify-player-candidate.mjs`'s pure parts with recorded tool output: a Mac app whose `codesign -d --entitlements` lists `keychain-access-groups`, whose Info.plist has `CFBundleURLTypes`, or whose bundle ID isn't `me.bnfy.blanc.player` fails; one with an embedded provisioning profile fails; a non-arm64 binary fails; the Blanc-only checks (What's New page, Blanc's changelog, the update from a previous Player release for this first candidate) come out `not-applicable`, never `pass`.
- [ ] **Step 2: Run** `node --test test/unit/verify-player-candidate.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the checks: Mac: `spctl --assess`, `codesign --verify --deep --strict`, the pinned leaf, `stapler validate`, arm64 only, bundle ID, no profile, no keychain entitlement, no URL or document types, Electron fuses and blocker payloads as `release.sh` checks Blanc's; Windows: Authenticode subject equals `WINDOWS_EXPECTED_PUBLISHER`; Linux: desktop entry as in Task 4. `player-side-by-side-smoke.mjs` launches a packaged Blanc and a packaged Player together (each with its real data folder in a temporary home) and asserts two windows, two single-instance locks, data folders `Blanc` and `Blanc Player`, and on Windows two AppUserModelIDs.
- [ ] **Step 4: Run** the unit test (PASS). Then the owner runs `scripts/player-candidate.sh` in Terminal; run `verify-player-candidate.mjs --mac` on the result, the side-by-side smoke, and the ECS acceptance with protected playback against `Blanc Player.app`. Expected: every check `pass` or `not-applicable`; protected playback plays.
- [ ] **Step 5: Commit** `Blanc Player: Mac candidate and its packaged checks`.

### Task 6: The update test against a staging feed

**Files:**
- Modify: `scripts/` behind `npm run update:staging:prepare` and `npm run test:packaged:update-staging` (`docs/staging-update-feed.md`) to take `--flavor player`
- Test: extend the existing staging-feed unit tests with Player cases

**Interfaces:**
- Consumes: `src/main/updater-policy.js`'s staging seam (`BLANC_UPDATE_CHANNEL=staging`, `BLANC_UPDATE_STAGING_URL`), two Player candidates N and N+1 (Task 5).

- [ ] **Step 1: Write the failing tests**: `update:staging:prepare --flavor player` writes `latest-mac.yml` naming `Blanc-Player-<version>-arm64-mac.zip`; preparing Player metadata from a Blanc build (or the reverse) refuses.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** the flavor option.
- [ ] **Step 4: Run** the packaged test three ways on the Mac: Player N updates to Player N+1 (pass); Player N offered Blanc's staging metadata does not install it (Squirrel's designated-requirement check refuses; the test asserts Player N still runs as Player); Electron Blanc offered Player's metadata does not install it. Windows by the documented manual route (signed validation installers on the VM's localhost, a real Restart Now click).
- [ ] **Step 5: Commit** `Blanc Player: update test against a staging feed`.

### Task 7: Records

**Files:**
- Modify: `docs/chromium-replacement/2026-11-28-stable-readiness-plan.md` on `chromium/next` (G1's identity row done, with the candidates' evidence), `CLAUDE.md` and `AGENTS.md` (one paragraph: Blanc Player exists as candidates, its identity, that nothing about it is public), the spec's status line

- [ ] **Step 1:** Write the evidence (candidate hashes, run IDs, check output) into the readiness plan and the spec; add the paragraph to `CLAUDE.md` and `AGENTS.md`, identical in both.
- [ ] **Step 2: Run** `npm run test:unit` and the docs tests (`node --test $(grep -l "AGENTS.md\|CLAUDE.md" test/unit/*.test.js)`). Expected: PASS.
- [ ] **Step 3: Commit** `Blanc Player: candidates built and checked (records)`, in a PR to `main` like the earlier tasks.

## Not in this plan

- Creating `bnfy/blanc-player` and publishing to it, and `release.sh`'s paired release: the first public Player release, with G1.
- How Blanc 2.0 offers and opens Player, and Player's reduced role and copy (G1, January 9).
