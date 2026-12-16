# Blanc Player Reduced Role Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Electron build's Player flavor into a video window: one window per site, a Picture Reel Island, a recent-sites window, a short Settings page, and every other Blanc feature refused, while Blanc itself is unchanged.

**Architecture:** A Player mode of the existing app. Player windows are window runtimes carrying `runtime.player = { site }`, like `runtime.mini`. One pure allowlist (`src/main/player-surface.js`) decides which IPC channels, internal pages, browser commands and overlay modes exist in Player; `chromeHandle`/`chromeOn`, the `pages:*` handler, `showOverlay`, `openInternalPage`, the shortcut table and the menu all ask it. Pure rule modules hold the site, link, recent-sites and window-placement rules; `main.js` wires them.

**Tech Stack:** Electron (castLabs ECS), plain JS, `node --test`, Cucumber + Playwright-Electron (`test/desktop/`), `tldts-experimental` (MIT, already in the tree via the blocker) for registrable domains.

**Spec:** `docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md` (approved November 30, 2026). Read it with this plan; its mockup is `2026-11-30-blanc-player-reduced-role-mockups.jpg` beside it.

## Global Constraints

- Every Player change is gated on `isPlayer()` from `src/main/flavor.js`; in the Blanc flavor the app behaves exactly as today, and the existing unit and acceptance suites pass unchanged.
- Player features are refused by the allowlist, never only hidden (spec anti-goals).
- A site is a page's registrable domain; a host with none (IP address, `localhost`) is its own site; only `http`/`https` pages open.
- Strings live in `copy/messages/en.json` under `player.*` and are added to `de`, `es`, `fr`, `it`, `pt-BR` in the same commit, acknowledged with `npm run copy:ack -- <locale> <keys>`; run `npm run copy:build`. Never `innerHTML` a message.
- Exact copy (spec): Island brand "Blanc Player"; button "Blanc", accessible name "Switch to Blanc"; first-visit "**Blanc Player plays protected video for Blanc.** Your tabs, Favorites and Spaces stay in Blanc." with "Got it"; home "Blanc Player", "Plays protected video for Blanc. Sites open here when Blanc sends them.", empty "Open a protected video in Blanc and it will play here.", "Open Blanc"; download "Saved to Downloads" with "Show"; update "Restart to Update"; menu "Allow Ads on {site}" / "Block Ads on {site}", "Recent Sites", "About Blanc Player"; context menu "Open Link in Blanc"; Settings "Clear Site Data".
- Player's chrome is always the dark Picture Reel material; new color values go in `tokens/tokens.json` first, then `npm run tokens:build` and `npm run tokens:check`; text contrast at least 4.5:1 on the face.
- A preload or channel change updates `browser-api/contract.json` (or `bridges.json` for `bowserPages`) and runs `npm run browser-api:build`; commit the regenerated vectors.
- Every new `accelerator:` comes from `src/main/menu-accelerators.js`; its no-clash test covers Player's table.
- Commit messages name no AI model and carry no Co-Authored-By trailer (owner rule).
- Run `npm run lint` and `npm run substrate:check` before each commit that touches `src/`.

## Review Focus

