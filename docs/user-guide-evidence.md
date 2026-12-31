# Which builds does the guide cover?

The [user guide](user-guide.md) and [README](../README.md) cover the following public Blanc 2 desktop betas. All three use Chromium 161.0.8219.4. [Check the download page](https://blanc.day/download#betas) for newer builds.

- **Mac** · [2.0.0-beta.36](https://github.com/bnfy/blanc/releases/tag/chromium-beta-2.0.0-beta.36) · Dec 28, 2026 · [Source at dc96898d](https://github.com/bnfy/blanc/tree/dc96898d364352c7c4b09883df8306f8045a9689/chromium)
- **Windows** · [161.0.8219.995](https://github.com/bnfy/blanc/releases/tag/chromium-beta-windows-161.0.8219.995) · Dec 29, 2026 · [Source at b4a3a802](https://github.com/bnfy/blanc/tree/b4a3a80229ee26ca1246a8122ee82b5b3a54afb1/chromium)
- **Linux** · [161.0.8219.997](https://github.com/bnfy/blanc/releases/tag/chromium-beta-linux-161.0.8219.997) · Dec 29, 2026 · [Source at b4a3a802](https://github.com/bnfy/blanc/tree/b4a3a80229ee26ca1246a8122ee82b5b3a54afb1/chromium)

The December 31, 2026 documentation review also compared the released code with [`chromium/next` at eb92dcca](https://github.com/bnfy/blanc/tree/eb92dccad6f0c519ad347e47e4d309a232154b99/chromium). The release tags determine what the guide describes. The review covered source, test cases and release records. It did not include a new run of the desktop apps.

## Where to check a feature

Open the source for your platform above. Paths below start in `chromium/`. The Island code is in `blanc/island/`, numbered changes to Chromium are in `patches/` and the referenced test cases are in `tests/`.

### Install and update

Compare the release assets with the [Mac](../site/src/data/blanc-beta.json), [Windows](../site/src/data/blanc-beta-windows.json) and [Linux](../site/src/data/blanc-beta-linux.json) download records. Check `lanes/desktop.json` for Chromium’s version, patch 0111 for Windows updates and `linux/manual-repository.md` for Linux packages.

### Island and shortcuts

`shortcuts-table.js` lists each platform’s keys. `overlay.js` defines commands, search results, pinned tiles, Recently closed and device actions. `adapter.js` defines the tab menu.

### Bringing data over

`pages/tab-import-open-tabs.js`, `pages/tab-import-arc.js` and `native-tab-import-sources.mjs` cover saved sessions. Patches 0093 and 0127 and `native-profile-import-settings.mjs` cover the separate Blanc 1 profile import and its Mac beta restriction.

### Organization and memory

`workspace-ui.js`, `space-picker.js`, `vertical-tabs.js` and patch 0168 cover Spaces, groups and profiles. `quiet-lifecycle.mjs` and patch 0159 cover inactive tabs and the Mac performance controls.

### Glance and Split View

Patch 0032, `glance-card.js`, `host.js`, `adapter.js` and `native-glance-split-commands.mjs` cover opening a link, keeping a pair and separating it.

### Start Page and extensions

`pages/newtab.js`, `pages/newtab-adapter.js` and `pages/newtab-wallpaper.js` cover the clock, tiles, Extras and wallpaper. `extensions.js` and `native-extensions-dialog.mjs` cover discovery and installed extensions.

### Site controls and private tabs

`shield-model.js`, `permission.js`, `overlay.js`, patch 0011 and `blanc/browser/ui/blanc_prototype_ui.cc` cover blocking, capture indicators, private storage and tabs excluded from saved lists.

### Sync

`blanc/browser/sync/desktop_sync_service.cc`, patch 0169, `native-sync-turn-on-settings.mjs` and `native-sync-organic-tabs.mjs` cover setup and sharing. The release notes describe the limits of live-service testing.

### Protected media

Patch 0173 and the [Blanc Player release record](../site/src/data/blanc-player.json) cover the handoff and the separate Mac and Windows downloads.

For the earlier Electron app, see [Blanc 1.56.1](https://github.com/bnfy/blanc/releases/tag/v1.56.1). Its release verification and development instructions apply to that line.

[Return to the guide](user-guide.md) · [Back to the README](../README.md)
