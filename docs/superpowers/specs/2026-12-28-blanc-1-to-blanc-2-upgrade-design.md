# Moving from Blanc 1 to Blanc 2 inside the app

December 28, 2026. **Approved by the owner the same day.** Nothing is built yet.

This is the last Blanc 1 release with new work in it, the "bridge release" of
readiness gate G4 (`docs/chromium-replacement/2026-11-28-stable-readiness-plan.md`
on `chromium/next`), due January 9, 2027. It is called 1.57 below.

## Why

A Play tester installed Blanc 1 on Windows and asked for a way to move to
Blanc 2 "from within the app and not by downloading the installer again"
(December 28, 2026). The plan already moves everyone by staged automatic update.
As planned, though, most people who ask for it by hand wouldn't get it:

- The plan sends 2.0 to 10% of people, then 50%, then everyone.
- Blanc 1's update library applies that share to every check, including **Check
  for Updates…** (`AppUpdater.isUpdateAvailable`). At 10%, nine people in ten who
  check by hand would get nothing.
- Worse, Blanc would tell them it was downloading. `checkForUpdatesManually()`
  compares only version numbers, so any newer version it isn't allowed to
  install reads as "downloading". This is from the code, not from a run.

Blanc 2's own updaters already work the other way: whoever checks by hand gets
the release at once, and only automatic checks wait for their turn
(`2026-12-18-mac-stable-update-channel-design.md`,
`2026-12-21-windows-linux-stable-update-channels-design.md`). The step from 1 to
2 should follow the same rule.

## What people see

| Who | What happens |
| --- | --- |
| Checks by hand, or opens Settings → About, once 2.0 is out | Offered Blanc 2 at once, whatever the share is |
| Never checks, and their turn has come | Blanc 2 downloads by itself, and Blanc asks |
| Never checks, and it isn't their turn | Nothing. Blanc 1 goes on as before |
| Anyone, while 2.0 is paused | Nothing, checks by hand included |
| Intel Mac | Never offered. They get the notice the owner approved December 23, 2026 |
| Linux | Told how to install the package. An app can't do it without the administrator's password |

Every other Mac that runs Blanc 1 can run Blanc 2: both need macOS 13.

Proposed wording, for approval:

> **Blanc 2 is ready for you**
>
> Your Favorites, open tabs, Spaces and sign-ins move with you. Blanc 1's own
> data stays where it is.
>
> **Update to Blanc 2**  **Not Now**

Lines added only for the people they concern:

> Netflix, Spotify and other protected video or music open in Blanc Player, a
> separate free app. Blanc 2 offers to install it. *(Mac, Windows)*
>
> Blanc 2 doesn't play protected video or music, such as Netflix and Spotify.
> *(Linux)*
>
> Blanc 2 blocks ads with Blanc's own blocker. uBlock Origin and its settings
> don't move. *(people using uBlock Origin)*

"Sign-ins" stays in the text only on a platform where the import is proven; it
has passed on the Mac and has never run on a real Windows or Linux installation.
If the Touch ID passkey check fails on a Mac, people with passkeys saved in Blanc
are told before they update.

**Blanc 2 is installed only by clicking Update to Blanc 2.** Today's updates also
install themselves when Blanc quits. This one doesn't, because it changes the app,
opens it and brings everything over, and nobody should meet that while shutting
down. **Not Now** means Blanc asks again after a week, or when the person checks.

Settings → About gets one row, **Update to Blanc 2**, shown only while 2.0 is
offered to that computer.

## Goals

- Moving takes one click on Windows and Apple Silicon Macs, with no website visit.
- The owner can raise, pause or stop the move in minutes, without a new release.
- Nothing of Blanc 1's data is changed or removed.

## Not goals

- A button to join the Blanc 2 *beta* from Blanc 1. It would need its own release
  and last about a month, because the beta ends when 2.0 ships (owner, December
  15, 2026).
- Going back from 2 to 1. That belongs to the G4 rehearsal.
- Blanc Player. It is refused everything here, as it is refused Blanc's updates.

This would be a failure if someone lost data, ended up with two apps called
Blanc, or was left with no working browser.

## Approaches: where Blanc 1 learns about Blanc 2

**A. Its own small file on blanc.day (recommended).** Blanc 1.57 reads
`https://blanc.day/updates/blanc-2/<platform>.json`, which names the Blanc 2
file, its size and checksum, and the share of people to move. GitHub's update
files go on describing Blanc 1.

- The share changes with a website deploy, as Blanc 2's own updates on the Mac
  are designed to.
- Copies older than 1.57 can't jump to Blanc 2 without the code that makes the
  move safe. They update to 1.57 first.
- Cost: one more file to keep right, and 2.x releases have to carry Blanc 1's
  update files (below).

**B. GitHub's update file, with the library's own share setting.** The least new
code. But the share is written in a file attached to a release, and our releases
never change once published: their checksums are signed. Going from 10% to 50%
would mean replacing a signed file or making another release. Every older Blanc 1
would see it too, without the new code.

**C. A link to the Download page.** Nothing to go wrong, but it is exactly what
the tester asked us not to do, and it leaves two apps called Blanc on Windows.

## How it works

Blanc 1.57 stays small: it decides, downloads, checks and starts the installer.
Everything risky is in files that ship with 2.0, so a fault found later is fixed
without another Blanc 1 release.

