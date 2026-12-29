# Android Reader Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blanc for Android opens articles in Blanc's own reader, as Blanc for iPhone does, and no longer offers Chromium's.

**Architecture:** The shared extraction and reading-page scripts run unchanged. A native `ReaderSession` holds one article and serves it at `chrome-untrusted://blanc-reader/<token>/`; a Java `ReaderCoordinator` shows that page in a `ThinWebView` over the tab and under the Island, and points Back, Find, gestures and the status bar color at it.

**Tech Stack:** Chromium C++ (WebUI, `content::WebContentsDelegate`, JNI), Java with Robolectric, plain JS pages, `node:test`, and emulator checks over adb and DevTools.

**Spec:** `docs/superpowers/specs/2026-12-25-android-reader-mode-design.md`. Read it before any task.

## Global Constraints

- Start each PR from current `main`. bnfy/blanc#2183 changes `IslandMenu.java` and `IslandCoordinator.java`; if it is still open, tell its owner before starting Task 6.
- Change nothing in the Electron app, the iPhone app or the desktop fork: not `src/**`, `ios/**`, `chromium/blanc/browser/**` or `chromium/blanc/island/**`. The shared reader scripts are copied, never edited.
- Limits, exactly: 50,000 elements; 5 MiB of markup and of extracted content; at least 200 characters of text once trimmed; 30 images; 5 MB per encoded image; 20 MB of images in all; 8 seconds per image; 3 at once.
- Appearance: theme `system|light|dark|sepia`, font `serif|sans|mono`, size `16|18|20|22|24|26|28`, width `narrow|comfortable|wide`. Default `system`, `serif`, `20`, `comfortable`.
- Strings come from `copy/messages` through `chromium/tools/android-strings.mjs`. The `reader.*` keys and `slash.reader.hint` are already translated; add no English in code.
- CSS goes in `reader.css`; no inline styles. Touch targets are at least 44 px. A labelled `div` or `span` has a `role`. No borders on one edge as accents.
- **Patches:** the next free number is `0133`. After changing a patch or anything under `chromium/blanc/`, run `python3 chromium/tools/refresh-source-map.py`, then `python3 chromium/tools/check-patches.py --lane android`, and commit the source maps and `lanes/android.json`'s `fileCount` in the same commit. A newly patched Chromium file needs its pinned copy (`refresh-upstream.py --lane android --patched-only`).
- **Builds:** only on `blanc-android-build`, in the second tree `~/chromium-android-dev/src` (`dev-tree.sh`, `--local-jobs=8`, `nice 19`), through `chromium/tools/build.mjs … --lane=android --out=AndroidDebugX64 --check` and then `--build`. Emulator checks use `emulator-5556`.
- Decide pass or fail on a command's own exit status, never through a pipe.
- Emulator scripts poll for a state instead of sleeping, and serve their own pages locally.
- One readable commit per step group, ending with the Co-Authored-By trailer.

## Review Focus

1. **The page navigates by itself while the reader is open** (a refresh, or a single-page site changing its address): the reader closes and never shows the old article over the new page. Tasks 3 and 6.
2. **An article in a private tab** leaves nothing behind: no history entry, no saved appearance, no file. Tasks 3 and 7.
3. **Rotation, split screen, the keyboard and the Island at the top or the bottom:** the last line and the toolbar stay visible. Tasks 5 and 6.
4. **Hostile markup that survives extraction** (script links, forms, frames, `chrome:` links): nothing runs and no such link opens. Tasks 4 and 7.
5. **A long article with many large images on a small phone:** the limits hold and the app isn't killed for memory. Tasks 4 and 7.

---

### Task 1: Turn off Chromium's reader (its own PR, first)

**Files:**
- Modify: `chromium/patches/android/0102-android-google-services-off.patch` (`BLANC_SWITCHES`), `chromium/patches/android/0124-android-context-menu.patch` (page menu and text selection menu)
- Create: `chromium/patches/android/0133-android-no-distiller-fonts.patch`; add it to `chromium/lanes/android.json` and `chromium/patches/android/README.md`
- Test: `chromium/tools/android-background-services.test.mjs`, `chromium/tools/android-context-menu.test.mjs`, `chromium/tests/android/reader-off.mjs`

**Interfaces:**
- Produces: `ReaderModeManager.isEnabled()` is false in Blanc, so `TabHelpers` creates no manager and neither the Custom Tabs prompt nor the toolbar button can appear.

