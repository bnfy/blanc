# Blanc 1.57 Offers Blanc 2: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blanc 1.57 offers, downloads and starts the move to Blanc 2, at once for people who ask and by share for everyone else.

**Architecture:** A pure module reads a small offer file from blanc.day and decides. A second electron-updater instance, separate from the one that updates Blanc 1, downloads and checks the Blanc 2 file named in the offer. A controller joins the two, asks the person, reads the offer again on their click, and installs.

**Tech Stack:** Electron main process (CommonJS), electron-updater's `MacUpdater`/`NsisUpdater` with a `custom` provider, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-28-blanc-1-to-blanc-2-upgrade-design.md`. Blanc 2's own half is `2026-12-28-blanc-2-move-installer.md`.

## Global Constraints

- Branch from `origin/main`; no Blanc 2 file or offer is published by this plan.
- Offer address: `https://blanc.day/updates/blanc-2/<mac|windows|linux>.json`. A share of 0, a missing file or anything malformed means no offer.
- Files come only from `github.com/bnfy/blanc/releases/`, over HTTPS, and are refused unless size and SHA-512 match.
- Blanc 2 never installs itself on quit. It installs only after **Update to Blanc 2** is clicked and the offer is read again.
- **Not Now** asks again after 7 days, or when the person checks.
- Never offered: Intel Macs, Blanc Player, Flatpak copies, development builds.
- Nothing about the person is sent. The random place (0–99) stays on the computer.
- Every new string goes in `copy/messages/en.json` and all five translations in the same change (`npm run copy:build`, then `copy:ack` per language).

## Review Focus

1. An Intel build of Blanc on an Apple Silicon Mac (Rosetta): offered Blanc 2, because the Mac can run it (Task 2).
2. blanc.day can't be reached during a check by hand: "couldn't check", never "You're up to date" (Task 5).
3. The computer's clock is set back after **Not Now**: Blanc asks again instead of staying silent for good (Task 2).
4. The offer changes to a newer Blanc 2 while the old one is downloaded: the old file is dropped, not installed (Task 5).
5. **Check for Updates…** is chosen twice, or while a Blanc 1 update is downloading: one download at a time, Blanc 1's first (Task 5).

## Wording that still needs the owner's approval

The design fixed the main text. These lines are new:

- Passkeys (Mac, only if they turn out not to move): "Passkeys you saved in Blanc with Touch ID don't move to Blanc 2."
- Linux title and detail: "Blanc 2 is ready for you" / "Blanc 2 comes as a package. Install it with this command, then open it from your apps menu." Buttons **Copy Command**, **Open Download Page**, **Not Now**.
- The Linux commands: `wget -O blanc.deb <address> && sudo apt install ./blanc.deb`, and `sudo dnf install <address>`.
- Linux, on a system the commands don't fit: "Blanc 2 comes as a package. Get it from the Download page, then open it from your apps menu."
- Linux, once Blanc 2 is installed: "Blanc 2 is installed" / "You can delete this older Blanc file: {path}". Buttons **Open Blanc 2**, **Not Now**.
- Paused after the download: "Blanc 2 isn't available right now" / "Blanc keeps working as before."
- Settings → Help, under "Connections Blanc can make": "Blanc also asks blanc.day whether Blanc 2 is ready for you."

---

### Task 1: A manual check tells the truth

**Files:** Modify `src/main/updater.js` (`checkForUpdatesManually`). Test: `test/unit/updater.test.js`.

- [ ] **Step 1: Failing test.** `a newer version Blanc may not install is not called downloading`: the fake updater resolves `{isUpdateAvailable: false, updateInfo: {version: '9.0.0'}}`; assert the dialog's message is `t('update.current.message')`, and that `{isUpdateAvailable: true, updateInfo: {version: '9.0.0'}}` still gives `t('update.downloading.message', {version: '9.0.0'})`.
- [ ] **Step 2:** `node --test test/unit/updater.test.js` fails on the first assertion.
- [ ] **Step 3:** Decide on `result?.isUpdateAvailable === true`, not on the version numbers.
- [ ] **Step 4:** The file passes. **Step 5:** Commit.

