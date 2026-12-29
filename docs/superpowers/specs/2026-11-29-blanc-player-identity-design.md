# Blanc Player: its own identity


Implemented November 29, 2026 on `claude/blanc-player-identity-spec`: Mac, Windows and Linux candidates built and checked (evidence in `docs/chromium-replacement/2026-11-28-stable-readiness-plan.md`, G1). Icon: Picture Reel (owner, November 29, 2026), replaced by Stillwater Play (owner, November 30, 2026), then by Blanc's own Sunrise, with no icon of Player's own (owner, December 22, 2026). Open: the Windows updater handoff before Player's first release.

## Why

Blanc 2.0, the Chromium fork, replaces Electron Blanc in place: it takes over
Electron Blanc's identity (`me.bnfy.bowser`, the Windows publisher and
uninstall entry, the Linux desktop entry) and reaches people by staged
automatic update. It ships without protected video, because castLabs'
certification for a custom Chromium build is set aside and Google hasn't
answered the Widevine application. Netflix, Spotify and other protected-video
sites keep working only in the Electron build, which plays them through
castLabs' free EVS signing of unmodified ECS releases.

So the owner decided (November 29, 2026, recorded in G1 and G4 of
`docs/chromium-replacement/2026-11-28-stable-readiness-plan.md` on
`chromium/next`) that the Electron build lives on as a small separate
companion app, **Blanc Player**, installed beside Blanc 2.0 and opened by it
for protected-video sites. Because Blanc 2.0 takes Electron Blanc's identity,
Player needs an identity of its own on every platform, so the two apps never
collide and a person can have Blanc 2.0, Blanc Player and, on Intel Macs and
until the cutover, Electron Blanc installed together.

This document covers only that identity. How Blanc 2.0 offers, downloads and
opens Player (the X2 notice and handoff), Player's reduced role and the copy
that explains it are G1's later work (target January 9, 2027).

## Decisions (owner, November 29, 2026)

1. **Name:** Blanc Player.
2. **Role:** a small separate companion app, offered the first time Blanc 2.0
   meets a protected-video site, which then opens there. It keeps castLabs'
   EVS signing and gets security releases, on Mac, Windows and Linux.
3. **Data:** a fresh folder of its own. Player never reads or writes Electron
   Blanc's profile, which stays untouched for a rollback from Blanc 2.0.
   People sign in to Netflix or Spotify once, in Player.
4. **Releases and updates:** a public, release-only repository,
   **`bnfy/blanc-player`**, which the owner creates. The code stays in
   `bnfy/blanc`. Player's updater reads that repository's latest release, the
   way Electron Blanc's reads `bnfy/blanc`'s today, so Player's releases never
   mix with Blanc 2.0's or appear in Blanc's changelog. The name is built into
   every Player's updater and never changes. CI builds Player's Windows and
   Linux files onto the usual draft in `bnfy/blanc`; `scripts/release.sh`,
   which runs from the owner's Terminal with their `gh` sign-in, copies the
   verified files to `bnfy/blanc-player` when it publishes. No new credential.
5. **Icon:** the Sunrise mark with a small play triangle set into the sun.
   The owner signs off renders before it ships.
6. **Intel Macs** keep Electron Blanc as "Blanc" (`me.bnfy.bowser`), so every
   Electron security release ships two builds of the same source: Blanc and
   Blanc Player.
7. **Release checks:** Player shares the press gate's acceptance suite with
   Blanc (the same commit; Player's build setting only switches things off)
   and runs its own checks on its packaged build (see Releases). Checks that
   can't apply are recorded as not applicable, never as passed.

## Goals

- Player installs, runs, updates and uninstalls beside Blanc 2.0, Electron
  Blanc and Blanc Beta on all three platforms without touching any of them.
- Player plays protected video exactly as Electron Blanc does today (ECS
  runtime, EVS-signed on Mac and Windows).
- Player's releases go through the same gates as Electron Blanc's: signed,
  notarized on the Mac, Authenticode-signed with the Bananify Creative
  publisher on Windows, with a manifest, `SHA256SUMS` and Sigstore.

## Non-goals

- How Blanc 2.0 offers, installs or opens Player, and what it says (G1).
- Trimming Player's interface or features beyond what identity requires (G1's
  "reduced role").
- Any change to Electron Blanc's own identity, which stays exactly as it is
  (`build.appId` stays `me.bnfy.bowser`, as CLAUDE.md requires).
- Public claims: nothing about Player goes on the website or into marketing
  until a release backs it (`docs/marketing-claims.md`).

## Anti-goals: Player fails if

- it reads, writes or migrates Electron Blanc's or Blanc 2.0's data, or its
  first launch copies the old "Bowser" folder;
