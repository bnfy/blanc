# Protected-video notice → Blanc Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blanc 2.0's protected-video notice offers Blanc Player (Open, Always for a site, Get Blanc Player) and hands pages to it on Mac, Windows and Linux.

**Architecture:** The notice logic stays in `protected_media.inc`, which now
decides a *mode* (`player` or `beta`) per build channel and per whether
Player is installed. Platform code that finds and opens Player lives in new
`player_handoff_*` files beside `app_menus_mac.mm`. Pure rules (the site an
Always rule stores, shared sites, the pref's validation, the Linux desktop
entry's command) live in a header with no platform code. A navigation
throttle, added through the existing `AddUtilityPageGate` hook, sends Always
sites to Player. A new patch adds the pref and the Settings list.

**Tech Stack:** Chromium C++ (//blanc, patches against Chromium 158), the
Island's host and notice documents (JS/HTML/CSS), Chromium Settings (Lit/TS),
Node test drivers in `chromium/tests/`, Node unit tests in `chromium/tools/`.

**Spec:** `docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md`

## Global Constraints

- Player's bundle ID: `me.bnfy.blanc.player`. Never hand off to `me.bnfy.bowser` from a release-channel build.
- Only `http` and `https` addresses are ever handed off.
- Test launches (`blanc::BlancTestLaunch()`) never start another app; they record handoffs.
- English copy, exactly:
  - title: `Blanc can't play this video`
  - body: `Protected video plays in Blanc Player, a small companion app.`
  - buttons: `Not now` (shipping's `sharedSpaces.notNow`), `Always for {site}`, `Open in Blanc Player`, `Get Blanc Player`
  - Settings list title: `Sites that open in Blanc Player`
- Every new string carries en, de, es, fr, it, pt-BR.
- Get Blanc Player opens `https://blanc.day/player` in a new tab.
- Pref: `blanc.protected_media.player_sites`, a list of at most 100 lowercase registrable domains, not synced.
- Shared sites, never offered Always: every `amazon.*` and `google.*` registrable domain, `youtube.com`, `apple.com`, `microsoft.com`, `facebook.com`.
- The notice card may widen from 380 px to at most 440 px; buttons wrap to a second row before any label is cut; the site name is never ellipsized.
- `kBlancPlayerPublic = false` in this work.
- Build only through `bash ~/Projects/Blanc/scripts/rebuild.sh <name>` on the Mac Studio, never while `records/RELEASE-IN-PROGRESS` exists or another build runs (`pgrep -fl "siso|build.mjs|runner.mjs|nightly.mjs|desktop-nightly|native-|release.mjs"`). Browser tests run on the Mac Studio, one at a time.
- Push fork work to `chromium/next` by merging, never rebasing or force-pushing. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A Space switch or synced-tab open landing on an Always site:** it must load in Blanc with the notice, not hand off or close. Test in Task 5.
2. **Redirect from a non-Always site into an Always site** (a `t.co` link to netflix.com): the redirect hop is handed off, with the redirect's address. Test in Task 5.
3. **The notice card at the narrowest window and in German** (the longest labels): no label is cut, and the site name is whole. Test in Task 4.
4. **Player removed after a rule was made:** the Always site loads in Blanc, the notice shows **Get Blanc Player**, and the rule stays in Settings. Test in Task 5.
5. **A stored pref with junk** (uppercase, a URL, a shared site, more than 100 entries): read back clean, and Settings shows only valid sites. Test in Task 2.

---

### Task 1: Prove Player receives an address on the Mac

The design's only unproven platform assumption. A spike, no product code.

**Files:**
- Create: `chromium/tests/player-open-url-spike.md` (the result, kept as evidence)

**Interfaces:**
- Produces: the Mac opening method Task 3 uses: `openURLs:withApplicationAtURL:` (expected), or `openApplicationAtURL:` with the address in `configuration.arguments` (fallback).

- [ ] **Step 1: Get a signed Player candidate on the MacBook Pro.** Use an existing `dist-ecs/mac-arm64/Blanc Player.app` from the Player identity work if present (`find ~/Projects -name "Blanc Player.app" -maxdepth 6`), else build one with `scripts/player-candidate.sh` from a clean `origin/main` worktree.
- [ ] **Step 2: Launch it on a temporary profile with a debugging port.** `"…/Blanc Player.app/Contents/MacOS/Blanc Player" --user-data-dir=$(mktemp -d) --remote-debugging-port=55940 &`
- [ ] **Step 3: Open an address in it the way Blanc will.** A five-line Swift script calling `NSWorkspace.shared.open([URL(string:"https://example.com/?player-spike")!], withApplicationAt: <app URL>, configuration: .init())`.
Expected: within 5 s, `curl -s localhost:55940/json/list` lists a page whose url contains `player-spike`.
- [ ] **Step 4: If Step 3 fails, try the fallback** (`openApplication(at:configuration:)` with `arguments = ["https://example.com/?player-spike-args"]` and `createsNewApplicationInstance = true`, so Player's single-instance handler forwards it). Expected: the page appears in the running Player.
- [ ] **Step 5: Quit Player, remove the temp profile, and record which method worked, with the curl output, in `player-open-url-spike.md`. Commit.**

```bash
git add chromium/tests/player-open-url-spike.md
git commit -m "Spike: how Blanc Player receives an address on the Mac"
```

### Task 2: Pure rules for Always sites and Player's Linux command

**Files:**
- Create: `chromium/blanc/browser/ui/player_handoff_rules.h` (inline, no platform code)
- Modify: `chromium/blanc/ui.gni` (add the header to `blanc_ui`'s sources)
- Modify: `chromium/blanc/browser/ui/blanc_prototype_ui.cc` (test hooks, next to `setProtectedMediaBlancInstalled` at ~7487)
- Test: `chromium/tests/native-player-handoff-rules.mjs` (new)

**Interfaces:**
- Produces, in `namespace blanc::player`:
  - `std::optional<std::string> AlwaysSiteFor(const GURL& url)`: the registrable domain (`net::registry_controlled_domains::GetDomainAndRegistry`, `INCLUDE_PRIVATE_REGISTRIES`), or the whole host when it has none; `std::nullopt` for non-http(s) or shared sites.
  - `bool IsSharedVideoSite(std::string_view registrable_domain)`: `amazon.*`/`google.*` checked by the label before the public suffix, plus the four fixed domains. Test hook may add hosts (`std::set<std::string>& TestSharedVideoSites()`).
  - `base::ListValue CleanPlayerSites(const base::ListValue& stored)`: lowercase strings that equal `AlwaysSiteFor` of `https://<entry>/`, no duplicates, shared sites dropped, first 100 kept.
  - `bool MatchesPlayerSite(const GURL& url, const base::ListValue& sites)`.
  - `std::optional<std::vector<std::string>> PlayerCommandFromDesktopEntry(std::string_view entry_text, const GURL& url)`: from the `[Desktop Entry]` group only; requires `StartupWMClass=blanc-player`; splits `Exec` by the desktop-entry spec's quoting; replaces `%U`/`%u` with the address, drops other field codes, appends the address when neither is present; `std::nullopt` if the class doesn't match or `Exec` is empty.
- Produces test hooks (quiet methods): `playerSiteFor(url) -> string|null`, `cleanPlayerSites(list) -> list`, `playerCommandFromDesktopEntry(text, url) -> string[]|null`, `addSharedVideoSiteForTest(host)`.

- [ ] **Step 1: Write the failing test `native-player-handoff-rules.mjs`** (same launch boilerplate as `native-protected-media.mjs`), asserting:

```js
assert.equal(await w.native('playerSiteFor',['https://www.netflix.com/watch/1']),'netflix.com');
assert.equal(await w.native('playerSiteFor',['https://open.spotify.com/']),'spotify.com');
assert.equal(await w.native('playerSiteFor',['https://www.primevideo.com/']),'primevideo.com');
for(const u of ['https://www.amazon.com/gp/video','https://www.amazon.co.uk/','https://play.google.com/','https://www.youtube.com/','https://tv.apple.com/','https://www.microsoft.com/','https://www.facebook.com/','file:///x','blanc://newtab/'])
  assert.equal(await w.native('playerSiteFor',[u]),null,u);
assert.equal(await w.native('playerSiteFor',['http://127.0.0.1:8080/x']),'127.0.0.1');
assert.deepEqual(await w.native('cleanPlayerSites',[['Netflix.com','netflix.com','https://hulu.com/','amazon.com','',7,...Array.from({length:120},(_,i)=>`s${i}.example`)]]),
  ['netflix.com',...Array.from({length:99},(_,i)=>`s${i}.example`)]);
const entry='[Desktop Entry]\nName=Blanc Player\nExec="/home/u/Apps/Blanc Player.AppImage" --no-sandbox %U\nStartupWMClass=blanc-player\n[Desktop Action x]\nExec=other\n';
assert.deepEqual(await w.native('playerCommandFromDesktopEntry',[entry,'https://www.netflix.com/']),['/home/u/Apps/Blanc Player.AppImage','--no-sandbox','https://www.netflix.com/']);
assert.deepEqual(await w.native('playerCommandFromDesktopEntry',[entry.replace(' %U',''),'https://a.example/']),['/home/u/Apps/Blanc Player.AppImage','--no-sandbox','https://a.example/']);
assert.equal(await w.native('playerCommandFromDesktopEntry',[entry.replace('blanc-player','blanc'),'https://a.example/']),null);
```

Note: `hulu.com` written as a URL is rejected by `CleanPlayerSites` (an entry must already be a domain).

- [ ] **Step 2: Build a prototype and run it to see it fail.** Build: `bash ~/Projects/Blanc/scripts/rebuild.sh player-rules` on the Mac Studio (after the pre-build check). Run in the Studio's test staging (`~/Projects/Blanc/scratch/tests`): `PATH=/usr/local/bin:$PATH node chromium/tests/native-player-handoff-rules.mjs <config> <new out dir>`. Expected: FAIL, unknown quiet method `playerSiteFor`.
- [ ] **Step 3: Implement the header and the hooks.**
- [ ] **Step 4: Rebuild (incremental) and rerun.** Expected: PASS, every assertion.
- [ ] **Step 5: Commit** the header, `ui.gni`, the hooks and the test.

### Task 3: Find and open Player on each platform

**Files:**
- Create: `chromium/blanc/browser/ui/player_handoff.h`, `player_handoff_mac.mm`, `player_handoff_win.cc`, `player_handoff_linux.cc`
- Modify: `chromium/blanc/ui.gni` (each file under its platform's `if`)
- Modify: `chromium/blanc/browser/ui/blanc_prototype_ui.cc` (hook)
- Test: `chromium/tests/native-player-handoff-rules.mjs` (Linux and Windows lookup cases)

**Interfaces:**
- Consumes: `blanc::player::PlayerCommandFromDesktopEntry` (Task 2); Task 1's Mac method.
- Produces, in `namespace blanc::player`:
  - `bool BlancPlayerInstalled()`
  - `void OpenInBlancPlayer(const GURL& url, base::OnceCallback<void(bool opened)> done)`: `done` runs on the UI thread; `false` when Player wasn't found or the launch reported an error. Refuses non-http(s) with `false`.
  - `std::optional<std::string> BlancPlayerLocationForTest()`: what the lookup found (app path, exe path, or the desktop entry path), for the hook.
- Per platform:
  - **Mac:** `URLsForApplicationsWithBundleIdentifier:@"me.bnfy.blanc.player"`; skip any URL under a Trash folder (any path component `.Trash` or `.Trashes`) or on a volume whose `NSURLVolumeIsReadOnlyKey` is YES; first remaining wins. Open with Task 1's method; `done(error == nil)` posted to the UI thread.
  - **Windows:** `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\<key>`, where `<key>` is the value electron-builder writes for appId `me.bnfy.blanc.player` (compute it in Step 1 from `app-builder-lib`'s NSIS code in `node_modules`, and write it as `kPlayerUninstallKey` with a comment naming the source); require `DisplayName` to start with `Blanc Player` and `InstallLocation\Blanc Player.exe` to exist. Open with `base::LaunchProcess({exe, "--", url})`; `done(process.IsValid())`.
  - **Linux:** scan `$XDG_DATA_HOME/applications` (default `~/.local/share/applications`) then each `$XDG_DATA_DIRS` entry's `applications` (default `/usr/local/share:/usr/share`) for `*.desktop` files whose `PlayerCommandFromDesktopEntry` succeeds and whose program (first argv) is an existing executable file; first wins. Open with `base::LaunchProcess(argv)`; `done(process.IsValid())`. File reads on a `base::ThreadPool` task with `MayBlock`.
- Test hook: `blancPlayerLocation() -> string|null` (calls the real lookup, never launches).

- [ ] **Step 1: Pin the Windows key.** In a clean `origin/main` checkout, read how `app-builder-lib` derives the per-user uninstall key from the appId and compute it for `me.bnfy.blanc.player`. If the owner's Windows VM has a Player candidate installed, confirm the key there with `reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall /s /f "Blanc Player"`.
- [ ] **Step 2: Write the failing Linux and Windows cases** in `native-player-handoff-rules.mjs`, guarded by `process.platform`:
  - Linux: before launch, set `XDG_DATA_HOME` (through `NativeFixture`'s launch environment; add an `env` launch option if it has none) to a temp folder whose `applications/blanc-player.desktop` points `Exec` at a temp executable script; assert `blancPlayerLocation()` ends with `blanc-player.desktop`; then delete the script and assert `null`.
  - Windows: write `HKCU\…\Uninstall\<key>` with `DisplayName=Blanc Player 1.0.0` and `InstallLocation` = a temp folder holding a copy of `cmd.exe` named `Blanc Player.exe`; assert the location ends with `Blanc Player.exe`; delete the key afterwards (in `finally`).
  - Mac: assert `blancPlayerLocation()` is `null` or a path ending in `.app` that isn't in the Trash (the Studio has no Player installed; that is expected to be `null`).
- [ ] **Step 3: Run on the Mac prototype** (the only build here). Expected: FAIL, unknown quiet method `blancPlayerLocation`.
- [ ] **Step 4: Implement the four files and the hook.**
- [ ] **Step 5: Rebuild and rerun on the Mac.** Expected: PASS. The Linux and Windows cases run with Task 7's candidates.
- [ ] **Step 6: Commit.**

### Task 4: The Player notice

**Files:**
- Modify: `chromium/blanc/browser/ui/protected_media.inc`
- Modify: `chromium/blanc/browser/ui/blanc_prototype_ui.cc` (snapshot at ~4756, host methods at ~10796, hooks at ~7487)
- Modify: `chromium/blanc/island/host.js` (~1940–1975 and the test API at ~3864), `protected-notice.html`, `protected-notice.js`, `protected-notice.css`
- Modify: `chromium/blanc/fork-strings.json`, then regenerate `chromium/blanc/island/strings.js` (`node chromium/tools/interface-strings.mjs --write`)
- Test: `chromium/tests/native-protected-media.mjs`, `chromium/tools/interface-strings.test.mjs`

**Interfaces:**
- Consumes: `AlwaysSiteFor`, `IsSharedVideoSite` (Task 2); `BlancPlayerInstalled`, `OpenInBlancPlayer` (Task 3).
- Produces:
  - The snapshot's `protectedMedia`: `null` or `{host, mode: 'player'|'beta', playerInstalled: bool, blancInstalled: bool, site: string|null, alwaysOffered: bool}`. `site` is `AlwaysSiteFor(url)` with a leading `www.` already absent (registrable domains have none). `alwaysOffered` = mode `player` && `playerInstalled` && not off-the-record && `site != null`.
  - `mode`: `player` when `!BUILDFLAG(BLANC_BETA_CHANNEL)` (release and prototype), or when beta and (`kBlancPlayerPublic` or Player installed); else `beta`. The hook `setProtectedMediaChannel('beta'|'release'|null)` overrides the channel in test launches.
  - Host methods: `protectedMediaOpen` (existing; in `player` mode it calls `OpenInBlancPlayer`, or opens `https://blanc.day/player` when Player isn't installed), `protectedMediaAlways` (new: Open, then add `site` to the pref through Task 5's `AddPlayerSite`), `protectedMediaDismiss` (unchanged).
  - `host.protectedNotice(action)` accepts `'later' | 'open' | 'always'`.
  - Test hooks: `setProtectedMediaPlayerInstalled(bool)`, `setProtectedMediaChannel(string|null)`, `setProtectedMediaHandoffFails(bool)`; `protectedMediaHandoffs` entries gain `target: 'player'|'blanc'`.
  - Strings (fork-strings.json, six languages each): `protectedMedia.player.title`, `protectedMedia.player.body`, `protectedMedia.player.open`, `protectedMedia.player.always` (contains `{site}`), `protectedMedia.player.get`.
- Until Task 5 exists, `protectedMediaAlways` may call a stub that only records; Task 5 replaces it.

- [ ] **Step 1: Write the failing unit test** in `interface-strings.test.mjs`:

```js
test('the Player notice strings carry six languages and {site}', () => {
  const own = JSON.parse(fs.readFileSync(path.join(root, 'blanc/fork-strings.json'), 'utf8'));
  for (const key of ['title','body','open','always','get'].map(k => `protectedMedia.player.${k}`))
    for (const lang of ['en','de','es','fr','it','pt-BR']) assert.ok(own[key]?.[lang], `${key} ${lang}`);
  for (const lang of ['en','de','es','fr','it','pt-BR']) assert.match(own['protectedMedia.player.always'][lang], /\{site\}/);
  assert.equal(own['protectedMedia.player.title'].en, "Blanc can't play this video");
  assert.equal(own['protectedMedia.player.body'].en, 'Protected video plays in Blanc Player, a small companion app.');
  assert.equal(own['protectedMedia.player.always'].en, 'Always for {site}');
  assert.equal(own['protectedMedia.player.open'].en, 'Open in Blanc Player');
  assert.equal(own['protectedMedia.player.get'].en, 'Get Blanc Player');
});
```

- [ ] **Step 2: Run it.** `node --test chromium/tools/interface-strings.test.mjs`. Expected: FAIL on the first missing key.
- [ ] **Step 3: Add the strings and regenerate `strings.js`.** Rerun Step 2. Expected: PASS; `node chromium/tools/interface-strings.mjs --check` passes.
- [ ] **Step 4: Extend `native-protected-media.mjs`.** Keep checks 1–8 under `setProtectedMediaChannel('beta')` (today's words, unchanged). Add, under `setProtectedMediaChannel('release')`:
  - Player installed: title, body and buttons `['Not now','Always for localhost','Open in Blanc Player']` on the `localhost` test origin (the fixture's `other` base); **Open** records `{url, handedOff:true, target:'player'}` and hides the notice.
  - Player absent: buttons `['Not now','Get Blanc Player']`; pressing it opens a tab at `https://blanc.day/player` (the test launch blocks outside network, so assert the tab's URL, not its load), and back on the page's tab the notice stays hidden for that site.
  - Private tab (`openPrivateTab` hook): buttons `['Not now','Open in Blanc Player']`.
  - Shared site: after `addSharedVideoSiteForTest('localhost')`, buttons `['Not now','Open in Blanc Player']`.
  - Fit (Review Focus 3): with `setUiLanguageForTest('de')` (or the hook the fork uses for the interface language; check `native-language*.mjs`) and the window at its minimum width, every button's `scrollWidth <= clientWidth` and the Always button's text contains the whole site.
- [ ] **Step 5: Build and run on the Mac Studio.** Expected: the new checks FAIL (Player wording missing); the beta checks still pass.
- [ ] **Step 6: Implement** the mode, the snapshot fields, the host methods, the notice document (the `always` button exists only when `alwaysOffered`; labels from the strings, `{site}` substituted), and the CSS (`max-width: 440px`, `flex-wrap: wrap` on the button row). Update `host.js`'s frame width (`Math.min(476, …)`, the card plus its shadow room) and height (grow when the buttons wrap: measure the document's card height on load and post it, as the permission frame does).
- [ ] **Step 7: Rebuild and rerun.** Expected: PASS, all checks.
- [ ] **Step 8: Commit.**

### Task 5: Always sites and the navigation throttle

**Files:**
- Create: `chromium/patches/0125-blanc-player-sites-pref.patch` (registers the pref in `chrome/browser/prefs/browser_prefs.cc`, next to `blanc.links.routes`); add it to `chromium/lanes/desktop.json` after `0124`
- Modify: `chromium/blanc/browser/ui/protected_media.inc`, `blanc_prototype_ui.cc` (`AddUtilityPageGate` at ~1377 adds the throttle; hooks)
- Test: `chromium/tests/native-protected-media.mjs`

**Interfaces:**
- Consumes: `CleanPlayerSites`, `MatchesPlayerSite`, `AlwaysSiteFor` (Task 2); `BlancPlayerInstalled`, `OpenInBlancPlayer` (Task 3); the `protectedMediaAlways` host method (Task 4).
- Produces:
  - `base::ListValue ReadPlayerSites(Profile*)` (through `CleanPlayerSites`), `bool AddPlayerSite(Profile*, const std::string& site)`, `bool RemovePlayerSite(Profile*, const std::string& site)`. Refused (false) for off-the-record profiles and shared sites.
  - `class PlayerSiteThrottle : public content::NavigationThrottle` (in `protected_media.inc`), added only for outermost main-frame navigations in a regular profile's tab.
  - `bool PersonStartedNavigation(content::NavigationHandle&)`: false when `GetRestoreType() == content::RestoreType::kRestored`, when the transition's core type is `RELOAD` or it has `PAGE_TRANSITION_FORWARD_BACK`, or when it is renderer-initiated without `HasUserGesture()`; true for `TYPED`, `AUTO_BOOKMARK`, `GENERATED`, `LINK`, and `FROM_API` qualifiers; false otherwise.
  - Throttle behavior: `WillStartRequest` and `WillRedirectRequest`: if `PersonStartedNavigation`, the URL matches, and `BlancPlayerInstalled()`, return `CANCEL_AND_IGNORE` and post a task that calls `OpenInBlancPlayer(url)`; its `done(false)` (or the hook `setProtectedMediaHandoffFails(true)`) loads the address in the same tab with a typed transition, after setting a skip flag (`base::SupportsUserData` on the WebContents, cleared when that navigation finishes) so this throttle lets it through. The tab is closed only after `done(true)`, and only if it had no committed entry when the navigation was cancelled; so a failed launch always finds its tab still there.
  - Test hook: `playerSites() -> string[]`, `setPlayerSites(list)` (writes the raw pref, unvalidated, for Review Focus 5).

- [ ] **Step 1: Write the failing checks** in `native-protected-media.mjs` (release channel, Player installed, `localhost` as the Always site via the notice's **Always** button):
  - after **Always**: `playerSites()` is `['localhost']` and one handoff is recorded;
  - typing `http://localhost:<port>/plain` into the Island address field (the fixture's `typeAddress` step) records a handoff with that URL, the tab stays on its previous page;
  - `openTab(other+'/plain')` from a new-tab gesture closes that tab (tab count back to before) and records a handoff;
  - redirect (Review Focus 2): `f.base+'/redirect?to='+other+'/plain'` (add a 302 route to `serve`) records the redirect target, not the first URL;
  - reload and Back to an Always page that loaded (load it while `setProtectedMediaPlayerInstalled(false)`, then set true) record nothing and show the notice;
  - Space switch (Review Focus 1): put a tab on `other+'/plain'` in a second Space while Player is absent, switch away and back with Player installed: nothing recorded, the tab still exists;
  - Player removed (Review Focus 4): `setProtectedMediaPlayerInstalled(false)`, navigate typed to the Always site: it loads, the notice shows `Get Blanc Player`, `playerSites()` still `['localhost']`;
  - failed launch: `setProtectedMediaHandoffFails(true)`, typed navigation: the page loads in the tab and the notice shows;
  - private tab: a typed navigation to the Always site in a private tab loads it, nothing recorded;
  - junk pref (Review Focus 5): `setPlayerSites(['Netflix.com','amazon.com','https://x.example/', …120 more])` then `playerSites()` returns the cleaned list of Task 2's rule.
- [ ] **Step 2: Build and run.** Expected: FAIL at the first check (`playerSites` unknown).
- [ ] **Step 3: Make the patch** in the Studio's `~/Projects/Blanc/src` (one `RegisterListPref("blanc.protected_media.player_sites")` line after the `blanc.links.routes` registration), export it as `0125-blanc-player-sites-pref.patch` the way 0124 was made, and add it to `desktop.json`. Implement the store functions, the throttle, `PersonStartedNavigation`, the fallback and the hooks. Replace Task 4's stub.
- [ ] **Step 4: Rebuild and rerun.** Expected: PASS, all checks. If the Space check fails because the fork opens Space tabs as ordinary browser-initiated `LINK` loads, mark those loads with the same skip flag as the fallback (and record the ruling).
- [ ] **Step 5: Commit** (patch, lane list, source map refresh: `python3 chromium/tools/refresh-source-map.py` or the command `rebuild.sh` prints).

### Task 6: Sites that open in Blanc Player, in Settings

**Files:**
- Create: `chromium/patches/0126-blanc-player-sites-settings.patch` (`privacy_page.html.ts`, `privacy_page.ts`, `blanc_settings_proxy.ts`); add to `desktop.json`
- Modify: `chromium/blanc/browser/ui/chromium_settings_handler.inc` (two handlers)
- Modify: `chromium/blanc/fork-strings.json`; `chromium/tools/settings-strings.mjs` (map the new keys); regenerate `chromium/blanc/common/settings_strings.h` (`node chromium/tools/settings-strings.mjs --write`)
- Test: `chromium/tests/native-protected-media.mjs`, `chromium/tools/settings-strings.test.mjs`

**Interfaces:**
- Consumes: `ReadPlayerSites`, `RemovePlayerSite` (Task 5).
- Produces:
  - WebUI messages `blancPlayerSitesGet` → `string[]` and `blancPlayerSitesRemove(site)` → `string[]` (the list after removal); the proxy methods `getPlayerSites()` and `removePlayerSite(site)`.
  - loadTimeData `blancPlayerSitesTitle` (`settings.playerSites.title`: "Sites that open in Blanc Player") and `blancPlayerSitesRemove` (`settings.playerSites.remove`: "Remove {site}", the button's accessible name, as `blancRemoveSiteLabel_` does for exceptions).
  - The section (`#blancPlayerSites`) renders below `#blancExceptionList` only when the list is non-empty: a heading row and one `list-item` per site with a `cr-icon-button` (`cr:close`) titled by `blancPlayerSitesRemove`.

- [ ] **Step 1: Failing unit test** in `settings-strings.test.mjs`: the generated header contains `blancPlayerSitesTitle` and `blancPlayerSitesRemove` for all six languages, and the English values above.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Strings, generator map, `--write`.** Rerun. Expected: PASS; `--check` passes.
- [ ] **Step 4: Failing native checks:** with `playerSites` `['localhost']`, open `chrome://settings/privacy`; `#blancPlayerSites` lists `localhost`; clicking its remove button empties `playerSites()` and hides the section; with an empty list the section is absent.
- [ ] **Step 5: Build, run (FAIL), implement the patch and handlers, rebuild, rerun.** Expected: PASS.
- [ ] **Step 6: Commit.**

### Task 7: Evidence and records

**Files:**
- Modify: `chromium/STATUS.md` (a dated entry), `docs/chromium-replacement/2026-11-28-stable-readiness-plan.md` (G1's X2 row), `docs/chromium-replacement/images/` (new captures)
- Modify: `chromium/release/standing.json` only if the `no-drm-handoff` carried evidence path changes

- [ ] **Step 1: Full Mac checks on the final prototype:** `native-protected-media.mjs`, `native-player-handoff-rules.mjs`, and the neighbors 0091 ran (`permissions-and-auth`, `island-and-commands`, `native-tab-handoff`, `native-new-tab-reuse`, `native-capture-indicator`). Expected: all pass. Fork unit suite on the MacBook Pro: `node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs chromium/release/*.test.mjs`. Expected: no failures.
- [ ] **Step 2: Captures** of the Player notice (three buttons, and Get Blanc Player) in light and dark, and the Settings list, on the MacBook Pro with a copy of the prototype (`chromium/tests/lib/window-id.swift` as for 0124). Show them to the owner for sign-off of the look.
- [ ] **Step 3: The real Mac handoff:** the prototype copy plus the signed Player candidate on the MacBook Pro, a local page asking for Widevine (the test's `/protected` page served by a one-line Node server), **Open in Blanc Player** opens it in Player. Record the result.
- [ ] **Step 4: Windows and Linux:** run the lookup checks and the notice checks in the next Windows candidate run (`chromium-windows-candidate.yml`) and Linux nightly; record pass/fail. The real handoff on each (Windows VM with a Player candidate; Linux VM with a Gear Lever-integrated Player AppImage) is listed as open until done by hand.
- [ ] **Step 5: STATUS entry and plan update:** what shipped, evidence paths, not-done items (live sites: owner, Dec 22; `blanc.day/player` page: with Player's first release; Windows/Linux real handoff if still open), and that `no-drm-handoff`'s carried evidence must be refreshed before the next beta. Commit, merge into `chromium/next`, push.
