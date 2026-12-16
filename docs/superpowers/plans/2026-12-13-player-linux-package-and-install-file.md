# Blanc Player's Linux Package and Install File Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Player's release ships Linux as `.deb` and `.rpm` packages instead of an AppImage, and writes a signed install file that Blanc's notice reads on Mac and Windows.

**Architecture:** Everything here lives on `main` (bnfy/blanc#1959's branch, or a PR after it). electron-builder builds Player's ECS app as `deb` and `rpm` with Blanc's launcher as the program and its AppArmor profile; Player's updater turns off for package installs. `scripts/player-install-file.mjs` writes and Ed25519-signs the install file during `scripts/release-player.sh`. Publishing the packages to `pkg.blanc.day` is Plan B (`chromium/next`); this plan only calls its RPM-signing command.

**Tech Stack:** Node 22 (`node --test`), bash, electron-builder 26.17 (fpm targets), GitHub Actions, 1Password CLI.

**Spec:** `docs/superpowers/specs/2026-12-13-player-one-click-install-design.md` (owner-approved December 13, 2026). Read it first.

**Sibling plans:** `docs/superpowers/plans/2026-12-13-linux-repository-carries-player.md` (Plan B), `docs/superpowers/plans/2026-12-13-fork-player-one-click-install.md` (Plan C).

## Global Constraints

- Package names: `blanc-player_<version>_amd64.deb` and `blanc-player-<version>.x86_64.rpm` (Linux x64 only), package name `blanc-player`, installed under `/opt/Blanc Player/`.
- Install file: `player-install.json` + `player-install.json.sig`, schemaVersion 1, keys `mac-arm64` and `windows-x64` only, addresses starting `https://github.com/bnfy/blanc-player/releases/download/`, Ed25519 over the exact bytes, signature base64.
- Signing key: 1Password item **Blanc Player Install Signing** (vault Dev); public half committed at `build/player-install-key.pub` (PEM). The private key is never printed, written to disk outside a `mktemp` file removed by `trap`, or passed in argv.
- Player never runs without its sandbox: no `--no-sandbox`, no fallback.
- Blanc's repository source, when Player adds it, is byte-identical to Blanc Beta's: apt `/etc/apt/sources.list.d/blanc-beta.list` containing exactly `deb [arch=amd64 signed-by=/usr/share/keyrings/blanc-beta.gpg] https://pkg.blanc.day/deb stable main`; dnf `/etc/yum.repos.d/blanc-beta.repo` with Blanc Beta's section (`chromium/patches/0115-blanc-linux-installer.patch`, the `.repo` template) except `gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-blanc` (the after-install script copies the key there; a space in a `file://` key path is fragile in dnf). Key: `chromium/linux/keys/blanc-repository.asc` (fingerprint `50D361974F477C8C87E117BD95AE97ABCACFEE6C`).
- Tests are named literally: `node --test -- <files>`. Never launch Electron or Playwright on the owner's MacBook Pro; desktop checks run in CI.
- Merge commits only; no model names in commits or PR text; commit lines end with the attribution the session gives.
- Nothing about Player becomes public in this plan; `/player` stays gated by `site/src/data/blanc-player.json`.

## Review Focus

1. A Debian/Ubuntu machine that already has Blanc Beta's source: installing Player must not add a second source (apt's "Conflicting values set for option Signed-By"). Test in Task 3's container check with Blanc Beta's list file present.
2. Removing Blanc Beta while Player stays: Player must get its source back (daily job) unless the person opted out. Test in Task 3.
3. Running `blanc-player` from a terminal: it must go through the launcher (CDM preload), or protected video silently fails. Test: `/usr/bin/blanc-player` resolves to `/opt/Blanc Player/blanc-ecs-launcher` (Task 3).
4. Ubuntu 24.04 with `kernel.apparmor_restrict_unprivileged_userns=1`: Player starts with its sandbox and plays. Test in Task 4 (no `ci-enable-linux-sandbox.sh`).
5. An install file whose bytes change after signing (a reformatted JSON) must fail verification. Test in Task 1.

---

### Task 1: The install file and its key

**Files:**
- Create: `scripts/player-install-file.mjs`, `scripts/make-player-install-key.command`
- Test: `test/unit/player-install-file.test.js`

**Interfaces:**
- Produces: `buildInstallFile({ version: string, assets: Array<{ platform: 'mac-arm64'|'windows-x64', name: string, size: number, sha256: string }> }) -> Buffer` (stable key order, two-space JSON, trailing newline); `signInstallFile(bytes: Buffer, privateKeyPem: string) -> string` (base64); `verifyInstallFile({ bytes: Buffer, signature: string, publicKeyPem: string }) -> object` (throws on any failure, returns the parsed file); CLI `node scripts/player-install-file.mjs --version X.Y.Z --dir <stage> --out <folder>` reading the private key PEM from stdin, writing `player-install.json` and `.sig`, and verifying with `build/player-install-key.pub`.