### Task 2: The offer and the decision

**Files:** Create `src/main/blanc-2-offer.js`. Test: `test/unit/blanc-2-offer.test.js`.

**Interfaces, produces:**
- `parseOffer(text: string, {platform, fileOrigin?: string}) → Offer | null`
- `decide({offer, platform, arch, translated, asked, place, declinedAt, now}) → {action: 'download' | 'instructions' | 'none', reason?: 'no-offer' | 'paused' | 'intel' | 'not-your-turn' | 'declined'}`
- `ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000`, `offerUrl(platform) → string`

An offer file:

```json
{"schema": 1, "version": "2.0.0", "share": 10, "signIns": true, "passkeys": true,
 "file": {"url": "https://github.com/bnfy/blanc/releases/download/v2.0.0/Blanc-2.0.0-mac-arm64.zip",
          "size": 180000000, "sha512": "<88 base64 characters>"}}
```

Linux has `"packages": {"deb": URL, "rpm": URL}` in place of `file`: two of Blanc's own GitHub release files, both of one build. Blanc writes the command itself, so the website can never put another command in front of people.

- [ ] **Step 1: Failing tests.**

```js
const mac = (o = {}) => JSON.stringify({ schema: 1, version: '2.0.0', share: 10, signIns: true, passkeys: true,
  file: { url: 'https://github.com/bnfy/blanc/releases/download/v2.0.0/Blanc-2.0.0-mac-arm64.zip', size: 9, sha512: 'A'.repeat(86) + '==' }, ...o });
const offer = parseOffer(mac(), { platform: 'darwin' });
const ask = (o) => decide({ offer, platform: 'darwin', arch: 'arm64', translated: false, asked: false, place: 50, declinedAt: 0, now: 1e12, ...o });

test('asking gets Blanc 2 whatever the share; waiting takes your turn', () => {
  assert.deepEqual(ask({ asked: true }), { action: 'download' });
  assert.deepEqual(ask({ place: 10 }), { action: 'none', reason: 'not-your-turn' });
  assert.deepEqual(ask({ place: 9 }), { action: 'download' });
});
test('a share of 0 stops everyone', () => {
  const paused = parseOffer(mac({ share: 0 }), { platform: 'darwin' });
  assert.deepEqual(ask({ offer: paused, asked: true, place: 0 }), { action: 'none', reason: 'paused' });
});
test('Intel Macs are never offered it; Rosetta on Apple Silicon is', () => {
  assert.deepEqual(ask({ arch: 'x64', asked: true }), { action: 'none', reason: 'intel' });
  assert.deepEqual(ask({ arch: 'x64', translated: true, asked: true }), { action: 'download' });
});
test('Not Now lasts a week, and a clock set back does not extend it', () => {
  const day = 86400000;
  assert.equal(ask({ place: 0, declinedAt: 1e12 - 6 * day }).reason, 'declined');
  assert.equal(ask({ place: 0, declinedAt: 1e12 - 7 * day }).action, 'download');
  assert.equal(ask({ place: 0, declinedAt: 1e12 + day }).action, 'download');
  assert.equal(ask({ asked: true, declinedAt: 1e12 }).action, 'download');
});
```

  Also `a damaged offer is no offer`: `parseOffer` returns `null` for `''`, `'{'`, `'[]'`, text over 16 KB, schema 2, version `1.58.0`, share `-1`, `101`, `10.5` and `"10"`, a missing `signIns`, size 0, a short `sha512`, and for these addresses: `http:`, `github.com.evil.test`, `user@github.com`, another repository, a query string, `.exe` on a Mac, `.zip` on Windows. `fileOrigin` admits exactly that origin and nothing else. Linux with commands gives `instructions`; a command holding a newline gives `null`.
- [ ] **Step 2:** They fail: module not found. **Step 3:** Implement, with no Electron import. **Step 4:** They pass. **Step 5:** Commit.

### Task 3: The tool that writes the offer