1. **A sign-in that crosses domains** (Netflix → nothing; Hulu → `auth.hulu.com`; a "Continue with Google" anchor): must stay in Player. Test in Task 3 (`signInAnchorStays`) and Task 5 (scenario "a sign-in link stays in Player").
2. **A handoff arriving before Player is ready** (cold launch from Blanc 2.0's notice with the address on the command line or `open-url` before `ready`): must open that site's window, not the recent-sites window. Test in Task 4 (scenario "a cold launch with an address opens the site").
3. **A second handoff for an open site whose window is minimized or in full screen:** loads there and brings it forward (restore from minimized). Test in Task 4 (`reuses and restores a minimized site window`).
4. **The last site window closing while Settings or the recent-sites window is open:** Player stays until the last window of any kind closes, then quits. Test in Task 4 (scenario "Player quits with its last window").
5. **A removed shortcut pressed while the page has focus** (⌘T, ⌘L, ⌘⇧T, ⌘1): nothing happens and the key isn't eaten from the page. Test in Task 2 (`player shortcut table drops removed commands`) and Task 6 (scenario "removed shortcuts do nothing").

---

### Task 1: Test-only Player flavor and harness tag

**Files:**
- Modify: `src/main/flavor.js`
- Modify: `test/desktop/support/hooks.js` (beside the `@test-platform-linux` hooks, ~line 549)
- Test: `test/unit/flavor.test.js` (extend)

**Interfaces:**
- Produces: `flavorOf(packageJson, { testFlavor = null } = {}) -> 'blanc' | 'player'`; `testFlavorFromEnv(env, { defaultApp }) -> 'player' | null`; `FLAVOR` computed once as `flavorOf(pkg, { testFlavor: testFlavorFromEnv(process.env, { defaultApp: process.defaultApp === true }) })`. Tag `@test-flavor-player` relaunches the app with `BLANC_TEST_FLAVOR=player`.

- [ ] **Step 1: Write the failing tests**

```js
test('the test flavor applies only to an unpackaged test run and only turns Player on', () => {
  assert.equal(testFlavorFromEnv({ BLANC_TEST: '1', BLANC_TEST_FLAVOR: 'player' }, { defaultApp: true }), 'player');
  assert.equal(testFlavorFromEnv({ BLANC_TEST: '1', BLANC_TEST_FLAVOR: 'player' }, { defaultApp: false }), null);
  assert.equal(testFlavorFromEnv({ BLANC_TEST_FLAVOR: 'player' }, { defaultApp: true }), null);
  assert.equal(testFlavorFromEnv({ BLANC_TEST: '1', BLANC_TEST_FLAVOR: 'blanc' }, { defaultApp: true }), null);
  assert.equal(flavorOf({ productName: 'Blanc' }, { testFlavor: 'player' }), 'player');
  assert.equal(flavorOf({ productName: 'Blanc Player', blancFlavor: 'player' }, { testFlavor: null }), 'player');
});
```

- [ ] **Step 2: Run and see it fail:** `node --test test/unit/flavor.test.js` → FAIL, `testFlavorFromEnv is not a function`.
- [ ] **Step 3: Implement** both functions in `flavor.js` (no `require('electron')`); export `testFlavorFromEnv`.
- [ ] **Step 4: Add the harness hooks:** `Before({ tags: '@test-flavor-player' })` → `ctx.relaunch({ BLANC_TEST_FLAVOR: 'player' })` then `callTestHook(ctx.app, 'reset')`; `After` → `ctx.relaunch()`.
- [ ] **Step 5: Run** `node --test test/unit/flavor.test.js` → PASS; `npm run test:unit` → PASS.
- [ ] **Step 6: Commit** `git commit -m "Player: test-only flavor switch for the acceptance harness"`.

### Task 2: The Player allowlist and its gates

**Files:**
- Create: `src/main/player-surface.js`
- Modify: `src/main/main.js` (`chromeHandle` / `chromeOn` ~11638, `showOverlay` ~5905, `openInternalPage` ~11312, `buildMenuForRuntime` ~12919, browser-shortcut installation)
- Modify: `src/main/pages.js` (its `handle(channel, host, fn)` registration)
- Modify: `src/main/browser-shortcuts.js`, `src/main/menu-accelerators.js`
- Test: `test/unit/player-surface.test.js`, `test/unit/menu-accelerators.test.js` (extend)

**Interfaces:**
- Produces (all default `flavor = FLAVOR`; in `'blanc'` every one returns true):
  - `allowsChannel(channel, flavor) -> boolean`
  - `allowsPage(url, flavor) -> boolean` (Player: `blanc://settings/` and `blanc://player-home/` only)
  - `allowsCommand(commandId, flavor) -> boolean`
  - `allowsOverlayMode(mode, flavor) -> boolean` (Player: `'find'` only)
  - `PLAYER_CHANNELS`, `PLAYER_COMMANDS` frozen sets, exported for tests.
- `PLAYER_CHANNELS`: `chrome:layout`, `chrome:island-rect`, `chrome:island-state`, `chrome:island-proximity`, `chrome:island-covered`, `chrome:strip-hidden`, `chrome:find-result`, `chrome:open-find`, `chrome:tooltip-show`, `chrome:tooltip-hide`, `chrome:page-tint`, `chrome:theme-appearance`, `chrome:onepassword-fill`, `tabs:back`, `tabs:forward`, `tabs:reload`, `tabs:stop`, `tabs:find`, `tabs:find-stop`, `tabs:get-all`, `window:close`, `window:maximize`, `window:minimize`, `overlay:close`, `overlay:escape`, `overlay:hide`, `overlay:show`, plus the Player channels later tasks add (`chrome:player-blanc`, `chrome:player-notice-dismiss`, `chrome:player-notice-action`). Everything else is refused.
- `PLAYER_COMMANDS`: `close-window`, `reload`, `hard-reload`, `back`, `forward`, `find`, `find-next`, `find-previous`, `zoom-in`, `zoom-out`, `zoom-reset`, `toggle-full-screen`, `settings`, `onepassword-fill` (use the ids `browser-shortcuts.js` already defines; add `close-window` there for ⌘W in Player if it isn't one).

- [ ] **Step 1: Write failing tests** in `player-surface.test.js`:
  - `blanc allows everything`: `allowsChannel('chrome:workspaces-open','blanc') === true`, likewise pages, commands, modes.
  - `player refuses Blanc features`: false for `chrome:workspaces-open`, `chrome:open-island`, `tabs:create`, `chrome:favorites-list`, page `blanc://history/`, `blanc://newtab/`, `blanc://mahjong/`, command `new-tab`, `reopen-tab`, `next-tab`, mode `'panel'`, `'palette'`, `'spaces'`, `'shield'`, `'switcher'`.
  - `player keeps the video window`: true for `tabs:back`, `chrome:open-find`, page `blanc://settings/`, `blanc://player-home/`, command `reload`, mode `'find'`.
  - `unknown names are refused in Player`: `allowsChannel('chrome:something-new','player') === false`.
  - In `menu-accelerators.test.js`: `player shortcut table drops removed commands` (Player's table has no `CmdOrCtrl+T`, `CmdOrCtrl+L`, `CmdOrCtrl+Shift+T`, `CmdOrCtrl+1`) and the no-clash check run over Player's table on all three platforms.
- [ ] **Step 2: Run** `node --test test/unit/player-surface.test.js test/unit/menu-accelerators.test.js` → FAIL.
- [ ] **Step 3: Implement `player-surface.js`** (pure, no Electron).
- [ ] **Step 4: Gate the entry points.** `chromeHandle`: in Player, a channel not allowed throws `${channel}: not in Blanc Player`; `chromeOn` drops it silently. `pages.js`'s `handle` refuses the same way. `showOverlay(mode)` returns without showing; `openInternalPage(url)` returns false. Browser-shortcut installation registers only allowed commands in Player, so a removed key is not consumed and reaches the page. `menuAccelerator`'s Player table comes from `PLAYER_COMMANDS`.
- [ ] **Step 5: Build Player's menu** in `buildMenuForRuntime` when `isPlayer()`: app menu (Mac) or File (Windows/Linux) with About Blanc Player, Check for Updates…, Settings…, Quit/Exit; Edit as today; View with Reload, Find…, Actual Size, Zoom In, Zoom Out, Enter Full Screen, Allow/Block Ads on *site* (Task 9 supplies the label), Fill Login from 1Password where available; Window with Minimize, Zoom, Recent Sites (Task 7), open windows; Help with About Blanc Player. Developer tools only when `!app.isPackaged`. The macOS Dock menu (`refreshDockMenu`) offers only Recent Sites in Player (no New Window or New Mini Window), and the mini-window global shortcut is never registered in Player.
- [ ] **Step 6: Run** the unit tests → PASS; `npm run test:unit`, `npm run lint`, `npm run browser-api:check` → PASS.
- [ ] **Step 7: Commit** `"Player: one allowlist refuses every Blanc feature Player doesn't keep"`.

### Task 3: Sites and the link rule

**Files:**
- Create: `src/main/player-sites.js`
- Modify: `package.json` (add `"tldts-experimental": "7.4.10"` to `dependencies`, the version already locked), then `npm install`, `npm run compliance:build`
- Test: `test/unit/player-sites.test.js`

**Interfaces:**
- Produces:
  - `siteOf(url: string) -> string | null`: lowercase registrable domain via `getDomain`; the host for IPs and single-label hosts; null for non-`http(s)`.
  - `SIGN_IN_TARGETS`: frozen list of `{ host, pathPrefix? }`: `accounts.google.com`, `appleid.apple.com`, `idmsa.apple.com`, `www.facebook.com`, `m.facebook.com`, `login.microsoftonline.com`, `login.live.com`, `{ host: 'www.amazon.com', pathPrefix: '/ap/' }`.
  - `isSignInTarget(url) -> boolean`.
  - `playerLinkDecision({ windowSite, sourceUrl, targetUrl, activated, disposition }) -> 'blanc' | 'same-window' | 'allow'`, where `activated` means the link preload reported exactly `targetUrl` within 1000 ms. Rules, in order: a `'new-window'` disposition (a featureful pop-up) → `'allow'`; not activated → `'allow'` for navigations, and for new-tab dispositions `'same-window'` when `siteOf(targetUrl) === windowSite`, else `'allow'` (it opens as a pop-up); activated and `siteOf(sourceUrl) !== windowSite` → `'allow'`; activated and the target is a sign-in target → `'allow'`; activated and `siteOf(targetUrl) !== windowSite` → `'blanc'`; activated, same site, new-tab disposition → `'same-window'`; otherwise `'allow'`.

- [ ] **Step 1: Write failing tests:** `siteOf` for `https://www.netflix.com/browse` → `netflix.com`, `https://open.spotify.com/` → `spotify.com`, `https://www.amazon.co.uk/` → `amazon.co.uk`, `http://127.0.0.1:8080/` → `127.0.0.1`, `http://localhost/` → `localhost`, `blanc://settings/` → null. `playerLinkDecision`: `crossSiteClickGoesToBlanc` (netflix window, source netflix, target `https://example.com/`, activated → `'blanc'`); `signInAnchorStays` (target `https://accounts.google.com/o/oauth2/auth`, activated → `'allow'`); `onceOnSignInHostEverythingStays` (source `https://accounts.google.com/...`, target `https://support.google.com/`, activated → `'allow'`); `redirectsAndScriptsStay` (not activated, cross-site → `'allow'`); `popupStays` (`'new-window'` → `'allow'`); `sameSiteNewTabUsesWindow` (activated, `'foreground-tab'`, same site → `'same-window'`); `amazonSignInPathOnly` (`https://www.amazon.com/ap/signin` → sign-in; `https://www.amazon.com/dp/x` → not).
- [ ] **Step 2: Run** `node --test test/unit/player-sites.test.js` → FAIL.
- [ ] **Step 3: Implement** `player-sites.js` (pure).
- [ ] **Step 4: Run** → PASS; `npm run compliance:check` → PASS (the SBOM diff names only the direct dependency).
- [ ] **Step 5: Commit** `"Player: what a site is, and which clicked links go to Blanc"`.

### Task 4: Player windows: one per site, placement, quitting

**Files:**
- Create: `src/main/player-windows.js` (pure placement and lookup rules)
- Modify: `src/main/main.js`: the `externalUrlHandoff` `getRuntime`/`ensureWindow` (~1653), `externalFallbackRuntime` (~14087), `createMainWindowForRuntime` (~13575), `persistSession` (~7036), session restore in `app.whenReady` (~15496), `second-instance` (~1592), `window-all-closed` (~18057)
- Create: `spec/acceptance/player.feature`, `test/desktop/steps/player.steps.js`
- Modify: `src/main/test-hook.js` (Player hooks)
- Test: `test/unit/player-windows.test.js`

**Interfaces:**
- Consumes: `siteOf` (Task 3), `isPlayer` (flavor).
- Produces:
  - `defaultPlayerBounds(workArea: {x,y,width,height}) -> {x,y,width,height}`: width `min(1100, round(0.8 * workArea.width))`, height `min(720, round(0.8 * workArea.height))`, centered.
  - `playerBoundsFor(site, saved: Record<site, bounds>, workArea) -> bounds`: the saved bounds when they intersect the work area, else the default.
  - `playerRuntimeForSite(runtimes, site) -> runtime | null`: the live runtime whose `player.site === site`.
  - In `main.js`: `openPlayerSite(url)`: finds or creates the site's runtime (`runtime.player = { site }`), loads the address in its single tab, restores a minimized window, brings it forward. Saved bounds live in `player-windows.json` (a `JsonStore`), written on move/resize, debounced as other stores are.
  - Test hook: `playerWindows() -> [{ site, url, bounds, focused }]`.

- [ ] **Step 1: Write failing unit tests:** `defaultPlayerBounds({x:0,y:0,width:1920,height:1080})` → `{x:410,y:180,width:1100,height:720}`; on `1280×800` → `{x:128,y:80,width:1024,height:640}`; `playerBoundsFor` returns saved bounds inside the work area and the default for bounds on a vanished display; `playerRuntimeForSite` ignores closing and destroyed runtimes.
- [ ] **Step 2: Write the failing scenarios** in `player.feature` (`@desktop @test-flavor-player @player`), with steps that hand addresses to the app the way `open-url` and `second-instance` do (through the test hook) and read `playerWindows()`:
  - "a handoff opens a site window" (one window, site `secure.test`-backed fixture, the Island shows "Blanc Player").
  - "a second handoff for the same site reuses its window" and "another site opens a second window".
  - "reuses and restores a minimized site window".
  - "a cold launch with an address opens the site" (relaunch with the address in argv; no recent-sites window).
  - "Player quits with its last window" (close the site window while Settings is open: Player still runs; close Settings: the app exits).
  - "Player restores nothing" (quit with two site windows, relaunch with no address: the recent-sites window, no site windows).
- [ ] **Step 3: Run** `node --test test/unit/player-windows.test.js` and `npx cucumber-js -c test/desktop/cucumber.mjs -p runnable --tags @player` → FAIL.
- [ ] **Step 4: Implement** `player-windows.js`, then the wiring: in Player, the handoff's runtime choice calls `openPlayerSite`; `createMainWindowForRuntime` takes Player's bounds and never a start tab, and titles the window `<domain> — Blanc Player` (not `profileWindowTitle`); `persistSession` and session restore do nothing; `second-instance` with no address opens the recent-sites window (Task 7; until then a no-op); `window-all-closed` quits on every platform; tabs never get created in Player except a site window's one tab.
- [ ] **Step 5: Run** both → PASS; `npm run test:unit` → PASS.
- [ ] **Step 6: Commit** `"Player: a window per site, placed and remembered; quits with its last window"`.

### Task 5: Links to other sites go to Blanc

**Files:**
- Create: `src/main/blanc-app.js`
- Modify: `src/main/tab-view.js` (`will-navigate` ~528, `setWindowOpenHandler` ~721: a `deps.playerLinkRule` hook), `src/main/main.js` (provide the hook; consume `linkActivations` ~1961), `src/main/test-hook.js`
- Test: `test/unit/blanc-app.test.js`, scenarios in `spec/acceptance/player.feature`

**Interfaces:**
- Consumes: `playerLinkDecision`, `siteOf` (Task 3); `openPlayerSite` and the site runtime (Task 4).
- Produces:
  - `findBlancApps({ platform, probe }) -> Array<{ kind: 'blanc' | 'beta', id: string, running: boolean, lastActiveAt: number | null }>`, where `probe` is injected (Mac: LaunchServices lookup by bundle id `me.bnfy.bowser` / `me.bnfy.blanc.beta`, skipping paths under `~/.Trash` and read-only volumes, running state from the workspace's running apps; Windows: the per-user uninstall entries for Blanc and Blanc Beta and their executables, running from the process list; Linux: desktop entries whose `StartupWMClass` is Blanc's or `blanc-beta`'s and whose `Exec` program exists, running from the process list).
  - `pickBlancApp(apps) -> app | null`: running first (latest `lastActiveAt`, else Blanc before Beta), then Blanc before Beta.
  - `bringBlancForward(app)` and `openInBlanc(app, url)`; `openInBlanc(null, url)` uses `shell.openExternal(url)`.
  - In test mode both record into `testHook.playerBlancRequests` and launch nothing.
- `deps.playerLinkRule(tab, wc, targetUrl, disposition) -> 'blanc' | 'same-window' | 'allow'` in `tab-view.js`: `'blanc'` → `event.preventDefault()` (or `{ action: 'deny' }`) and `openInBlanc`; `'same-window'` → deny and `loadURL` in the same tab.

- [ ] **Step 1: Write failing unit tests** for `pickBlancApp` (running Beta beats installed Blanc; two running → latest active; none running → Blanc; empty → null) and for `findBlancApps` with fake probes on each platform (a Trash copy and a missing `Exec` program are dropped).
- [ ] **Step 2: Write failing scenarios:** "a clicked link to another site opens in Blanc" (recorded request with the address; the window stays on its page); "a sign-in link stays in Player" (fixture anchor to a host the test hook marks as a sign-in target); "a redirect to another domain stays"; "a pop-up opens"; "a same-site new-tab link loads in the same window".
- [ ] **Step 3: Run** unit and `--tags @player` → FAIL.
- [ ] **Step 4: Implement** `blanc-app.js` and the hook. The test hook can add a sign-in host for fixtures only in test mode.
- [ ] **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `"Player: clicked links to other sites open in Blanc"`.

### Task 6: The Picture Reel Island and its lines

**Files:**
- Modify: `src/renderer/index.html` (pill: `#pillPlayerBrand`, `#pillBlanc`; under the strip: `#playerNotice` with text and one action button), `src/renderer/renderer.js` (apply `state.player`), `src/renderer/styles.css` (`:root[data-flavor="player"]` scope), `tokens/tokens.json`, `src/main/main.js` (`currentTabsPayload` ~7373 adds `player: { site, notice } | null`; channels `chrome:player-blanc`, `chrome:player-notice-dismiss`, `chrome:player-notice-action`), `src/main/preload.js`, `browser-api/contract.json`, `copy/messages/*.json`
- Test: scenarios in `spec/acceptance/player.feature`; `test/unit/` contrast check for the new tokens (extend the existing token contrast test, or add `player-tokens.test.js`)

**Interfaces:**
- Consumes: `bringBlancForward`, `pickBlancApp` (Task 5); allowlist (Task 2).
- Produces: payload `player: { site: string, blancAvailable: boolean, notice: null | { kind: 'first-visit' | 'download' | 'update', action: 'dismiss' | 'show' | 'restart' } }`; `playerNotice(runtime, notice)` in `main.js` that Tasks 10 and 11 call. The first-visit flag is `player-state.json` `{ firstVisitSeen: true }`.

- [ ] **Step 1: Write failing scenarios:** "the Island is Player's" (brand "Blanc Player" visible; address field, tab dots, shield, Spaces mark, favorite, downloads and close-tab elements absent from the accessibility tree; the Blanc button's accessible name is "Switch to Blanc"); "the Blanc button brings Blanc forward" (recorded, no address); "the Blanc button hides without Blanc" (hook: no apps); "the first-visit line shows once" (shows on the first site, "Got it" hides it, a relaunch doesn't show it again, focus stayed in the page); "removed shortcuts do nothing" (⌘T/Ctrl+T, ⌘L/Ctrl+L, ⌘⇧T, ⌘1 leave one window and one page; the page's own key listener received the key); "clicking the domain does nothing".
- [ ] **Step 2: Add tokens:** `player-island-surface`, `player-island-edge`, `player-island-text`, `player-accent`, `player-accent-tint`, `player-notice-surface`, taken from the Picture Reel icon (warm near-black face, gold edge, cream text; the mockup uses `#2a2725`→`#1c1b19`, edge `rgba(214,176,104,.30)`, text `#f3ead9`, button tint `rgba(214,176,104,.16)` with `#f1d9a6`). Run `npm run tokens:build`; write the contrast test (text on surface ≥ 4.5:1, button text on tint over surface ≥ 4.5:1).
- [ ] **Step 3: Run** the scenarios and the contrast test → FAIL.
- [ ] **Step 4: Implement:** `renderer.js` sets `data-flavor="player"` on `<html>` when `state.player` is non-null, hides the removed pill parts, fills the brand and the domain; the domain button has no click behavior in Player; `#playerNotice` renders the three kinds from `en.json` keys and never takes focus (`tabindex` on its button only, no `focus()` calls). Strings `player.island.brand`, `player.island.blanc`, `player.island.blancLabel`, `player.notice.firstVisit.lead`, `player.notice.firstVisit.body`, `player.notice.gotIt` in all six languages.
- [ ] **Step 5: Run** → PASS; `npm run tokens:check`, `npm run browser-api:check`, `npm run copy:check` → PASS.
- [ ] **Step 6: Commit** `"Player: the Picture Reel Island and its first-visit line"`.

### Task 7: The recent-sites window

**Files:**
- Create: `src/main/player-recent-sites.js` (pure), `src/renderer/pages/player-home.html`, `src/renderer/pages/player-home.js` (flat, with its own CSP), styles in `pages.css` under `body.player-home`
- Modify: `src/main/pages.js` (host `player-home`; channels `pages:player-home:list`, `pages:player-home:open`, `pages:player-home:remove`, `pages:player-home:open-blanc`), `src/main/tab-preload.js`, `browser-api/bridges.json`, `src/main/main.js` (`openPlayerHome()`, record a site on each site window's main-frame commit, Window → Recent Sites)
- Test: `test/unit/player-recent-sites.test.js`, scenarios in `player.feature`

**Interfaces:**
- Consumes: `siteOf`, `openPlayerSite`, `bringBlancForward`.
- Produces: `recordSite(list, { site, host, title, favicon, at }) -> list` (moves the site to the front, keeps at most 20); `removeSite(list, site) -> list`; `normalizeSites(raw) -> list` (drops malformed entries, keeps no paths); store `player-sites.json`. `openPlayerHome()` opens a 420-wide fixed, non-resizable window loading `blanc://player-home/`, centered; one at a time.

- [ ] **Step 1: Write failing unit tests:** recording 21 sites keeps 20, newest first; re-recording moves to the front and updates host/title; `normalizeSites` drops `{ site: 'x', path: '/a' }`'s path and non-string fields.
- [ ] **Step 2: Write failing scenarios:** "opened directly, Player lists recent sites" (two sites played, relaunch with no address: rows in order, names and hosts); "a row opens its site and closes the list"; "✕ removes a row, sign-in stays" (the site's cookie still present); "before any site, the empty line shows"; "Open Blanc is hidden without Blanc".
- [ ] **Step 3: Run** → FAIL.
- [ ] **Step 4: Implement**, and wire `openPlayerHome()` into the two places Task 4 left as no-ops: a launch with no address (after `whenReady`, once no handoff is queued) and `second-instance` with no address (brings the open one forward). Page strings `player.home.title`, `player.home.subtitle`, `player.home.empty`, `player.home.openBlanc`, `player.home.remove` in six languages. The page reads only through `bowserPages`; main re-checks the sender is `blanc://player-home/`.
- [ ] **Step 5: Run** → PASS; `npm run browser-api:check`, `npm run copy:check` → PASS.
- [ ] **Step 6: Commit** `"Player: the recent-sites window"`.

### Task 8: Player's Settings

**Files:**
- Modify: `src/renderer/pages/settings.html`, `settings.js`, `pages.css` (Player scope: `data-flavor="player"` on `<html>` from `pages:settings:get`'s new `flavor` field), `src/main/pages.js` (refuse settings writes outside Player's sections), `src/main/main.js` (`openPlayerSettings()` window, menu Settings…), `copy/messages/*.json`
- Test: scenarios in `player.feature`; `test/unit/` for the write filter

**Interfaces:**
- Consumes: the recent-sites store (Task 7); `allowsPage` (Task 2).
- Produces: `PLAYER_SETTINGS_KEYS` in `player-surface.js` (the settings keys Player may write: `adblockEnabled`, the per-site ad exemptions, `onePasswordEnabled`, `onePasswordAccount`, `uiLanguage`); `pages:settings:clear-site-data` (Player only) clearing one site's storage and cookies in Player's session.

- [ ] **Step 1: Write failing tests:** unit `player settings writes are filtered` (a `pages:settings:set` with `syncEnabled` or `theme` is refused in Player); scenario "Settings shows only Player's sections" (Sites, Blocking, Permissions, 1Password where available, Language, About; no Sync, Profiles, Patron, Appearance, search, link routing, Diagnostics, Help); "Clear Site Data signs out of a site" (the fixture cookie is gone; the row stays); "Settings opens in its own window" (no utility sheet).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Sections absent from the Player document are removed from the DOM, not hidden. Blocking lists Blanc Blocker only (no uBO choice).
- [ ] **Step 4: Run** → PASS; `npm run browser-api:check`, `npm run copy:check` → PASS.
- [ ] **Step 5: Commit** `"Player: a short Settings page in its own window"`.

### Task 9: Blocking without the chip; uBO never selected

**Files:**
- Modify: the blocking provider selection (`createBlockingProviders` call in `main.js` ~15515 and its module) so Player always resolves to Blanc Blocker; `buildMenuForRuntime` (View → Allow/Block Ads on *site*, through the existing `/allow-ads`//`/block-ads` code path); `copy/messages/*.json` (`player.menu.allowAds`, `player.menu.blockAds` with `{site}`)
- Test: scenario in `player.feature`; unit for provider choice

**Interfaces:**
- Consumes: `siteOf`; allowlist.
- Produces: nothing new for later tasks.

- [ ] **Step 1: Write failing tests:** unit `player never selects uBlock Origin` (a stored `blockingProvider: 'ublock'` resolves to Blanc Blocker in Player, unchanged in Blanc); scenario "Allow Ads on the site from the View menu" (menu item names the site; after it the fixture ad request loads; the item then reads "Block Ads on *site*").
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Player: Blanc Blocker only, switched per site from the View menu"`.

### Task 10: Context menu and downloads

**Files:**
- Modify: `src/main/context-menu.js` (Player: "Open Link in Blanc" replaces Open Link in New Tab/Window/Glance/Space items; no private-window item), `src/main/downloads.js` (Player: on completion call `playerNotice(runtime, { kind: 'download', action: 'show' })`; **Show** reveals the file), `copy/messages/*.json` (`player.menu.openLinkInBlanc`, `player.notice.saved`, `player.notice.show`)
- Test: scenarios in `player.feature`

- [ ] **Step 1: Write failing scenarios:** "the link menu offers Open Link in Blanc" (the menu model for a cross-site link has it and none of the removed items; choosing it records a Blanc request); "a download shows Saved to Downloads" (fixture download completes; the line shows with Show; it hides after its timeout; no Downloads page opens).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Player: Open Link in Blanc, and a quiet line for downloads"`.

### Task 11: Updates as a line under the Island

**Files:**
- Modify: `src/main/updater.js` (`promptRestart` ~152: in Player call an injected `notifyReady(info)` instead of the dialog), `src/main/main.js` (inject it: `playerNotice(focused site runtime, { kind: 'update', action: 'restart' })`; About shows it), `copy/messages/*.json` (`player.notice.updateReady`, `player.notice.restart`)
- Test: `test/unit/` for the updater branch (with a fake `autoUpdater`), scenario in `player.feature` through a test hook that fires "update downloaded"

- [ ] **Step 1: Write failing tests:** unit `player shows a line, Blanc a dialog`; scenario "an update offers Restart to Update" (line shows in the front window; the action calls the restarter, recorded in test mode).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Player: Restart to Update under the Island"`.

### Task 12: Release checks

**Files:**
- Modify: `scripts/verify-player-candidate.mjs` (record installed-uBO acceptance as `not-applicable` for Player, never `passed`), `spec/parity-matrix.md` or the feature index if scenarios are counted there, `CLAUDE.md` and `AGENTS.md` (one paragraph under Blanc Player: the reduced role, the allowlist, the `@test-flavor-player` tag)
- Test: `npm run test:acceptance:dry` (the new feature resolves every step), the verifier's own unit test if it has one

- [ ] **Step 1:** Confirm `player.feature` is selected by the `runnable` profile (`npx cucumber-js -c test/desktop/cucumber.mjs -p dry --tags @player` lists every scenario), so the press gate runs it with Blanc's suite.
- [ ] **Step 2:** Change the verifier and its test; run it → PASS.
- [ ] **Step 3:** Update CLAUDE.md and AGENTS.md together.
- [ ] **Step 4: Run** `npm run test:unit`, `npm run test:acceptance:dry`, `npm run substrate:check`, `npm run lint` → PASS; the full `npm run test:acceptance:desktop` on the Mac Studio → Blanc's scenarios unchanged, Player's pass.
- [ ] **Step 5: Commit** `"Player: the press gate runs Player's scenarios; uBO acceptance not applicable"`.

### Task 13 (fork lane, `chromium/next`): no handoff from private tabs

Not on this branch: the fork session building the protected-video handoff makes it on `chromium/next` (spec decision 8; note left in the shared notes folder).

**Files (on `chromium/next`):** the notice's button logic beside patch 0091's card, `chromium/blanc/fork-strings.json` (`protectedMedia.player.privateBody`: "Protected video doesn't play in private tabs.", six languages), `chromium/tests/native-protected-media.mjs`, a line in `docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md` pointing to this spec.

- [ ] **Step 1:** Change the private-tab test: the notice shows "Protected video doesn't play in private tabs." and only **Not now**, whether or not Player is installed; nothing is recorded as handed off.
- [ ] **Step 2:** Run it on a prototype build → FAIL; implement; → PASS; `node --test chromium/tools/*.test.mjs` → PASS.
- [ ] **Step 3:** Commit on `chromium/next` and push (fork work is pushed there without asking).

### Then, by hand (spec "Tests and evidence")

On each platform, a signed Player candidate opened from Blanc 2.0's notice (a prototype on the Mac), the Blanc button bringing Blanc forward, a link to another site opening in Blanc, and the owner's Netflix and Spotify check signed in and playing.