- [ ] **Step 1: Write the failing tests** in `test/unit/player-install-file.test.js` (generate a throwaway key with `crypto.generateKeyPairSync('ed25519')`):
  - `builds the file from the staged Mac zip and Windows installer`: `JSON.parse(buildInstallFile(...))` deep-equals `{schemaVersion: 1, version: '1.56.0', files: {'mac-arm64': {url: 'https://github.com/bnfy/blanc-player/releases/download/v1.56.0/Blanc-Player-1.56.0-arm64-mac.zip', size, sha256}, 'windows-x64': {...Blanc-Player-Setup-1.56.0.exe...}}}`.
  - `refuses a Linux entry, a Blanc file name, an unknown platform, a non-hex sha256 and a size of 0 or over 400 MB`: each throws.
  - `a signature verifies, and fails after any byte changes or with another key`: re-serializing with `JSON.stringify(JSON.parse(bytes))` (no indentation) must fail `verifyInstallFile`.
  - `the CLI reads the key from stdin and never prints it`: spawn with the PEM on stdin and a stage folder of two fake files; stdout and stderr don't contain `PRIVATE KEY`; output files verify.
- [ ] **Step 2:** Run `node --test -- test/unit/player-install-file.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `scripts/player-install-file.mjs`** with `node:crypto` (`sign(null, bytes, key)` / `verify(null, ...)`), hashing staged files itself (never trusting `assets` hashes from elsewhere in the CLI path).
- [ ] **Step 4: Write `scripts/make-player-install-key.command`** (owner-run, Terminal): refuses if `build/player-install-key.pub` or the 1Password item exists; generates the pair with `openssl genpkey -algorithm ed25519` into a `mktemp -d` folder removed by `trap`; `op item create --vault Dev --category "Secure Note" --title "Blanc Player Install Signing"` with the private PEM in a concealed field `private key` (passed by a template file, not argv); writes the public PEM to `build/player-install-key.pub`; prints only the public key and its SHA-256. Add a test in the same file asserting the script contains no `echo "$PRIVATE` / `cat` of the private file to stdout and uses `trap`.
- [ ] **Step 5:** Run the tests. Expected: PASS. Run `npx eslint --max-warnings=0 scripts/player-install-file.mjs test/unit/player-install-file.test.js` and `shellcheck -S warning scripts/make-player-install-key.command`.
- [ ] **Step 6: Commit** `Write and sign Blanc Player's install file`.

### Task 2: Player's updater stays off for package installs

**Files:**
- Modify: `src/main/updater-policy.js` (`resolveUpdaterPolicy`)
- Test: `test/unit/updater-policy.test.js`

**Interfaces:**
- Produces: `resolveUpdaterPolicy({ isPackaged, env, platform, isFlatpak, packageType = readPackageType() })`, where `readPackageType()` reads `path.join(process.resourcesPath, 'package-type')` (electron-builder writes `deb` or `rpm` there for package targets) and returns `null` when absent.

- [ ] **Step 1: Write the failing tests**: `a Linux deb or rpm install takes updates from Blanc's repository`: `resolveUpdaterPolicy({isPackaged: true, platform: 'linux', env: {}, packageType: 'deb'})` returns `enabled: false` and `mode: 'linux-package'`, the same for `'rpm'`; `'deb'` on `darwin` and `null` on Linux keep today's result.
- [ ] **Step 2:** Run `node --test -- test/unit/updater-policy.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement: `disabled('updates for this copy come from Blanc\'s package repository')` with `mode: 'linux-package'`, checked after the development check and before the channel check.
- [ ] **Step 4:** Run it with `test/unit/ecs-updater-policy.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `Leave Player's Linux updates to Blanc's repository`.

### Task 3: Player builds `.deb` and `.rpm` on Linux

**Files:**
- Modify: `build/player.config.cjs` (`linux.target`, `deb`, `rpm`, `linux.desktop.entry.Exec`, `extraFiles`)
- Create: `build/player-linux/after-install.tpl`, `build/player-linux/after-remove.tpl`, `build/player-linux/blanc-player-repository` (the daily job, installed as `/etc/cron.daily/blanc-player`), `build/player-linux/blanc-player.metainfo.xml`
- Modify: `scripts/verify-linux-desktop-entry.js` (Player package mode)
- Test: `test/unit/player-packaging.test.js`, `test/unit/player-linux-scripts.test.js`