1. **The offer.** Blanc 1.57 reads the file whenever it checks for updates (at
   start, every 30 minutes, and on focus at most every 15), sending nothing about
   the person. A new pure module, `src/main/blanc-2-offer.js`, decides from the
   file, the platform and whether the person asked. A share of 0, a missing file
   or anything malformed means no offer.
2. **Whose turn.** A random number from 0 to 99, made once and kept on the
   computer, the way Blanc 2 on the Mac does it. It is never sent.
3. **Order.** A Blanc 1 update, if there is one, goes first.
4. **The download.** Only from `github.com/bnfy/blanc/releases/`, over HTTPS, and
   refused unless its size and SHA-512 match. Windows also checks that Bananify
   Creative signed it, with the check updates use today. macOS installs it only
   if it is signed as the same app.
5. **Pausing.** Blanc reads the offer again when **Update to Blanc 2** is
   clicked. If 2.0 was paused or replaced meanwhile, it drops the download, even a
   finished one.
6. **The message.** A manual check says "downloading" only when a download has
   started. Anyone else gets the reason from the table above, or "You're up to
   date".

**Windows: the move installer.** Spec §8.3 asks for "NSIS that installs the fork
and removes Electron files, but not data". That is one signed file,
`Blanc-2-Move-<version>.exe`, published with 2.0. It holds the whole browser, not
the betas' small online installer, so the checksum covers everything and the
update server's own share can't leave it with nothing to install. The browser
goes in as Chromium's offline updater setup, which also installs Blanc's updater;
Chromium's plain installer has none, so that copy would never update again (found
December 28, after approval). It keeps running after Blanc 1 quits, and in this
order:

1. installs Blanc 2 for this person and checks that it is there;
2. points Blanc 1's web link type (`BlancURL`) and its taskbar and Start shortcuts
   at Blanc 2, so the default browser choice and pins go on working;
3. opens Blanc 2, which brings everything over;
4. removes Blanc 1's app folder and its entry in Settings → Apps. It never touches
   Blanc 1's data folder.

If step 1 fails it changes nothing, opens Blanc 1 again and says so. If step 2
fails, Blanc 1 stays installed.

**The default browser survives step 2 (tested December 28, 2026).** On Windows 11
25H2 (26220.9757), with Blanc 1 chosen as the default, changing only the
`BlancURL` command sent links opened by Windows to the new program, Blanc Beta
standing in for Blanc 2. It still did with Blanc 1's own browser registration
removed. Windows' record of the choice didn't change. Not tested: a taskbar pin,
and a restart of Windows afterward.

**Mac.** Blanc 2 has the same identity, so it replaces Blanc in place through the
update path used today. That path needs a ZIP, so 2.0's Mac release makes one
beside its disk image.

**Linux.** The offer shows the command for the person's system. Once Blanc 2 is
installed, Blanc 1 says that its own file can be deleted, and offers to open
Blanc 2. It doesn't delete the file itself.

**GitHub's latest release.** The owner decided on November 29 that 2.0.0 is the
normal latest release. Every Blanc 1 copy, 1.56.1 included, asks GitHub for the
latest release and reads its update file (`latest.yml`, `latest-mac.yml` or
`latest-linux.yml`) from it. Without that file, automatic checks fail quietly and
copies older than 1.57 never reach 1.57. So 2.0.0, and each release after it,
also carries 1.57's update files and installers unchanged, about ten files, and
the release tool refuses to publish without them.

## What has to be proven

First: a taskbar pin made with Blanc 1 opens Blanc 2 after step 2, and both the
pin and the default browser choice still work after Windows restarts. If a pin
can't be carried over, the move leaves it out and says so.

Before 1.57 is public:

- The offer rules, in unit tests: every row of the table, damaged files, and a
  pause after the download.
- On Windows 11, from an installed, signed 1.57: checking by hand at a share of
  10% moves to a signed 2.0; at 0% offers nothing; a broken download and a failed
  install both leave Blanc 1 working. One Blanc afterward, and Blanc 1's data
  unchanged byte for byte.
- The same on an Apple Silicon Mac, plus camera and microphone permissions.
- An Intel Mac sees the notice and no offer.
- On Ubuntu and Fedora, the command shown installs Blanc 2.
- 1.56.1 still reaches 1.57 when a release laid out like 2.0.0's is the latest.

**Dates.** The plan has 1.57 on January 9 and the rehearsal on January 15, but
these runs are that rehearsal, and signed 2.0 builds need release tools due
January 12. So: 1.57 is built by January 9 and goes public only after the
rehearsal passes, about January 16. That leaves about ten days for people to get
it before 2.0 is public (by January 26).

## Calls made here that the owner may want to change

- Blanc 2 never installs itself when Blanc quits; it takes a click. Someone who
  always picks **Not Now** stays on Blanc 1, which gets no more updates.
- 1.57 goes public after the rehearsal, about a week later than planned.
- 2.x releases carry Blanc 1's files so that 2.0.0 can be GitHub's latest. The
  simpler way is to leave a Blanc 1 release marked "Latest" until few people are
  left on it: nothing extra to carry or forget, but visitors to GitHub see 1.57
  first.
- The wording above, and whether to say publicly before 2.0 is out that Blanc 1
  will update itself. The site doesn't say so yet.