- [ ] **Step 1: Write the failing tests.** In `android-background-services.test.mjs` assert the switch list includes the value of `ChromeSwitches.DISABLE_READER_MODE_BOTTOM_BAR`. In `android-context-menu.test.mjs`, using `patchedChromiumFile(name)`:

```js
assert.doesNotMatch(patchedChromiumFile(POPULATOR), /createListItem\(Item\.OPEN_IN_READING_MODE/);
assert.doesNotMatch(patchedChromiumFile(SELECTION_DELEGATE), /setId\(R\.id\.contextmenu_open_in_reading_mode\)/);
assert.doesNotMatch(patchedChromiumFile('components/web_distiller/core/html/web_distiller_viewer.html'), /fonts\.(googleapis|gstatic)\.com/);
assert.doesNotMatch(patchedChromiumFile('components/web_distiller/content/browser/web_distiller_viewer_source.cc'), /fonts\.(googleapis|gstatic)\.com/);
```

- [ ] **Step 2:** Run both files with `node --test`. Expected: FAIL on every new assertion.
- [ ] **Step 3:** Make the changes. Confirm from the source that every `getUserData(ReaderModeManager.class)` caller accepts null (`ReaderModeToolbarButtonController`, `TextSelectionActionMenuDelegate`, `ChromeActivity`, `TabContextMenuItemDelegate`).
- [ ] **Step 4:** Run the two tests again, `check-patches.py`, and the guarded build. Expected: all pass.
- [ ] **Step 5:** Write `reader-off.mjs --apk <apk> --evidence <dir>`: open a local article; the page menu (mouse right-click) and the selection menu have no "Open in reading mode"; the same article opened as a Custom Tab shows no prompt within 10 seconds of loading; a `chrome-distiller://` page requests nothing outside the emulator. Run it first against the last build without the patch, where the page menu check must fail. Expected with the patch: PASS.
- [ ] **Step 6:** Commit "Android: take out Chromium's reader and its Google fonts".

### Task 2: Prove the three unknowns (throwaway)

**Files:** a local branch that is never merged; the results go in `chromium/reports/android-reader-proof.json` with the captures' names.