**Interfaces:**
- Produces: the two packages named as in Global Constraints. Inside: `/opt/Blanc Player/blanc-ecs-launcher` (from `ecs-production-packaging.cjs`'s `afterPack`), `/opt/Blanc Player/blanc-repository.asc`, `/usr/bin/blanc-player` → the launcher, `/usr/share/applications/blanc-player.desktop` with `Exec="/opt/Blanc Player/blanc-ecs-launcher" %U` and `StartupWMClass=blanc-player`, `/usr/share/metainfo/blanc-player.metainfo.xml` (component id `blanc-player.desktop`), `/etc/apparmor.d/blanc-player` installed by the after-install script from electron-builder's template (`userns` for `/opt/Blanc Player/blanc-player`).

- [ ] **Step 1: Write the failing tests** in `test/unit/player-packaging.test.js`: the Player config's `linux.target` is `[{target: 'deb', arch: ['x64']}, {target: 'rpm', arch: ['x64']}]` with no AppImage; `deb.artifactName` is `blanc-player_${version}_amd64.${ext}` and `rpm.artifactName` is `blanc-player-${version}.x86_64.${ext}`; `deb.afterInstall`/`rpm.afterInstall` point at `build/player-linux/after-install.tpl`; the desktop entry's `Exec` runs the launcher. In `test/unit/player-linux-scripts.test.js` (skips off Linux except the static checks): the after-install script contains Blanc Beta's apt line verbatim, writes it only when `grep -rqs 'https://pkg.blanc.day/deb' /etc/apt/sources.list.d` fails, honors `repo_add=false` in `/etc/default/blanc-player`, links `/usr/bin/blanc-player` to the launcher, and keeps electron-builder's AppArmor block; the after-remove script removes the source and keyring only on purge/erase and only when `blanc-beta` isn't installed; `shellcheck -S warning` passes on all three scripts.
- [ ] **Step 2:** Run `node --test -- test/unit/player-packaging.test.js test/unit/player-linux-scripts.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement the config and scripts.** Start `after-install.tpl` from `node_modules/app-builder-lib/templates/linux/after-install.tpl` (keep its AppArmor and sandbox blocks, `${...}` placeholders intact). The daily job re-adds the source when none mentions `pkg.blanc.day` and `repo_add` isn't `false`. The `.repo` section is Blanc Beta's from patch 0115's template with `@@MENUNAME`/`@@INSTALLDIR` filled as for `blanc-beta`, except `gpgkey`. Copy `chromium/linux/keys/blanc-repository.asc` in through `extraFiles`; dearmor to `/usr/share/keyrings/blanc-beta.gpg` with `gpg --dearmor` only when that keyring is absent.
- [ ] **Step 4: Extend `scripts/verify-linux-desktop-entry.js`** with `--player-package <deb>`: reads the entry with `dpkg-deb --fsys-tarfile`, requires the Exec, `StartupWMClass`, no `x-scheme-handler`, no `WebBrowser`.
- [ ] **Step 5:** Run the tests. Expected: PASS.
- [ ] **Step 6: Commit** `Package Blanc Player for Linux as deb and rpm`.

### Task 4: The native workflow builds, installs and plays the packages

**Files:**
- Modify: `.github/workflows/release-windows-linux.yml` (`player-linux` job)
- Modify: `test/desktop/player-drm-smoke.mjs` (accept `BLANC_PLAYER_LAUNCHER` for an installed package)
- Test: `test/unit/release-windows-linux-player.test.js`

**Interfaces:**
- Consumes: Task 3's packages.
- Produces: release artifact `Blanc-Player-Linux-${{ github.run_id }}-release` holding exactly the `.deb` and the unsigned `.rpm` (no AppImage, no `latest-linux.yml`); validation artifact the same files.

- [ ] **Step 1: Write the failing tests**: the `player-linux` job installs `rpm` (for rpmbuild) before building; builds with `node scripts/build-ecs-production.cjs --release --flavor player --linux --x64` in release mode; requires both package files and refuses an AppImage in `dist/`; never runs `scripts/ci-enable-linux-sandbox.sh` before the playback step and asserts `cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns` is `1`; installs with `sudo apt-get install -y ./dist/blanc-player_*_amd64.deb`; checks `/etc/apparmor.d/blanc-player` is loaded (`sudo aa-status | grep -q blanc-player`); runs the playback smoke with `BLANC_PLAYER_LAUNCHER='/opt/Blanc Player/blanc-ecs-launcher'`; then, in `debian:12` and `fedora:45` containers, installs the package (`dnf install -y --nogpgcheck` for the unsigned rpm), checks the source file rules from Task 3 (fresh system, Blanc Beta's list present, `repo_add=false`), and removes it.
- [ ] **Step 2:** Run `node --test -- test/unit/release-windows-linux-player.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement the workflow changes** and the smoke's launcher option (the smoke still refuses a non-Player package by reading `/opt/Blanc Player/resources/app.asar`'s flavor).
- [ ] **Step 4:** Run the test. Expected: PASS. Then dispatch one validation run on the branch: `gh workflow run release-windows-linux.yml --ref <branch> -f mode=validation -f flavor=player -f runtime=ecs -f platform=linux -f source_sha=<head>`; expected: success, with the playback evidence showing the restriction on.
- [ ] **Step 5: Commit** `Build, install and play Player's Linux packages in CI`.

