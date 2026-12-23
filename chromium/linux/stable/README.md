# Blanc 2.0 for Linux: menu entry and store text

Phase 1 of the Blanc 2.0 rebrand (`docs/design-system/BLANC-2.0-REBRAND-SCOPING.md`)
supplies the stable Linux text. The two files are in
`chromium/blanc/branding/linux/stable/`, written as drop-in replacements for
Chromium's installer templates, with the same `@@` fill-ins:

| File | Replaces | Shown in |
| --- | --- | --- |
| `desktop.template` | `chrome/installer/linux/common/desktop.template` | The app menu, launcher search, the dock's right-click menu |
| `metainfo.xml.template` | `chrome/installer/linux/common/metainfo.xml.template` | GNOME Software, Ubuntu's App Center, KDE Discover, and the DEP-11 catalog on `pkg.blanc.day` |

The stable package installs them in place of the beta's (patch 0151; patch 0115
keeps Chromium's templates for the beta and the prototype). Its package name fills
`@@PACKAGE`, and with it the store ID (`<package>.desktop`).

## What changes from the beta

- The menu entry's description was Chromium's "Access the Internet". It now
  says what Blanc does, in Blanc's six interface languages.
- The private-window action was Chromium's "New Incognito Window". It now
  uses Blanc's own words, `menu.newWindow` and `menu.newPrivateWindow` from
  `copy/messages/`, in the same six languages. Electron Blanc's AppImage had
  no actions at all, and its description was the developer note in
  `package.json`.
- The store listing had one sentence. It now has a summary, a description,
  keywords, links, the developer, screenshots and a content rating.

## Where each claim comes from

Every claim must hold for the 2.0 release itself; check each one against
its release and its claims ledger before the package ships
(`docs/marketing-claims.md`).

| Claim | Basis today |
| --- | --- |
| Built on Chromium | The desktop lane (`chromium/lanes/desktop.json`) |
| The Island replaces the tab strip and toolbar, a bar above the page | The fork's Island (`chromium/blanc/island/`); the resting Island reserves a band above the page, so never "floats over" |
| Blocking built in and on from the start, EasyList and EasyPrivacy shipped with each release | `chromium/blanc/third_party/blocker/bundle.json` (the two pinned lists) |
| Spaces, tab groups with optional colors, private windows, Favorites with folders, vertical tabs | Shipping in every Linux beta since 936 |
| Start Page wallpaper that follows the time of day | Pure Open Sea, four phases (rebrand Decision #8) |
| Eight color themes, each in Light and Dark | Rebrand Phase 3, Settings → Appearance |
| Blanc's own code is MIT; its name and logo aren't, Chromium keeps its licenses | `LICENSE`, `ASSET-LICENSE.md`, `THIRD-PARTY-NOTICES.md` |

Left out on purpose: protected video (2.0 ships without it), Sync (not yet
proven against the live service on Linux), anything about updates (the
stable channel is G4's), and fingerprinting resistance (a non-goal).

## Still owed

- **Screenshots.** The listing names four, to be served from
  `https://blanc.day/linux/screenshots/`: `island.png` (the default),
  `panel.png`, `start-page.png` and `themes.png`. Take them on Ubuntu with
  GNOME at 1600 × 1000 or larger, from a 2.0 release candidate, on real
  pages the owner approves (no Wikipedia), and put them on the site in
  Phase 5. Store apps show a broken image until they exist.
- **Release history.** `<releases>` is left to the release pipeline.
- **The store ID.** `appstreamcli` warns that `<package>.desktop` isn't a
  reverse-domain ID (`day.blanc.Blanc`, say). The beta's listing has the
  same ID form, and the stable package is `blanc`, so its ID is
  `blanc.desktop`. Settle this before 2.0 is public: an ID can't change later
  without stores treating it as another app.

## Checks

`chromium/tools/linux-stable-text.test.mjs` runs with the fork suite. On
December 14, 2026, with sample fill-ins, `desktop-file-validate` passed the
menu entry and `appstreamcli validate --no-net --pedantic` (1.2.3) found only
the store-ID warning and the missing release history above.