- [ ] **Step 1:** In a debug build, show a fixed `chrome-untrusted://` page in a `ThinWebView` added to the Island's parent (`android.R.id.content`) below the Island's view. Record: it covers the page, the Island stays on top and takes its taps, a fling scrolls, text can be selected and copied, rotation resizes it, and `TopColorBridge.read` returns its top row.
- [ ] **Step 2:** From that page call `chrome.send('blancReaderProof', [1])` and receive a reply. Record whether the renderer is killed.
- [ ] **Step 3:** From an article with an allowed and a blocked image (a host in the blocker's test list), call `WebContents::DownloadImageInFrame` for both. Expected: the first returns a bitmap; the second fails, and the fixture server logs no request for it.
- [ ] **Step 4:** Decide each row with the spec's "What could change this design" table. If the second view fails with both surfaces, stop and return to the owner with approach C.

### Task 3: The reader's rules in Java

**Files:**
- Create: `chromium/blanc/android/java/src/org/chromium/blanc/reader/ReaderAppearance.java`, `ReaderPreferences.java`, `ReaderState.java`; tests of the same names in `chromium/blanc/android/junit/src/org/chromium/blanc/reader/`
- Modify: `chromium/blanc/android/BUILD.gn` (`reader_model_java`, junit sources)

**Interfaces (all plain Java, no Chromium types):**
- `ReaderAppearance`: final `String theme, font, width; int size`; `static final ReaderAppearance DEFAULT`; `static @Nullable ReaderAppearance parse(String json)` (null for anything outside the allowed values); `String toJson()`; value equality.
- `ReaderPreferences(SharedPreferences prefs)`: `ReaderAppearance get(boolean privateTab)`, `void set(ReaderAppearance value, boolean privateTab)`, `void privateTabsClosed()`; key `blanc.reader.appearance`.
- `ReaderState`, one per tab: `boolean available()`, `boolean active()`, `int generation()`, `void navigated()`, `void probed(int generation, boolean article)`, `int begin()` (the generation, or -1 when busy or active), `boolean finish(int generation, boolean article)` (true when the reader should open), `void exit()`.

- [ ] **Step 1: Write the failing tests.**

```java
// ReaderStateTest
s.probed(s.generation(), true);  assertTrue(s.available());
int g = s.begin();               assertEquals(-1, s.begin());      // busy
s.navigated();                   assertFalse(s.finish(g, true));   // the page moved on
                                 assertFalse(s.available());
g = s.begin();                   assertTrue(s.finish(g, true));   assertTrue(s.active());
s.navigated();                   assertFalse(s.active());
// a late probe for an older page changes nothing
int old = s.generation(); s.navigated(); s.probed(old, true); assertFalse(s.available());

// ReaderPreferencesTest
p.set(SEPIA, false);             assertEquals(SEPIA, p.get(true)); // private inherits
p.set(DARK, true);               assertEquals(SEPIA, p.get(false)); assertEquals(DARK, p.get(true));
p.privateTabsClosed();           assertEquals(SEPIA, p.get(true));
// a new ReaderPreferences over the same SharedPreferences reads SEPIA; a stored "inter" or size 17 reads DEFAULT
```

- [ ] **Step 2:** Build and run `out/AndroidDebugX64/bin/run_blanc_android_junit_tests -f '*Reader*'`. Expected: FAIL to compile.
- [ ] **Step 3:** Implement the three classes. **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit "Android reader: appearance, preferences and per-tab state".

### Task 4: Extraction, the session and the image fetch

**Files:**
- Create: `chromium/tools/android-reader.mjs` and `android-reader.test.mjs`; `chromium/blanc/android/pages/reader/extract.generated.js`
- Create: `chromium/blanc/android/browser/reader_session.{h,cc}`, `reader_images.{h,cc}`, `reader_bridge.cc`; `.../reader/ReaderBridge.java`
- Create: `chromium/patches/android/0134-android-reader.patch` (`ISOLATED_WORLD_ID_BLANC_READER` in `chrome_isolated_world_ids.h` after `ISOLATED_WORLD_ID_BLANC_COSMETICS`; the `//chrome/browser` dependency)
- Modify: `chromium/blanc/android/BUILD.gn`

**Interfaces:**
- `android-reader.mjs [--check]` writes `extract.generated.js` from `buildReaderExtraction()` in `src/main/reader-extract.js`: the shared extraction without the iPhone's canvas copying of images.
- C++ `blanc::ReaderSession`: `static ReaderSession* Find(std::string_view token)`; `const std::string& token()`; `base::DictValue Initialization()` → `{sourceUrl, appearance, article, island: {edge, inset}}`; `void GetImage(int index, base::OnceCallback<void(scoped_refptr<base::RefCountedMemory>)>)` (null when refused); `content::WebContents* contents()`; it is the reader page's `WebContentsDelegate` and refuses new windows, downloads and permission requests.
- Java `ReaderBridge`: `static void probe(WebContents page, Callback<Boolean>)`; `static void extract(WebContents page, Callback<@Nullable String> articleJson)`; `ReaderBridge(WebContents page, String articleJson, String sourceUrl, String appearanceJson, Delegate)`; `WebContents contents()`; `void setIsland(boolean top, int insetPx)`; `void find(String text, boolean forward)`; `void stopFind()`; `void destroy()`. `Delegate`: `onExit()`, `onAppearance(String json)`, `onOpenLink(String url, String disposition)`, `onFindResult(int active, int total)`, `onGone()`.
- `probe` and `extract` answer false and null unless the main frame is `http` or `https` and `!IsSandboxed(WebSandboxFlags::kAll)`.

- [ ] **Step 1: Write the failing test** `android-reader.test.mjs`: the generated file equals `buildReaderExtraction()` and contains neither `toDataURL` nor `imageData`; `--check` exits 1 after one byte is changed in a copy.
- [ ] **Step 2:** Run it. Expected: FAIL. Implement the tool, run it, run the test. Expected: PASS.
- [ ] **Step 3:** Implement the C++ and JNI. Images go through `DownloadImageInFrame` on the source page's main frame with `max_bitmap_size` 2048 and `bypass_cache` false, are encoded as PNG, and are refused past any limit in Global Constraints. Only addresses in the article's own `images` list can be asked for, by index.
- [ ] **Step 4:** Add test-hook calls `test.readerExtract` and `test.readerImage` (compiled only with `blanc_enable_test_hooks`) and check on the emulator, against local pages: an article returns its title and text; a login page returns null; a sandboxed pop-up returns null; hidden text and a `javascript:` link are absent from the content; a blocked image is null and never requested; the 31st image is refused; an image that never finishes is refused after 8 seconds.
- [ ] **Step 5:** Commit "Android reader: extract an article and fetch its images".

### Task 5: The reading page

**Files:**
- Create: `chromium/blanc/android/pages/reader/reader.html`, `reader.css`, `reader-adapter.js`; `chromium/blanc/android/browser/reader_ui.{h,cc}`
- Modify: `chromium/blanc/android/pages.json` and `chromium/tools/android-pages.mjs` (a `reader` section), `chromium/blanc/android/browser/sources.gni`, `blanc_pages_ui.cc` (refuse `reader/`), `0134-android-reader.patch` (`chrome_untrusted_web_ui_configs.cc`), the Android notices (Readability, DOMPurify, Source Serif 4)
- Test: `chromium/tools/android-pages.test.mjs`, `chromium/tools/android-reader-page.test.mjs`

**Interfaces:**
- Consumes: `ReaderSession` from Task 4.
- `pages.json` `reader`: `{"from": "../src/renderer/pages", "files": ["reader.js", "reader-content.js", "reader-probe.generated.js", "reader-purify.generated.js", "source-serif-4-regular.woff2"]}`, copied byte for byte from this tree into `pages/reader/`.
- `reader-adapter.js` defines `window.readerAPI` with `initialize()`, `exit()`, `appearance(value)` and `openLink(url, disposition)`, as `browser-api/reader.json` describes, over `chrome.send('blancReader', [id, method, args])` and `__blancReaderResolve(id, ok, value)`. It also sets `--island-top` and `--island-bottom` on the root element from `initialize` and from later `__blancReaderIsland(edge, inset)` calls.
- `reader_ui` serves only `reader/` files, `strings.js`, `i18n.js` and `image/<n>`, under a live token; anything else is a 404. It answers a call only from the session's own contents and main frame.

- [ ] **Step 1: Write the failing tests** (`node:vm` with a stub `chrome.send`): the four calls send those exact names and resolve; `reader.html`'s font choices are exactly `serif`, `sans`, `mono`; its CSP is `default-src 'none'` with `'self'` for scripts, styles, fonts and images and nothing else; `reader.css` names Allo, Source Serif 4 and JetBrains Mono and neither Instrument Sans nor Inter; no remote address appears in any file.
- [ ] **Step 2:** Run them. Expected: FAIL. **Step 3:** Write the page. It keeps the shared page's element ids, so `reader.js` runs unedited; colors and radii come from the Android pages' tokens; `main` and the toolbar leave room for the Island on whichever edge it sits. **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** Render the page at 360 × 640 and 412 × 915 in all four themes, at sizes 16 and 28, in English and German, and look at every picture: nothing cut off, no text under the Island, text contrast at least 4.5:1.
- [ ] **Step 6:** Commit "Android reader: the reading page".

### Task 6: Put it on screen and wire the Island

**Files:**
- Create: `.../reader/ReaderCoordinator.java`
- Modify: `IslandMenu.java`, `IslandMenuPopup.java`, `IslandCoordinator.java`, `PaletteSheet.java`, `SlashCommands.java`, `chromium/tools/android-strings.mjs` (`ANDROID_KEYS`), `chromium/patches/android/0104-android-island.patch`
- Test: `IslandMenuTest.java`, `SlashCommandsTest.java`, `chromium/tools/android-strings.test.mjs`

**Interfaces:**
- Consumes: Tasks 3 to 5.
- `ReaderCoordinator(Activity, ViewGroup parent, View belowIsland, WindowAndroid, ReaderPreferences, Callbacks)`: `boolean available(Tab)`, `boolean active(Tab)`, `void toggle(Tab)`, `void exit(Tab)`, `@Nullable WebContents contents(Tab)`, `void showing(@Nullable Tab)`, `void destroy()`. `Callbacks`: `notice(String)`, `load(Tab, String url)`, `openTab(Tab, String url, boolean background)`, `changed()`.
- `IslandMenu.Context` gains `boolean readerAvailable, readerActive`; `Kind.READER` sits between `FIND` and `PAGE_ZOOM`; `Item.reader(boolean on)`.
- `PaletteSheet.Callbacks` gains `reader()`, `readerAvailable()` and `readerActive()`.
- `IslandCoordinator` gains `setPage(@Nullable WebContents reader, @Nullable Runnable onBack)`: while set, gestures, pinch, tuck and `TopColorSampler` use that page, and Back is enabled and runs `onBack`.

- [ ] **Step 1: Write the failing tests.**

```java
// IslandMenuTest
c.readerAvailable = true;  // … FIND, reader(false), PAGE_ZOOM …
c.readerActive = true;     // … FIND, reader(true), DESKTOP_SITE …; PAGE_ZOOM absent
// neither set: no READER entry; the Start Page never has one
// SlashCommandsTest
assertTrue(SlashCommands.available().contains(Kind.READER));
assertEquals("/reader", SlashCommands.command(Kind.READER));
```

- [ ] **Step 2:** Run the junit binary. Expected: FAIL. **Step 3:** Implement the menu, the command and the string keys (`reader.title`, `reader.enter`, `reader.exit`, `reader.unavailable`, `slash.reader.hint`). **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Implement `ReaderCoordinator` and the 0104 hooks:
  - Probe on page load finished and once 2.5 seconds later if nothing was found; call `ReaderState.navigated()` on every main-frame commit, same-document ones included.
  - System Back uses an `OnBackPressedCallback`, enabled only while the shown tab's reader is open and added after Chromium's own.
  - Find drives `ReaderBridge.find` and shows `onFindResult` in `FindCapsule`.
  - Reload, Request Desktop Website and the blocking switch call `exit(tab)` first.
  - The link menu uses the tab's own `createContextMenuPopulatorFactory(tab)`.
  - While the reader shows, the tab's content view is `IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS`; put its earlier value back on exit.
  - Quieting or destroying a tab, or `onGone()`, destroys its bridge.
- [ ] **Step 6:** Build, open an article by hand through all three ways in, and look at captures with the Island at the top and at the bottom, upright and rotated.
- [ ] **Step 7:** Commit "Android: Reader Mode from the Island, the panel and /reader".

### Task 7: Acceptance, privacy and the gates

**Files:**
- Create: `chromium/tests/android/reader.mjs`, `chromium/tests/android/acceptance/steps/reader.mjs`
- Modify: `chromium/tests/android/acceptance/cucumber.mjs` (`RUNNABLE`), `chromium/tests/android/outbound-gate.mjs`, `chromium/tests/android/island-menu.mjs` (`ENTRIES`, `PAGE_ENTRIES`)

- [ ] **Step 1:** Add `@F58-1`, `@F58-2` and `@F58-3` to `RUNNABLE` and bind their steps. F58-2 sets a marker on the page's `window` and scrolls to 600 before entering; after exiting, the marker and the scroll position are the same. `RUNNABLE` feeds the release gate, so these then block every Android release.
- [ ] **Step 2:** Write `reader.mjs` with one named check for each: Back by Island, gesture and button; Find counts matches in the article; Share and Copy Link give the article's address; a link opens in the same tab, and by touch and hold in a new one; switching tabs and back keeps the reader; Reload and Request Desktop Website leave it; a page that changes its address with `history.pushState` closes it; a private article adds no history entry and its appearance is gone after the last private tab closes; force-stop and relaunch restores the article's address and no reader; `/reader` on a login page shows the notice; an article with 40 images of 4000 × 3000 pixels shows at most 30 and the app stays alive; hostile markup runs nothing.
- [ ] **Step 3:** Add an article opened in the reader, with all three fonts chosen, to the outbound session. Expected: no host outside the fixture and an empty allowlist.
- [ ] **Step 4:** Run `reader.mjs`, the acceptance profile, `island-menu.mjs`, `find.mjs`, `palette.mjs` and the outbound gate. The emulator can run only one at a time; run the host tests (`node --test chromium/tools/*.test.mjs`) beside them. Expected: all pass, with none rerun.
- [ ] **Step 5:** On a real Android phone, check what an emulator can't: scrolling smoothness, TalkBack reading the article and not the page beneath, and three live articles. Record what was checked; anything not checked stays listed as open.
- [ ] **Step 6:** Commit "Android reader: acceptance, privacy and release gate".

### Task 8: Records

**Files:** `spec/features.md` (F58), `spec/parity-matrix.md` (Android column), `spec/divergence-register.md` (D31), `docs/reader-mode.md`, `browser-api/reader.json` (an `android` note), `chromium/STATUS.md`, `chromium/patches/android/README.md`

- [ ] **Step 1:** D31 gains Android's images: fetched through the page's own frame, with the blocker deciding and the page's own cookies. F58 gains Android's three fonts, the missing Page Zoom and the sandbox rule. The matrix goes from PLANNED to PARTIAL until a release ships it.
- [ ] **Step 2:** Run `npm run substrate:check`, `npm run test:unit` and the fork's `node --test` suites. Expected: all pass.
- [ ] **Step 3:** Commit "Record Reader Mode on Android", then open the PR.

Public words (the website, the Play listing, release notes, the reply to the tester) wait for the release that carries this, and each needs the owner's approval.

## Order

Task 1 ships alone. Task 2 decides whether the rest stands. Tasks 3 and 4 don't depend on each other and can run side by side; 5 needs 4, 6 needs 3 to 5, and 7 and 8 come last. Tasks 3 to 8 are one PR.
