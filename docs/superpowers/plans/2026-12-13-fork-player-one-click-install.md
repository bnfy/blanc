# One-Click Blanc Player Install in the Fork Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The fork's protected-video notice offers **Install Blanc Player**; one click installs Player (Mac and Windows from the signed install file, Linux through PackageKit), shows progress and Cancel, then hands the page to Player.

**Architecture:** On `chromium/next`, new files beside the existing handoff in `chromium/blanc/browser/ui/` (all inside the `blanc_ui` source set in `chromium/blanc/ui.gni`): std-only rules, a base-level install file parser with BoringSSL `ED25519_verify`, a browser-process install controller using `network::SimpleURLLoader` to file, and one installer per platform. `protected_media.inc` adds snapshot fields and two bridge methods; the Island's `protected-notice.js` draws the new states. Everything stays behind `kBlancPlayerPublic` (false here); flipping it is a separate owner step after Player's first release.

**Tech Stack:** Chromium C++ (base, net, services/network, crypto, BoringSSL, //dbus on Linux, Security.framework/CoreServices on Mac, WinTrust on Windows), the Island's JS, node check scripts on the Mac Studio and hosted runners.

**Spec:** `docs/superpowers/specs/2026-12-13-player-one-click-install-design.md`. Background: `docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md`.

**Sibling plans:** Plan A (Player's packages and install file, on `main`), Plan B (the repository, on `chromium/next`). Plan C's real-install checks need both, and Player's first release.

## Global Constraints

- Install file: `https://blanc.day/player-install.json` and `.sig`; schemaVersion 1; platform keys `mac-arm64`, `windows-x64`; addresses must start with `https://github.com/bnfy/blanc-player/releases/download/`; size 1 byte to 400 MB; Ed25519 over the exact bytes; caps 64 KB for the file.
- Mac check: `anchor apple generic and identifier "me.bnfy.blanc.player" and certificate leaf[subject.OU] = "XYGUCY4498"` with `kSecCSStrictValidate | kSecCSCheckAllArchitectures | kSecCSCheckNestedCode`, plus a Gatekeeper assessment; destination `/Applications` if writable, else `~/Applications`.
- Windows check: `WinVerifyTrust` passes and the signer is `Bananify Creative`; run `/S`; wait at most 5 minutes; exit code 0.
- Linux: PackageKit `InstallPackages` with the `ONLY_TRUSTED` flag, package `blanc-player`, only from Blanc's repository.
- Notice copy (English; add de, es, fr, it, pt-BR in `chromium/blanc/fork-strings.json`): **Install Blanc Player**, **Installing Blanc Player…**, **Blanc Player couldn't be installed.**, **Try again**, **Get it from blanc.day**, **Cancel** (reuse a shipping key if `copy/messages/en.json` has a plain "Cancel").
- Nothing is downloaded or installed without the click; private tabs offer only **Not now**; `kBlancPlayerPublic` stays `false`.
- Test hooks only through `blanc::BlancTestLaunch()`; test keys, loopback URLs and installer stand-ins compile out of beta and release builds (`ENABLE_BLANC_TEST_HOOKS`).
- Every change under `chromium/blanc/` runs `python3 chromium/tools/refresh-source-map.py` in the same commit; Island assets update their hashes with `node chromium/tools/assets.mjs` and pass `--check`; strings regenerate with `node chromium/tools/interface-strings.mjs --write`.
- Builds only through the guard (`chromium/tools/build.mjs`) on the Mac Studio and the build server, never while a night or release holds them; no `ninja -t` in Siso outputs. C++ must build under the Linux beta's C++ modules (include every header a name comes from).
- Fork suite before every push: `node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs chromium/release/*.test.mjs`. Push verified work to `chromium/next`.

## Review Focus

1. The person switches tabs mid-install and comes back: the notice shows the same install's progress and Cancel. Test in Task 5's check (`returning to the tab shows the running install`).
2. Install finishes after the person navigated the starting tab to another site: nothing is handed off; the next notice offers **Open in Blanc Player**. Test in Task 5.
3. Two windows click Install at once: one install, both notices show it, one handoff each where still on the site. Test in Task 5.
4. Blanc quits mid-download: the temp folder is gone and nothing counts as installed on the next launch. Test in Task 3 (`a cancelled or shut-down install leaves no files`).
5. On Linux, `blanc-player` offered by a repository other than Blanc's: refused. Test in Task 4.

---

### Task 1: The install file's rules and parser

**Files:**
- Create: `chromium/blanc/browser/ui/player_install_rules.h`, `player_install_rules.cc` (std-only), `player_install_file.h`, `player_install_file.cc`, `player_install_key.h`
- Modify: `chromium/blanc/ui.gni` (sources)
- Test: `chromium/tools/player-install-rules.test.mjs` (compiles the std-only file with `c++ -std=c++20`, as `typed-https-fallback.test.mjs` does)

**Interfaces:**
- Produces (namespace `blanc::player`): `bool InstallUrlAllowed(std::string_view url)`, `bool InstallSizeAllowed(uint64_t size)`, `bool InstallSha256Valid(std::string_view hex)` (64 lowercase hex), `bool InstallVersionValid(std::string_view v)` (`X.Y.Z`, digits); `struct PlayerInstallFile { std::string version; GURL url; uint64_t size; std::string sha256; };` `std::optional<PlayerInstallFile> ParsePlayerInstallFile(std::string_view bytes, std::string_view signature_base64, base::span<const uint8_t, 32> public_key, std::string_view platform_key)`; `const char* PlayerInstallPlatformKey()` (`"mac-arm64"`, `"windows-x64"`, or `nullptr`); in `player_install_key.h`: `inline constexpr bool kPlayerInstallKeyPinned = false;` and `inline constexpr uint8_t kPlayerInstallPublicKey[32] = {};` (Task 7 pins them).

- [ ] **Step 1: Write the failing test** `player-install-rules.test.mjs`: accepts `https://github.com/bnfy/blanc-player/releases/download/v1.56.0/Blanc-Player-1.56.0-arm64-mac.zip`; refuses `http://`, another owner or repository, `/releases/latest/`, `..`, a query, a fragment, userinfo; sizes 0 and 400 MB + 1 refused, 400 MB accepted; sha256 with uppercase or 63 characters refused; versions `1.56.0` and `10.0.12` accepted, `1.56`, `1.56.0-beta`, `v1.56.0` and an empty string refused.
- [ ] **Step 2:** Run `node --test chromium/tools/player-install-rules.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the rules, then `ParsePlayerInstallFile` (verify `ED25519_verify` first, then `base::JSONReader` with `schemaVersion == 1`, the platform's entry, each rule).
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Commit** `Check Blanc Player's signed install file` (with the source map refreshed).

### Task 2: The Mac and Windows installers

**Files:**
- Create: `chromium/blanc/browser/ui/player_install_mac.mm`, `player_install_win.cc`, `player_install_platform.h`
- Modify: `chromium/blanc/ui.gni` (Mac: `Security.framework`, `CoreServices.framework`; Windows: `wintrust.lib` already linked by BPU)

**Interfaces:**
- Produces (namespace `blanc::player`, `player_install_platform.h`): `void InstallDownloadedPlayer(const base::FilePath& package, base::OnceCallback<void(bool installed)> done)` (runs its blocking work on a `MayBlock` ThreadPool task); Mac `bool CheckPlayerAppSignature(const base::FilePath& app)`; Windows `bool CheckPlayerInstallerSignature(const base::FilePath& exe)`.

- [ ] **Step 1: Write the failing check** in a new `chromium/tests/native-player-install-signatures.mjs` (Mac and Windows only, through test hooks `checkPlayerAppSignature` / `checkPlayerInstallerSignature`): an ad-hoc-signed app bundle (Mac, `codesign -s -`) and an unsigned exe (Windows) are refused; on the Mac Studio, the installed Blanc Player candidate (if present) is accepted, and Blanc itself (`me.bnfy.bowser`) is refused for its identifier.
- [ ] **Step 2:** Implement: Mac unzips with `ditto -x -k` into the temp folder, checks the app, assesses it (`SecAssessmentCreate` with `kSecAssessmentOperationTypeExecute`), picks the destination, replaces any existing copy only after the checks (move the old one aside, move the new one in, delete the old one), `LSRegisterURL`, then `RefreshBlancPlayer()`. Windows checks the signer, `base::LaunchProcess` with `/S`, `WaitForExitWithTimeout(base::Minutes(5))`, exit code 0, `RefreshBlancPlayer()`.
- [ ] **Step 3:** Add the hooks in `blanc_prototype_ui.cc`'s test dispatch. Build Prototype through the guard on the Mac Studio; run the check there; run it on a Windows candidate with `native_checks=native-player-install-signatures.mjs`.
- [ ] **Step 4: Commit** `Install a checked Blanc Player on Mac and Windows`.

### Task 3: The install controller

**Files:**
- Create: `chromium/blanc/browser/ui/player_install.h`, `player_install.cc`
- Modify: `chromium/blanc/ui.gni`

**Interfaces:**
- Consumes: Tasks 1-2; Task 4's Linux functions.
- Produces (namespace `blanc::player`): `enum class InstallStage { kIdle, kWorking, kFailed };` `struct InstallStatus { InstallStage stage = InstallStage::kIdle; int percent = -1; };` `bool PlayerInstallSupported();` (Mac arm64 or Windows x64 with `kPlayerInstallKeyPinned`, or Linux x64 with `PackageKitPresent()`); `void StartPlayerInstall(base::OnceCallback<void(bool installed)> done);` (joins a running install; every caller's `done` runs once); `void CancelPlayerInstall();` `InstallStatus PlayerInstallStatus();` `void SetPlayerInstallChangedCallback(base::RepeatingClosure changed);`. Mac/Windows: fetch the install file (string, 64 KB cap) then the package with `DownloadToFile` into a `base::ScopedTempDir`, report progress from `SetOnDownloadProgressCallback`, hash with `crypto::hash` streaming, then `InstallDownloadedPlayer`. Linux: `InstallPlayerPackage`. A browser shutdown (`g_browser_process` teardown) cancels and deletes the folder.
- Test hooks: `setPlayerInstallTest({installFileUrl, publicKey, platformKey, outcome})` where `installFileUrl` may be `http://127.0.0.1:<port>/…` only under a test launch, `outcome` is `'installs'` (the platform step marks Player installed through `TestBlancPlayerInstalled`) or `'fails'`; `playerInstallStatus`.

- [ ] **Step 1: Write the failing check** `chromium/tests/native-player-install.mjs` (all three platforms, local server, key from `crypto.generateKeyPairSync('ed25519')`): `a good file installs and reports progress from 0 to 100`; `a bad signature, a wrong sha256, an oversized file and a non-GitHub address fail without running the installer`; `Cancel stops it and leaves no temp folder`; `a cancelled or shut-down install leaves no files` (quit mid-download, relaunch, Player absent).
- [ ] **Step 2: Implement.**
- [ ] **Step 3:** Build Prototype through the guard; run the check on the Mac Studio and on hosted Windows and Linux candidates. Expected: all checks pass.
- [ ] **Step 4: Commit** `Run one Blanc Player install at a time from the browser`.

### Task 4: Linux installs through PackageKit

**Files:**
- Create: `chromium/blanc/browser/ui/player_install_linux.cc`
- Modify: `chromium/blanc/ui.gni` (Linux: `//dbus`)

**Interfaces:**
- Produces (namespace `blanc::player`): `bool PackageKitPresent();` (cached answer to `ListActivatableNames`/`NameHasOwner` for `org.freedesktop.PackageKit` on the system bus, refreshed off the UI thread); `void InstallPlayerPackage(base::RepeatingCallback<void(int percent)> progress, base::OnceCallback<void(bool installed)> done);` `void CancelPlayerPackageInstall();`. Sequence: `CreateTransaction` → `RefreshCache(false)` → new transaction `Resolve(FILTER_NOT_INSTALLED, ["blanc-player"])` → keep a package id whose data field names Blanc's repository → new transaction `InstallPackages(ONLY_TRUSTED, [id])`; progress from the `Percentage` property; `Cancel()` on the transaction; `Finished` with exit `success` → `RefreshBlancPlayer()`.

- [ ] **Step 1: Find the origin values.** On hosted `ubuntu-24.04` and in `fedora:45` with Blanc Beta installed from staging, record what `pkcon resolve blanc-player` prints as the package id's data field (apt and dnf backends). Pin both in `constexpr std::string_view kBlancRepositoryOrigins[]` with a comment naming the run.
- [ ] **Step 2: Write the failing check** in `native-player-install.mjs` (Linux leg, CI only, polkit rule granting the runner user `org.freedesktop.packagekit.package-install`, staging repository configured): `Install puts blanc-player in from Blanc's repository and hands off`; `a blanc-player from a local test repository is refused` (a second apt source serving a same-named package).
- [ ] **Step 3: Implement.** Build the Linux prototype through the guard under the server's checkout lock.
- [ ] **Step 4:** Run the Linux leg through `chromium-linux-candidate.yml` with `native_checks=native-player-install.mjs`. Expected: pass.
- [ ] **Step 5: Commit** `Install Blanc Player from Blanc's repository on Linux`.

### Task 5: The notice offers Install

**Files:**
- Modify: `chromium/blanc/browser/ui/protected_media.inc` (`ProtectedMediaFor`, `OpenProtectedMedia`, new `InstallProtectedMedia`, `CancelProtectedMediaInstall`), `chromium/blanc/browser/ui/blanc_prototype_ui.cc` (handlers next to `protectedMediaOpen`), `chromium/blanc/island/protected-notice.js`, `protected-notice.css`, `chromium/blanc/island/host.js` (`protectedNotice` action map and `protectedNoticeSize` if taller), `chromium/blanc/fork-strings.json`, `chromium/tools/interface-strings.test.mjs`
- Modify: `chromium/tests/native-protected-media.mjs` (check 11 now expects **Install Blanc Player** where supported), `chromium/tests/native-player-install.mjs`

**Interfaces:**
- Consumes: Task 3.
- Produces: snapshot fields `installOffered` (player mode, Player absent, not private, `PlayerInstallSupported()`) and `install` (`{stage: 'working'|'failed', percent}` or absent); bridge methods `protectedMediaInstall` (starts or joins; records the tab's `WeakPtr<WebContents>` and site) and `protectedMediaCancelInstall`; Island actions `install` and `cancel`. **Get it from blanc.day** uses the existing `open` path (Player absent opens `kBlancPlayerPage`). On success, only the recorded tab is handed off, and only if its committed URL's site equals the recorded site; the tab stays open; the dismissed set isn't touched by an install. `SetPlayerInstallChangedCallback(&RefreshAllOwners)` keeps every notice current.

- [ ] **Step 1: Write the failing checks**: in `native-player-install.mjs`, `the release notice offers Not now and Install Blanc Player`, `while installing it shows Installing Blanc Player… and Cancel`, `returning to the tab shows the running install`, `after a failure it shows Not now, Try again and Get it from blanc.day`, `a finished install opens the starting tab's page in Player and keeps the tab`, `a tab that left the site is not handed off`, `two windows share one install`, `a private tab still offers only Not now`, `the beta channel keeps today's notice while kBlancPlayerPublic is false`; in `interface-strings.test.mjs`, the six English strings.
- [ ] **Step 2: Implement**, then `node chromium/tools/interface-strings.mjs --write`, `node chromium/tools/assets.mjs` (hashes), `python3 chromium/tools/refresh-source-map.py`.
- [ ] **Step 3:** Run the fork suite; build Prototype; run `native-protected-media.mjs` and `native-player-install.mjs` on the Mac Studio and hosted candidates. Expected: pass. Capture the notice's states with `native-player-notice-captures.mjs` for the owner.
- [ ] **Step 4: Commit** `Offer Install Blanc Player in the protected-video notice`.

### Task 6: Records and docs

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md` (amendment note pointing at the one-click spec), `chromium/STATUS.md` (X2 row evidence), `chromium/PLATFORMS.md` (per-platform install), `chromium/scenarios/windows-row-evidence.json`, `chromium/scenarios/linux-row-evidence.json` (X2 runs)

- [ ] **Step 1:** Write the records with the run ids from Tasks 2-5; regenerate STATUS progress with `node chromium/tools/progress.mjs`.
- [ ] **Step 2:** Run the fork suite. Expected: pass.
- [ ] **Step 3: Commit** `Record one-click Player install` and push to `chromium/next`.

### Task 7: Pin the real key and check the real install (after Player's first release)

**Files:**
- Modify: `chromium/blanc/browser/ui/player_install_key.h`
- Create: `chromium/tools/player-install-key.test.mjs`, `chromium/tests/real-player-install.mjs`

- [ ] **Step 1: Write the failing test** `player-install-key.test.mjs`: the header's 32 bytes equal the raw key in `build/player-install-key.pub` (from Plan A, made by the owner) and `kPlayerInstallKeyPinned` is `true`.
- [ ] **Step 2:** Pin the key; refresh the source map; run the fork suite. Expected: pass.
- [ ] **Step 3:** After Player's release and the website PR that publishes the install file: run `real-player-install.mjs` (real install file, real Player, a protected test page plays in Player) on the Mac Studio, a hosted Windows runner and a hosted Ubuntu 24.04 runner with the restriction on. Expected: pass on all three.
- [ ] **Step 4: Commit** `Pin Blanc Player's install key` and push. Turning `kBlancPlayerPublic` on is the next beta's change, after the owner's go.
