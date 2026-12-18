# What moves from Blanc 1.x to Blanc 2.0, and what doesn't yet

December 18, 2026. The owner: "When we move users from Blanc 1.0 on Electron to
2.0 on Chromium we need to make sure all their content from their profiles
automatically move over." This is a requirement for 2.0 (readiness gate G5).

Compared: the importer on `chromium/next` against everything Blanc 1.56.1
stores. The importer was written against v1.49.1, and its fixtures stop there.

## Moves today

For every profile: Favorites, history with site icons, Start Page pins, archived
tabs, Spaces, site permissions (camera, microphone, location, notifications),
and open windows with their groups, pins and splits (up to 10 windows). For
Personal: search engine, blocker and its exceptions, theme, bangs, the Start
Page's layout, clock and wallpaper, 25 device settings, the install ID, and (on
the Mac) Sync with its key.

## Doesn't move yet

| What | Why | What it would take |
| --- | --- | --- |
| **Website sign-ins** (cookies, site storage) | Owner decision, November 16 | Reopens that decision. On the Mac the importer already opens the key that protects 1.x's cookies, so cookies look feasible there; site storage is a separate piece. Neither has been tried |
| **Downloads list** | Owner decision, November 16 (the files stay) | Reopens that decision. Chromium has a download history to write to |
| **Sync on Windows and Linux** | The key can be opened only on the Mac, so Sync arrives turned off | Open 1.x's key with each system's own protection |
| **Passkeys saved in Blanc** (Mac) | Chromium keeps its own store (V19) | Needs a trial: both apps share a signing team, but 1.x's passkeys are in another keychain group and sealed with a secret in its own data. If they can't move, people must be told before they update |
| **Favorites folder order and empty folders** | `favorites-layout.json` (1.50) isn't read | Read it and apply the order |
| **Zoom saved for each site** | `site-zoom.json` (1.47) isn't read | Read it into Chromium's per-site zoom |
| **Reader's text settings** | The file is read but not applied | Map to Reading Mode, or record as left behind |
| **Patron licence** | No place for it in 2.0 | Carry it, or Patrons lose their status |
| **Blocked-ads count** | `adblock-stats.json` isn't read | Carry the week's count |

Settings people chose that aren't carried: vertical tabs and their width, home
page, download folder, ask where to save, secure DNS (and its custom address),
call IP protection (`webrtcPolicy`), link rules, links in a mini window, custom
mouse gestures, the Start Page's widgets, hardware video decoding, recent bangs,
Glance's size, device names, and following a Space's color. **Secure DNS and
call IP protection matter most**: losing them quietly weakens a privacy choice.

Left out on purpose: dark websites, the 1Password setting, tab icons on the
Island and uBlock Origin's own data, because 2.0 doesn't have those features or
always behaves one way.

## Also needed

- **A check that fails when 1.x gains something the importer doesn't know.**
  Six settings and the Favorites layout were added after v1.49.1, and per-site
  zoom (1.47) was missed from the start; nothing flagged any of them.
- **Fixtures from current 1.x releases**, on Mac, Windows and Linux. The import
  has never run on a real Windows or Linux install.
- **A run on a release build.** The first-launch import passed 9 of 9 checks on
  a Mac preview build only.
