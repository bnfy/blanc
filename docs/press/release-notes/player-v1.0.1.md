# Blanc Player 1.0.1

This update makes Blanc Player quieter beside what you're watching.

Blanc Player is a small companion app for Blanc that plays protected video:
the videos and music on sites that use Widevine copy protection.

## What's changed

- **A dark Island.** The Island at the top of the window is now always dark,
  even when your computer is in light mode, so it no longer stands out beside
  a film. Its ends are fully round.
- **Nothing under the Island.** The message that appeared the first time you
  opened a site is gone.

## Downloads

- **Mac with Apple Silicon:** `Blanc-Player-1.0.1-arm64.dmg`. Intel Macs
  aren't supported; Blanc for Intel Macs plays protected video itself.
- **Windows (x64):** `Blanc-Player-Setup-1.0.1.exe`, signed by Bananify
  Creative.

If you have Blanc Player 1.0.0, it finds this update itself. There is no Linux
version yet.

## Verifying this release

Blanc Player is built from the same source as Blanc, at the tag
`player-v1.0.1` in [bnfy/blanc](https://github.com/bnfy/blanc). `SHA256SUMS`
lists every file in this release and is signed through Sigstore
(`SHA256SUMS.sigstore.json`), as Blanc's releases are. The steps are in Blanc's
[release verification guide](https://github.com/bnfy/blanc/blob/main/docs/release-verification.md).
The Windows installer also carries build provenance from `bnfy/blanc`'s release
workflow (`gh attestation verify <file> --repo bnfy/blanc`).
