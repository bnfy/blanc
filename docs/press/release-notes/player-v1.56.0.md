# Blanc Player 1.56.0

Blanc Player is a small companion app for Blanc that plays protected video:
the videos and music on sites that use Widevine copy protection. It is the
first release of Blanc Player.

Blanc Player is built from the same source as Blanc 1.56.0 (tag
`player-v1.56.0` in [bnfy/blanc](https://github.com/bnfy/blanc), the same
commit as Blanc's `v1.56.0`), under its own name, its own app ID and its own
data folder.

## What it does

- **One window per site.** Each site you open in Blanc Player gets its own
  window, with Back, Forward, Reload, the site's address and a **Blanc**
  button that brings Blanc to the front.
- **Your browsing stays in Blanc.** Blanc Player has no address field, tabs,
  Spaces, Favorites or history. A link to another site opens in Blanc.
- **Recent sites.** Opened on its own, Blanc Player lists the sites you
  watched recently, so you can go back to one.
- **Sign in once.** Blanc Player keeps its own data folder, separate from
  Blanc's, so you sign in to each video site once in Blanc Player.
- **Ad and tracker blocking.** Blanc Blocker is on by default, as in Blanc.
- **No Sync and no usage data.** Blanc Player has no Sync and doesn't send
  usage data. It checks this repository's releases for updates.

## Downloads

- **Mac with Apple Silicon:** `Blanc-Player-1.56.0-arm64.dmg`. Intel Macs
  aren't supported; Blanc for Intel Macs plays protected video itself.
- **Windows (x64):** `Blanc-Player-Setup-1.56.0.exe`, signed by Bananify
  Creative.
- **Linux (x64):** `Blanc-Player-1.56.0.AppImage`.

## Verifying this release

`SHA256SUMS` lists every file in this release and is signed through
Sigstore (`SHA256SUMS.sigstore.json`), as Blanc's releases are. The steps are
in Blanc's [release verification guide](https://github.com/bnfy/blanc/blob/main/docs/release-verification.md).
The Windows and Linux files also carry build provenance from
`bnfy/blanc`'s release workflow (`gh attestation verify <file> --repo bnfy/blanc`).