- it ever registers as a browser or a handler for `http`, `https`, HTML files
  or `blanc-import`, or appears in Default Programs, Default Apps or as an
  `x-scheme-handler`;
- its updater reads Blanc's feed, which could replace Player with Blanc or the
  other way round;
- it shares anything that identifies an app with Blanc: the single-instance
  lock, the Windows AppUserModelID, Keychain items, LaunchServices
  registration, the NSIS uninstall entry or the Linux desktop entry;
- it appears in Profile Sync as another of the person's Blanc devices.

## Constraints

- Electron Blanc's `build.appId` stays `me.bnfy.bowser` (CLAUDE.md), and Blanc
  2.0 takes it over; Player's identifiers must differ from both.
- Same runtime as Electron Blanc: castLabs ECS (`build/ecs-runtime.json`), EVS
  signing on Mac and Windows; Linux has no VMP, as today.
- Same signing identities: the pinned Developer ID certificate (`build.mac.identity`)
  and notarization; Azure Trusted Signing with `WINDOWS_EXPECTED_PUBLISHER`.
- Released versions are immutable; the release gate (`scripts/release.sh`)
  stays the single owner of tags, drafts, manifests and Sigstore.
- The data folder follows the product name, so Player's fresh folder comes
  from its product name, not from code that moves files.

## Approaches considered

- **A second build of the same source, its identity set at build time
  (chosen).** One codebase; an electron-builder configuration for Player sets
  the bundle ID, product name, installer and publish target, and a flavor
  value baked into the package turns off what Player must not do at runtime.
  Security fixes reach Blanc and Player together.
- A separate copy of the code for Player: rejected, because two copies drift
  and every security fix would land twice.
- One build that decides at runtime which app it is: rejected, because the
  bundle ID, installer, signature and update target are fixed at build time.

Within the chosen approach the owner picked where releases live:

- **Their own release repository (chosen).** The updater's "latest release"
  is always Player's, and Blanc's changelog stays Blanc's. Costs one more
  repository to publish to and verify.
- Releases tagged in `bnfy/blanc` with a feed on blanc.day: one repository,
  and a withdrawal switch on the website, but a new update Worker route, and
  Player's releases would sit among Blanc 2.0's on GitHub.

## The identity

| | Electron Blanc (unchanged) | Blanc Player |
| --- | --- | --- |
| Product name | Blanc | Blanc Player |
| Bundle ID / app ID | `me.bnfy.bowser` | `me.bnfy.blanc.player` |
| Mac data folder | `~/Library/Application Support/Blanc` | `~/Library/Application Support/Blanc Player` |
| Windows data folder | `%APPDATA%\Blanc` | `%APPDATA%\Blanc Player` |
| Linux data folder | `~/.config/Blanc` | `~/.config/Blanc Player` |
| Windows AppUserModelID | `me.bnfy.bowser` | `me.bnfy.blanc.player` |
| Windows install folder and uninstall entry | Blanc's own | its own, from its app ID |
| Linux AppImage and desktop entry | `Blanc-*.AppImage`, `blanc.desktop`, `Network;WebBrowser`, `http`/`https` handler | `Blanc-Player-*.AppImage`, its own desktop entry, category `AudioVideo;Network`, no MIME types |
| Browser and file registration | `http`, `https`, `blanc-import`; Default Programs; Open With HTML | none |
| Updates | `bnfy/blanc` latest release | `bnfy/blanc-player` latest release |
| Icon | Sunrise | Sunrise with a play triangle |

The values in the Player column are Claude's calls within the owner's
decisions, except the name, the fresh folder, the repository and the icon's
direction, which are the owner's.

### Mac

- `CFBundleIdentifier` `me.bnfy.blanc.player`, display name Blanc Player,
  signed with the same pinned Developer ID, notarized and stapled, EVS-signed.