### Task 5: The release command ships the packages and the install file

**Files:**
- Modify: `scripts/release-player.sh`, `scripts/verify-release-manifest.mjs` (`--flavor player` Linux set), `scripts/verify-player-update-metadata.mjs` (platforms `mac,windows` only)
- Modify: `docs/blanc-player-release.md`, `docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md` (Linux is packages; amendment note)
- Test: `test/unit/release-player-script.test.js`, `test/unit/release-manifest.test.js`, `test/unit/player-update-metadata.test.js`

**Interfaces:**
- Consumes: Task 1 CLI; Plan B's `chromium/linux/owner/player-sign-rpm.command <unsigned.rpm> <signed.rpm>` run from `BLANC_PLAYER_REPOSITORY_CHECKOUT` (a clean `chromium/next` checkout).
- Produces: the GitHub release's Linux assets are the `.deb` and the repository-signed `.rpm`; the release folder holds `install/player-install.json` and `.sig`; the command ends by printing Plan B's `chromium/linux/owner/player-repository.command <version>` as the next step.

- [ ] **Step 1: Write the failing tests**: the manifest check with `--flavor player` requires `blanc-player_X_amd64.deb` and `blanc-player-X.x86_64.rpm` when Linux is in the set and refuses an AppImage or `latest-linux.yml`; the metadata check refuses `--platforms linux`; the release script requires `build/player-install-key.pub` at the source checkout's HEAD, requires `BLANC_PLAYER_REPOSITORY_CHECKOUT` when `BLANC_PLAYER_PLATFORMS` includes `linux` (runs with `linux` and no checkout exit non-zero before any network call), signs the rpm before writing `SHA256SUMS`, reads the private install key with `op read` piped to the CLI's stdin, and writes the install file only after the draft read-back passes.
- [ ] **Step 2:** Run `node --test -- test/unit/release-player-script.test.js test/unit/release-manifest.test.js test/unit/player-update-metadata.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement**, keeping the existing order: build Mac, dispatch native, download artifacts, sign rpm, manifest, checksums, Sigstore, draft, read back, install file, publish.
- [ ] **Step 4:** Run the tests plus `bash -n scripts/release-player.sh` and `shellcheck -S warning scripts/release-player.sh`. Expected: PASS.
- [ ] **Step 5: Commit** `Ship Player's Linux packages and its install file from the release command`.

### Task 6: `/player` describes the packages and publishes the install file

**Files:**
- Modify: `site/src/pages/[player].astro`, `site/src/data/blanc-player.json` (`preview.downloads` Linux rows: `linux-deb`, `linux-rpm`), `docs/website-blanc-player-1.56.0-claims.json`
- Test: `test/unit/site-blanc-player.test.js`

**Interfaces:**
- Produces: when `release` is set, `site/public/player-install.json` and `.sig` must exist and equal the release's install file; when `release` is null they must not exist.

- [ ] **Step 1: Write the failing tests**: the Linux row offers both packages with the sentence "x64 .deb or .rpm. Installing it adds Blanc's package repository, which brings Blanc Player's updates."; a second sentence "With Blanc Beta installed, run sudo apt install blanc-player or sudo dnf install blanc-player." (both in the ledger, `releaseBacked: true`); no `AppImage` anywhere on the page or in the data; the install file exists only with a named release, verifies against `build/player-install-key.pub`, and its version and hashes equal `release`'s.
- [ ] **Step 2:** Run `node --test -- test/unit/site-blanc-player.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the page, data and ledger changes (drop the AppImage-manager sentence and its claim).
- [ ] **Step 4:** Run the test, then `npm run site:build` and `BLANC_SITE_PLAYER_PREVIEW=1 npm run site:build` (background). Expected: both pass; only the preview emits `player.html`.
- [ ] **Step 5: Commit** `Describe Player's Linux packages on its download page`.