**Files:** Create `scripts/blanc-2-offer.mjs`. Modify `site/public/_headers`. Test: `test/unit/blanc-2-offer-tool.test.js`, `test/site/header.test.mjs`.

**Interfaces, consumes:** `parseOffer`. **Produces:** `node scripts/blanc-2-offer.mjs set <platform> --version X --file PATH --url URL --[no-]sign-ins --[no-]passkeys`, `share <platform> <0-100>`, `show`. Output: `site/public/updates/blanc-2/<platform>.json`.

- [ ] **Step 1: Failing tests.** `set` starts at share 0 and records the real file's size and SHA-512; `share windows 10` changes only that number; a result `parseOffer` refuses is never written, and the old file stays; `share` on a missing offer fails.
- [ ] **Step 2–4:** Fail, implement (write to a temporary file, then rename), pass.
- [ ] **Step 5:** `_headers`: `/updates/blanc-2/*` gets `Content-Type: application/json` and `Cache-Control: public, max-age=300, must-revalidate`. No offer file is committed. Commit.

### Task 4: A separate updater for Blanc 2

**Files:** Create `src/main/blanc-2-updater.js`. Modify `src/main/updater.js` (`installWindowsSignatureVerifier` takes `updater = autoUpdater`). Test: `test/unit/blanc-2-updater.test.js`.

**Interfaces, consumes:** `Offer`, `createWindowsUpdateTrustGate`. **Produces:** `createBlanc2Updater({offer, platform, logger, onProgress}) → {download(): Promise<void>, install(): void, discard(): Promise<void>, isReady(): boolean}`.

- [ ] **Step 1: Failing tests** with a fake `electron-updater` exporting `MacUpdater`, `NsisUpdater` and `Provider`: the instance is not the shared `autoUpdater`; `autoDownload`, `autoInstallOnAppQuit` and `allowDowngrade` are false, `disableDifferentialDownload` and `disableWebInstaller` true; the provider returns the offer's version, address, size and hash; a finished file whose size isn't the offer's rejects `download()`, and so does, on Windows, one from another publisher; both leave `isReady()` false; `install()` before `isReady()` throws.
- [ ] **Step 2–4:** Fail, implement, pass. Use `new MacUpdater({provider: 'custom', updateProvider: Blanc2Provider, offer})` and the same for `NsisUpdater`; the Windows trust gate gets `installOnQuit: false`; `install()` is `quitAndInstall(true, true)` on Windows and `quitAndInstall()` on the Mac, as `update-restart.js` does; `discard()` clears the instance's `downloadedUpdateHelper`.
- [ ] **Step 5:** `node --test test/unit/updater*.test.js test/unit/windows-update*.test.js test/unit/ecs-*updater*.test.js` still passes. Commit.

### Task 5: Asking, and starting the move

**Files:** Create `src/main/blanc-2-move.js`. Modify `copy/messages/*.json`. Test: `test/unit/blanc-2-move.test.js`.

**Interfaces, consumes:** Tasks 2 and 4. **Produces:** `createBlanc2Move({readOffer, store, makeUpdater, showDialog, t, context, canStart, platform, arch, translated, now}) → {check({asked}): Promise<'asked-person' | 'downloading' | 'instructions' | 'none' | 'intel' | 'failed'>, isOffered(): boolean}`. `readOffer()` resolves to text, resolves to `null` for a 404, and rejects when it can't reach the server. `context()` gives `{usesUblock, hasPasskeys, linuxFamily}`.

- [ ] **Step 1: Failing tests.**
  - Asked at share 10: downloads, then shows the dialog; **Update to Blanc 2** reads the offer again and installs.
  - The second read says share 0, or another version or hash: `discard()` runs, `install()` never does, and the person sees "Blanc 2 isn't available right now".
  - **Not Now** stores `declinedAt`; nothing installs.
  - Two checks at once make one updater. `canStart()` false returns `none` and downloads nothing.
  - `readOffer` rejecting returns `failed`; `null` returns `none`.
  - `isOffered()` answers from the last offer read, as if the person had asked: true at share 1 when it isn't their turn yet or they chose **Not Now**, false at share 0, on an Intel Mac and before any offer was read.
  - The place is made once with `crypto.randomInt(100)` and reused after a restart.
  - The detail text: with `signIns: false` it leaves out "and sign-ins"; the uBlock Origin line only with `usesUblock`; the passkey line only with `hasPasskeys` and `passkeys: false`; the Blanc Player line on Mac and Windows.
