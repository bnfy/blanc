<p align="center">
  <a href="https://blanc.day">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="site/public/blanc-2/Blanc-2-light.svg">
      <img src="site/public/blanc-2/Blanc-2.svg" width="218" alt="Blanc 2">
    </picture>
  </a>
</p>

<p align="center">
  <strong>Blanc Browser puts your tabs, address bar and search in one floating Island.</strong><br>
  Press ⌘L or Ctrl+L to open it.
</p>

<p align="center">
  <a href="https://blanc.day/download"><strong>Download the desktop beta</strong></a> ·
  <a href="https://blanc.day/whats-new/2.0">Take the tour</a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="https://blanc.day/support">Support</a>
</p>

<a href="https://blanc.day/whats-new/2.0#start-page">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/public/press/blanc-2/blanc-2-start-night.png">
    <img src="site/public/press/blanc-2/blanc-2-start-day.png" width="100%" alt="Blanc 2 on Mac. The Island floats above the clock on the Kickturn Start Page.">
  </picture>
</a>

## Try Blanc 2

Blanc 2 is a free, open-source browser built directly on Chromium. The desktop beta installs alongside [Blanc 1](https://blanc.day/blanc-1) and keeps its own browsing data. Blanc 1 remains the recommended version for daily use during the beta.

| Desktop beta | Choose this download |
| --- | --- |
| [Mac](https://blanc.day/download#beta) | Apple silicon, macOS 13 or later |
| [Windows](https://blanc.day/download#beta-windows) | x64 installer, tested on Windows 11 |
| [Linux](https://blanc.day/download#beta-linux) | Debian or Ubuntu `.deb`, Fedora `.rpm` · x64 and arm64 |

On a phone or tablet? Get Blanc for [iPhone and iPad](https://blanc.day/download#iphone) or [Android](https://blanc.day/download#android).

## Browse with the Island

Press **⌘L** on Mac or **Ctrl+L** on Windows and Linux. Start typing a page title to switch to a tab you already have open, or enter a web address. Type `/` to see commands.

- **Keep a site close.** Run `/pin` on a page you use every day. Ungrouped pins become tiles beneath the address bar. Pins in a group stay with their group.
- **Compare two pages.** Right-click a link and choose **Open Link in Glance**. For two unpinned tabs, choose **Keep as split** to put them side by side.
- **Pick up a project.** Type `/space Weekend` and choose **Create space** to give your plans their own set of tabs. Use the same command to return to it. Spaces in a profile share sign-ins.
- **Add an extension.** Open the puzzle piece in the Island and choose **Discover** to search the Chrome Web Store.

[Explore the Island](https://blanc.day/features/island) · [Browse shortcuts and commands](https://blanc.day/features/command-palette) · [Bring your tabs](docs/user-guide.md#bring-your-tabs)

### Before you switch

Blanc Blocker filters known ads and trackers by default, including in private tabs. [Control blocking for one site](docs/user-guide.md#site-controls).

**Sync is still in testing.** Keep a separate copy of anything you rely on. [Pair two computers](docs/user-guide.md#sync-two-computers).

For services that require protected playback, such as Netflix and Spotify, use [Blanc Player](https://blanc.day/player) on Apple silicon Macs or x64 Windows PCs. Protected playback is unavailable on Linux.

Blanc Spaces are free. [Blanc Patron](https://blanc.day/patron) is an optional way to fund development. It doesn’t unlock any features.

## Explore the source

| Looking for | Start here |
| --- | --- |
| Blanc 2 desktop | [Chromium integration](chromium/) · [Island and Start Page](chromium/blanc/island/) · [Chromium patches](chromium/patches/) |
| Current desktop development | [`chromium/next`](https://github.com/bnfy/blanc/tree/chromium/next/chromium) · [Chromium upgrade schedule](docs/chromium-upgrade-schedule.md) |
| Mobile apps | [iPhone and iPad](ios/) · [Android](chromium/blanc/android/) |
| Website and artwork | [Website source](site/) · [Media Kit](https://blanc.day/media) |

For the code behind a specific beta, follow the [release tags in the guide](docs/user-guide-evidence.md). Each beta release includes a signed `SHA256SUMS` file for checking downloads. Desktop development can be ahead of the downloads.

Running `npm start` at the repository root launches the Electron app for Blanc 1.

<details>
<summary>Blanc 1 · downloads, development and release verification</summary>

**Current release:** v1.56.1 of the [Blanc 1 desktop line](https://github.com/bnfy/blanc/releases/tag/v1.56.1). [Download Blanc 1](https://blanc.day/download#legacy) for an Intel Mac or for the original Electron experience. [Linux AppImage help](docs/linux-appimage-troubleshooting.md) also applies to this line.

The original browser lives in [`src/`](src/). Run `npm install` and `npm start` at the root to develop it. The built-in 1Password integration provides user-invoked filling through the desktop app. It is not an extension runtime.

For Blanc 1, Windows and Linux CI artifacts receive GitHub provenance attestations. These records do not make local builds reproducible. See [release verification](docs/release-verification.md) for the checks that apply to a download.

</details>

## Help and contributions

Our website is [blanc.day](https://blanc.day). If you have an old bookmark, `blancbrowser.com` redirects there path for path.

- [Get support](https://blanc.day/support) or [report a bug](https://github.com/bnfy/blanc/issues/new/choose). Include the app version, operating system and steps to reproduce it.
- [Report a security issue privately](SECURITY.md). Keep sensitive details out of public issues.
- [Contribute to Blanc](CONTRIBUTING.md) · [Project governance](docs/governance.md) · [All releases](https://github.com/bnfy/blanc/releases)

## License

Blanc’s own code is available under the [MIT License](LICENSE). Chromium and other dependencies have [their own notices](THIRD-PARTY-NOTICES.md). The bundled EasyList and EasyPrivacy lists are credited to the EasyList authors under [CC BY-SA 3.0 or later](https://creativecommons.org/licenses/by-sa/3.0/legalcode.en). Attribution and share-alike terms also apply to derived filter data. Check the [artwork license](ASSET-LICENSE.md) and [trademark policy](TRADEMARKS.md) before distributing a build under your own name and mark.