- **No Touch ID passkeys (Claude's call).** The WebAuthn
  `keychain-access-groups` entitlement needs a provisioning profile tied to
  the bundle ID; Player drops the entitlement and embeds no profile, so sites
  fall back to their other sign-in methods. Adding passkeys later means a new
  Developer ID profile for `me.bnfy.blanc.player`.
- No `CFBundleURLTypes` for `http`/`https` and no `CFBundleDocumentTypes`.
  Camera, microphone and audio-capture usage descriptions stay (video and
  music sites can ask); their text names Blanc Player.
- `safeStorage` Keychain items follow the app name, so they are Player's own.
- The app-icon catalog (Settings → App icon and the Dock switching in
  `app-icon.js`) is off in Player: it has one icon.

### Windows

- NSIS installer `Blanc-Player-Setup-<version>.exe`, per user, signed with the
  Bananify Creative publisher and checked against `WINDOWS_EXPECTED_PUBLISHER`.
- The installer runs none of `build/installer.nsh`'s browser registration:
  no `RegisteredApplications`, `StartMenuInternet`, `BlancURL` or `BlancHTML`
  ProgIDs, no Open With. `scripts/verify-windows-browser-registration.ps1`
  gains a Player check that finds none of them.
- Its own uninstall entry and Start menu shortcut, named Blanc Player.

### Linux

- AppImage only, as for Electron Blanc, named `Blanc-Player-<version>.AppImage`.
- A desktop entry of its own with `Categories=AudioVideo;Network;`, no
  `MimeType`, and its own `StartupWMClass`, so docks group it apart from
  Blanc.

### Runtime differences

A flavor value (`player`) baked into the package metadata at build time is
read in one place (a small `src/main/flavor.js`, pure and unit-tested), and
gates the following. Today `src/main/bananify-services.js` already turns off
Sync, telemetry, the tab relay and the What's New check for any build whose
product name isn't "Blanc"; `flavor.js` takes that over, so Player's
behavior never hangs on its name:

- **browser registration:** no `setAsDefaultProtocolClient`, no "Make Blanc
  your default browser" offer, no default-browser status in Settings;
- **migration:** the Bowser → Blanc folder copy never runs;
- **Profile Sync:** unavailable, so Player never joins the person's sync
  account as a device (Claude's call; G1 may revisit with the reduced role);
- **telemetry:** none until the owner decides what Player reports (Claude's
  call: a new product is a new data flow);
- **the app-icon catalog:** off.

Everything else in the Electron build behaves as today until G1 reduces it.

### Updates and releases

- `electron-updater`'s GitHub provider points at `bnfy/blanc-player` for
  Player builds only; Blanc builds keep `bnfy/blanc`. Each build's publish
  target is set per build, so Electron Blanc for Intel Macs can move to a
  feed of its own at the cutover without redoing this (G3; Claude's call).
- **Always paired (Claude's call).** One `release.sh` run from one commit
  builds Blanc and Blanc Player with the same version (for example 1.54.0
  and Mac build 1540), sharing the press gate, the notarization session and
  the one Safari Sigstore approval. A fix only Player needs still ships as a
  paired release. Player's source tag is `player-vX.Y.Z` in `bnfy/blanc`;
  the release refuses an existing one, as it does Blanc's.
- **Apple Silicon only on the Mac (Claude's call),** recorded in
  `BLANC_MAC_ARCH_WAIVER` for Player's half: Intel Macs keep Electron Blanc,
  which already plays protected video there. Windows x64 and Linux x64 as
  today.
- **Player's own checks on its packaged build:** signature, notarization and
  the pinned leaf on the Mac, the Authenticode publisher on Windows, Electron
  fuses, the byte-checked blocker payloads, the ECS acceptance with protected
  playback on Mac and Windows, Player installed beside Electron Blanc, and no
  browser or file registration. Then the manifest, `SHA256SUMS` and Sigstore
  with the pinned identity, and, once public, the hosted check of the
  published files.
- **Not applicable to Player:** Blanc's What's New page (Player opens none:
  `bananify-services.js` already turns it off for any build not named Blanc),
  Blanc's changelog, `releases.json`, roadmap and Bangs records, and, for
  Player's first release only, the update check from a previous Player
  release and the owner's updater handoffs, which apply from its second.
- **No public Player release in this work (Claude's call).** It ends with
  signed, verified Player candidates. The first public Player release waits
  for G1, when Blanc 2.0 can offer and explain it, so nothing about Player is
  public before a release backs it. The Player-to-Player update test runs
  against a staging feed, as the staging update rehearsal does today.

## Tests and evidence

- Unit: the Player configuration (identifiers, no protocols or file types, no
  provisioning profile or passkey entitlement, publish target) and
  `flavor.js`'s gates; Blanc's configuration unchanged.
- Packaged, per platform: Player and Electron Blanc installed together launch
  together, keep separate data folders, single-instance locks and (on
  Windows) AppUserModelIDs; Player is offered as no browser; uninstalling one
  leaves the other working.
- Protected playback in packaged Player on Mac and Windows, as the ECS release
  acceptance checks Electron Blanc today.
- The updater handoff, against a staging feed: an installed Player candidate
  updates to the next and never to a Blanc release, and an installed
  Electron Blanc never updates to Player.

## Left to the builder

- How the Player configuration is expressed (an electron-builder config file
  extending `package.json`'s `build`, or a generated one) and how the flavor
  reaches the package (`extraMetadata` or similar).
- The steps for the owner to create `bnfy/blanc-player` (public, releases
  only) and its settings; never create it without the owner.
- The icon's drawing, from `assets/sunrise-mark.svg` through the existing
  `brand:build` pipeline, with renders shown to the owner before it ships.
