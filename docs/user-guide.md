# Using Blanc 2

[Download the beta](https://blanc.day/download#betas) · [Take the animated tour](https://blanc.day/whats-new/2.0) · [See all shortcuts](https://blanc.day/features/command-palette) · [Get support](https://blanc.day/support)

This guide covers **Blanc Beta on Mac, Windows and Linux**. If you already have Blanc 1, you can keep using it. The beta installs as a separate app with its own data.

**Jump to** [Import](#bring-your-tabs) · [Organize](#organize-your-tabs) · [Glance and Split View](#compare-two-pages) · [Start Page](#make-the-start-page-yours) · [Extensions](#extensions) · [Privacy](#private-tabs) · [Sync](#sync-two-computers) · [Help](#updates-and-help)

## Install the beta

| Computer | What to do |
| --- | --- |
| [Mac](https://blanc.day/download#beta) | On an Apple silicon Mac with macOS 13 or later, open the disk image and drag Blanc Beta into Applications. On Intel, use [Blanc 1](https://blanc.day/download#legacy). |
| [Windows](https://blanc.day/download#beta-windows) | Download and run the setup program for x64 PCs. The beta has been tested on Windows 11. |
| [Linux](https://blanc.day/download#beta-linux) | Choose the package for your processor. Install the `.deb` on Debian or Ubuntu, or the `.rpm` on Fedora, with your package manager. Both formats support x64 and arm64. |

On Mac, the beta keeps its own passkeys. If you use Touch ID with Blanc 1, keep another way to sign in while you set up the beta.

## Meet the Island

The floating bar at the top of the window is the **Island**. Click the address or press **⌘L** on Mac or **Ctrl+L** on Windows and Linux. Type a page title to find an open tab, a Favorite or a history entry. Choose a result with the arrow keys and press Enter. Press Esc to return to the page.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../site/public/press/blanc-2/blanc-2-island-open-dark.svg">
    <img width="450" src="../site/public/press/blanc-2/blanc-2-island-open-light.svg" alt="Example Island with pinned sites across the top, Recently closed, and two groups of tabs. New tab and Private are at the bottom.">
  </picture>
</p>

**Try a command.** Open a site you visit often. Focus the address, type `/pin` and press Enter. Open the Island again to see its tile or find it at the top of its group. Repeat the command to unpin it. Type just `/` to browse available commands.

| Action | Mac | Windows and Linux |
| --- | --- | --- |
| Open the Island | ⌘L | Ctrl+L |
| New tab | ⌘T | Ctrl+T |
| Close tab | ⌘W | Ctrl+W |
| Reopen last closed tab | ⇧⌘T | Ctrl+Shift+T |
| New private tab | ⇧⌘N | Ctrl+Shift+N |
| Switch between recent tabs | Control+Tab | Ctrl+Tab |
| Toggle vertical tabs | ⌥⌘V | Ctrl+Alt+V |
| Open or close Glance | ⇧⌘G | Ctrl+Shift+G |
| Find on the page | ⌘F | Ctrl+F |
| Show keyboard shortcuts | ⌘/ | Ctrl+/ |

On Mac, ⌘ means Command, ⇧ means Shift and ⌥ means Option.

## Bring your tabs

### From Blanc 1 on Mac

Quit Blanc 1. In Blanc Beta, open **Settings** and select **About** at the bottom of the sidebar. Find **Bring your data from the released Blanc app** and choose **Import**. This copies data from Blanc 1.40 or later on the same Mac, including Favorites, history, Spaces and open tabs. Review the results for anything that couldn’t be copied. You may need to sign in to some sites again.

The Windows and Linux betas don’t offer this profile import. To bring over open tabs from a supported browser, use the steps below.

### From another browser

1. Type `/bring-tabs` in the Island and press Enter.
2. Choose a browser and profile on this computer. Blanc can read saved sessions from Chrome, Edge, Brave, Chromium and Vivaldi.
3. Select the tabs you want, organize them into groups and review the selection before opening it.

**Missing your latest tabs?** Quit the other browser so it can finish saving its session, then try again. What Blanc can recover depends on what that browser saved.

**Switching from Arc?** Choose Arc in Bring Your Tabs and select the Spaces you want. On Linux you’ll need the Arc sidebar file from a Mac or Windows PC. [See the Arc walkthrough](https://blanc.day/arc-alternative).

**Have a one-time import link?** [Open it in Blanc 1](https://blanc.day/import-tabs). The Blanc 2 beta uses the saved-session flow above.

## Organize your tabs

| If you want to… | Use | Try this |
| --- | --- | --- |
| Keep a page within reach | **Pin** | Run `/pin`. A grouped pin stays at the top of its group. Ungrouped pins sit below the address bar. |
| Keep related pages together | **Tab group** | Run `/group Trip` on each page. The first command creates the group. Run `/ungroup` to take one tab out. |
| Switch an entire set of tabs | **Space** | Run `/space Weekend`. Choose **This window** to keep your current tabs or **Empty** to start fresh, then **Create space**. |
| Sign in to one site with two accounts | **Profile** | Open `/settings`, choose **Profiles** in the sidebar, click the **Profiles** row, then **Add**. Name the profile and choose **Done**. |

Type `/space` to see your Spaces, or `/space Weekend` to return to that one. **Spaces in the same profile share site sign-ins.** A different profile opens its own window with separate sign-ins, Favorites and history. Anyone using your computer account can open the profile picker.

For a list that stays visible, turn on [vertical tabs](https://blanc.day/features/vertical-tabs). Drag a tab or a group heading to move it.

### Save a page or find it again

- **Favorites** — Click the heart on a regular page. To file it directly, try `/save Travel > Hotels`. Open `/favorites` to find it later.
- **Recently closed** — Expand **Recently closed** in the Island to pick a page. The section appears when there are entries. Use `/reopen` for the newest one.
- **History and Tab Archive** — Use `/history` for visits or `/archive` for tabs Blanc archived. To find a file you downloaded, open `/downloads`.

### Free up memory

Run `/sleep` to unload eligible background tabs in this window. They keep their place and reload when selected. Blanc skips pinned tabs, tabs playing audio and pages where it detects unsaved edits. Save your work before relying on a reload.

By default, eligible tabs go quiet after an hour of inactivity. On **Mac**, open **Settings → Performance → Advanced → Quiet Tabs** to change the delay or turn it off. **Windows and Linux** use Chromium’s standard Performance settings. [How Quiet Tabs work](https://blanc.day/features/quiet-tabs).

## Compare two pages

**Glance** floats a reference over your current page. **Split View** gives both pages their own space.

1. Right-click a link and choose **Open Link in Glance**. For a page already open in this window, type `/glance` and pick its tab.
2. Drag the card by its header. Drag an edge or corner to resize it. Closing the card leaves its tab open.
3. To keep two unpinned tabs side by side, choose **Keep as split** in the card. You can also right-click a tab in the Island, choose **Split with**, then pick the other tab.
4. Drag the divider to adjust the widths. To separate the pages again, right-click a tab in the pair and choose **Remove from Split View**.

[Try the interactive Glance demo](https://blanc.day/features/glance).

## Make the Start Page yours

Open a new tab and click the **pencil** in the lower-right corner.

- **Wallpaper** — Choose **Kickturn** and try **Auto** for daylight and night scenes. Choose **Your image** to use a local photo.
- **Clock** — Open **Font & color** to choose a face, weight, color and Glass or Solid finish.
- **Shortcuts** — Click the pin on a shortcut to keep it beneath the clock. Blanc fills the remaining spots with frequently visited sites.

In **Extras** at the bottom left, click the paintbrush for Blanc Canvas or the dragon tile for Mahjong. [Explore Start Page options](https://blanc.day/features/start-page).

## Extensions

Click the **puzzle piece** in the Island. Choose **Discover** to search the Chrome Web Store. Review the access an extension requests before installing it. Return to **Installed** to turn it off or change which sites it can read.

## Site controls

Click the **shield** in the Island to see the number of requests Blanc Blocker has blocked on this page. Blocking is on by default.

If a page breaks, save any work first. Turn off **Ad & tracker blocking** for that site and the page reloads. Return to the shield to switch it back on. A site exception also applies in private tabs in that profile. If the switch is missing, open **Blocking settings** and check **Block ads & trackers**.

For a camera, microphone or location request, check which site is asking before you allow access. To see which tabs are using your camera or microphone, click the camera or microphone indicator in the Island. If you’re sharing your screen through Blanc, click the sharing indicator and choose **Stop sharing**.

## Private tabs

Choose **Private** at the bottom of the open Island or type `/private`. You can keep regular and private tabs in the same window.

Private tabs stay out of history, session restore, Recently closed and Sync. They share temporary site data within a profile. **Quit Blanc to end the private session**, even if you’ve closed every private tab. Files you download remain on disk. Websites and your network provider can still see network activity.

[More about private tabs](https://blanc.day/features/private-tabs) · [Privacy and security](https://blanc.day/trust)

## Sync two computers

**Sync is optional and still being tested in the desktop beta.** Keep a separate copy of important data. If you depend on pairing with an iPhone or iPad, keep using Blanc 1 on your computer for now.

1. In a regular window of your default profile, run `/sync`. On the first computer choose **Turn on Sync**, or skip this step if it’s connected.
2. Choose **Add device** on the connected computer. The code lasts ten minutes.
3. On the other computer, open **Settings → Sync → Add this device with a code**. Enter the code and choose **Connect**.
4. To share open tabs, enable **Open tabs — From this device** under **What syncs** on each computer you want to share from.

Open the Island and choose **Other devices** to find a shared page. This control stays hidden when there’s nothing to show. To send one page, type `/send Laptop` on a regular web page, replacing `Laptop` with the paired computer’s name.

Favorites and eligible settings can sync. Sharing Spaces and groups is a separate choice. Cookies and site sign-ins stay local, so a page opened on another computer may ask you to sign in again. [Choose what to share](https://blanc.day/features/sync).

## Updates and help

- **Mac** — Choose **Check for Updates** from the app menu.
- **Windows** — Open **Settings → About Blanc Beta** to check for updates.
- **Linux** — The standard package installation adds Blanc’s repository. Use your system updater, APT or DNF, then restart Blanc when prompted.

**Netflix or Spotify won’t play?** Some streaming services require protected playback. On an Apple silicon Mac or x64 Windows PC, [install Blanc Player](https://blanc.day/player) and sign in to the service there. Linux has no Blanc Player build.

For other issues, [contact support](https://blanc.day/support) with your version, operating system and the steps that led to the problem. [Report security issues privately](../SECURITY.md).

[Which builds does this guide cover?](user-guide-evidence.md) · [Back to the README](../README.md)