- [ ] **Step 2–4:** Fail, implement, pass. The design's wording is copied exactly.
- [ ] **Step 5:** `npm run copy:build && npm run copy:check`. Commit.

### Task 6: Menu, timer and Settings

**Files:** Modify `src/main/updater.js`, `src/main/updater-policy.js`, `src/main/main.js`, `src/main/pages.js`, `src/main/tab-preload.js`, `src/renderer/pages/settings.html`, `settings.js`, `browser-api/bridges.json`. Test: `updater.test.js`, `updater-policy.test.js`, `settings-help-bridge.test.js`.

- [ ] **Step 1: Failing tests.** After an automatic or manual check finds no Blanc 1 update, `move.check` runs once with the right `asked`; it doesn't run when one was found or is downloaded, for Blanc Player, or when the updater is off. A manual check shows one dialog, never "up to date" after an offer; `failed` shows `update.checkFailed.message`. In staging mode only, `BLANC_2_OFFER_URL` replaces the address and its origin becomes `fileOrigin`; in production it is ignored.
- [ ] **Step 2–4:** Fail, implement, pass. `readOffer` uses an in-memory session of its own, sends no cookies, refuses redirects, stops at 16 KB and after 15 seconds.
- [ ] **Step 5:** Settings → About gets a button `#updateToBlanc2` (`move.update`), hidden unless `isOffered()`, calling `pages:settings:update-to-blanc-2`, allowed for `settings` only. `npm run browser-api:build && npm run browser-api:check`. Commit.

### Task 7: The Intel notice

**Files:** Create `src/main/intel-notice.js`. Modify `main.js`, `settings.html`, `settings.js`, copy. Test: `test/unit/intel-notice.test.js`.

- [ ] **Step 1: Failing test.** `shouldShow({platform, arch, translated, flavor, seen})` is true only for `darwin`, `x64`, not translated, `blanc`, not seen.
- [ ] **Step 2–4:** Fail, implement, pass. The text is the one approved on December 23, 2026, word for word, from gate G3 of the readiness plan. **Export Favorites…** opens the Favorites page. Settings → About keeps the first sentence of the notice for good.
- [ ] **Step 5:** Commit.

### Task 8: Linux

**Files:** Create `src/main/blanc-2-linux.js`. Modify `blanc-2-move.js`, `main.js`. Test: `test/unit/blanc-2-linux.test.js`.

- [ ] **Step 1: Failing tests.** `packageFamily(osRelease)` gives `deb` for Ubuntu, Debian and `ID_LIKE=debian`, `rpm` for Fedora and `ID_LIKE="rhel fedora"`, else `null`. With `null` the dialog has no command, only **Open Download Page**. **Copy Command** copies the command and runs nothing. When `/opt/bnfy/blanc` exists, launch shows the "installed" text with the `APPIMAGE` path once per 7 days, and deletes nothing.
- [ ] **Step 2–5:** Fail, implement, pass, commit.

### Task 9: Prove it in a packaged build

**Files:** Create `test/desktop/packaged-blanc-2-offer-smoke.mjs`. Modify `package.json` (`test:packaged:blanc-2-offer`), `docs/press/release-notes/unreleased.md`.

- [ ] **Step 1:** The smoke serves an offer over loopback in staging mode and drives a packaged app: share 0 offers nothing; share 0 to 100 offers it; a wrong hash and a cut-off download leave Blanc running; a pause between download and click installs nothing.
- [ ] **Step 2:** `npm run test:unit`, `npm run lint`, `npm run substrate:check`, the acceptance suite on the Mac Studio, and the smoke on a signed Mac package and the Windows validation installer.
- [ ] **Step 3:** Open the pull request. 1.57 isn't released until the rehearsal in the other plan passes.
