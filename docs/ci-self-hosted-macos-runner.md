# Self-hosted macOS CI runner

**Status:** on since December 13, 2026: three direct runners (`blanc-studio-1` to `blanc-studio-3`) on the owner's Mac Studio, under the Studio's standard `blanc-ci` account ([Mac Studio runners](#mac-studio-runners-december-2026)). Before that it was off from November 2, 2026. The runner then registered (`blanc-mac`) was a direct install in the release MacBook Pro's own account, which [The machine](#the-machine) rules out. The variable was deleted and the runner removed.
**Why:** GitHub allows 5 concurrent macOS jobs on the Free, Pro and Team plans,
shared by every workflow ([Actions limits](https://docs.github.com/en/actions/reference/limits)).
Larger runners share that cap. Pull requests waited 28–41 minutes for a macOS
slot (October 26, 2026), so #1151 moved most macOS legs to a nightly
schedule. A Mac we own adds Apple Silicon capacity outside that cap, at no
GitHub cost.

The desktop unit matrix now uses hosted runners. It ran directly on the
Studio from December 13 until the iPhone move. Two desktop recovery tests
failed during the first three-clone CI run. Whether Simulator startup caused
those failures is unknown. The recovery tests have since changed to wait
for the restart in #2212. Moving the iPhone job frees a hosted macOS slot
for the unit tests and keeps the two workloads apart.

## What changes when it's on

One repository variable, `MAC_RUNNER_LABELS`, switches it on:

| Job | Variable unset (default) | Variable set |
|---|---|---|
| `unit (macos-15)` (unit-tests.yml) | GitHub-hosted on non-website-only changes | GitHub-hosted on the same changes |
| `xctest-ipad` (ios.yml) | GitHub-hosted | self-hosted (since December 13, 2026). Each runner uses its own Simulator (`scripts/ci-own-simulator.py`), erased at the start of every job since December 14, 2026 (a kept device restored the windows the last job's tests opened, and `xctest-ipad` failed on all three runners), and Xcode is chosen through `DEVELOPER_DIR` because the runners have no sudo |
| `xctest` (ios.yml) | GitHub-hosted | self-hosted for same-repository pull requests, pushes and manual runs. The scheduled run stays GitHub-hosted. See [The iPhone suite](#the-iphone-suite-december-27-2026) |
| `workspace-regressions`, `favorites-import` macOS legs (parity-guards.yml) | GitHub-hosted, nightly and manual runs only | self-hosted, nightly and manual runs only. On every pull request they would queue more jobs per PR |
| `browser-shortcuts` macOS leg (parity-guards.yml) | GitHub-hosted, nightly and manual runs only | **unchanged: GitHub-hosted** (real key input, below) |
| `desktop (macos-15)` (ublock-origin.yml) | GitHub-hosted, weekly and manual runs only | **unchanged: GitHub-hosted** since December 27, 2026, so uBO's checks don't hold up other testing on the Studio |
| `unit (windows-latest)`, `desktop (macos-15-intel)`, nightly desktop acceptance, release and prerelease workflows | GitHub-hosted | **unchanged: GitHub-hosted** |

- Check names stay the same (`desktop (macos-15)` …), so required checks keep matching.
- **Fork pull requests never reach the Mac.** Every `runs-on` that can pick it falls back to the GitHub-hosted runner unless the pull request's head repository is `bnfy/blanc`. `test/unit/ci-self-hosted-mac.test.js` fails if any such line loses that guard, or if an Intel or release workflow starts using the variable.
- **Turning it off:** delete the variable. Every job goes back to the default column on the next run.

## The machine

- A dedicated Apple Silicon Mac, such as a Mac mini. **Not the release MacBook Pro.** CI runs pull request code, and that machine holds the Developer ID certificate, the notarization credentials and 1Password.
- **No secrets on it.** No signing identities, no 1Password, no GitHub token beyond the runner's own registration. The CI jobs that use this runner need no secrets.
- **Always on, never asleep.** In System Settings → Energy, prevent automatic sleep and turn on *Start up automatically after a power failure*. Give it a wired network connection.
- **macOS updates:** keep it on the same major macOS as `macos-15` jobs, or newer.
- **Intel can't be covered here.** Rosetta isn't the Intel runner. Intel stays GitHub-hosted, weekly and in the release gate.

## Mac Studio runners (December 2026)

On December 13, 2026, the owner chose direct runners on the Mac Studio over the VMs below. The Studio also runs Blancmail's runners (bnfy/blanc-mail `docs/CI_RUNNER.md`). Its admin account holds the Developer ID identity and is the machine's main account, so the Studio isn't the dedicated Mac [The machine](#the-machine) asks for. The runners therefore run as the separate standard account `blanc-ci`, which has no signing identity, no 1Password and no GitHub sign-in. Forks never reach them. Workflows from outside contributors need approval. Before this, Blancmail's four required macOS jobs per pull request shared GitHub's 5 macOS slots with this repository. That was most of the queueing. With Blancmail on its own runners, a hosted fallback here rarely waits.

- `scripts/ci-studio-runners.sh install`, run on the Studio as the admin user, creates the account (it asks for sudo and the new account's password). It then registers three runners labelled `blanc-ci` and installs them as LaunchAgents in `blanc-ci`'s GUI session, which Electron and the Simulator need. Log in to Blanc CI once with Fast User Switching, and again after every restart of the Studio. `status` and `uninstall` do what they say.
- The runners start with launchd's PATH plus `/opt/homebrew/bin`. The jobs bring Node through `setup-node`.
- To fall back to GitHub-hosted runners at once, delete `MAC_RUNNER_LABELS`.

### One runner for the jobs that open Blanc windows

The three runners share `blanc-ci`'s one login session, so they share one screen and one keyboard focus. Two Electron test apps running at once take focus from each other. Blanc closes the uBO popup when its window loses focus, as it should, so a popup that opened in one job was closed while its test waited for it. `desktop (macos-15)` failed this way on two overlapping jobs on December 16, 2026 ("timed out waiting for popup for logger", and "… for outside click"). Since December 12, desktop jobs that ran alone on the Studio had passed 9 of 9, and those overlapping another had failed 3 of 6.

- `blanc-studio-1` also carries the label `blanc-gui`, and the repository variable `MAC_GUI_RUNNER_LABELS` (`["self-hosted","macOS","ARM64","blanc-gui"]`) names it.
- The `workspace-regressions` and `favorites-import` macOS legs (parity-guards.yml) run there, so they queue behind each other instead of overlapping. Both iOS jobs keep all three runners. On December 27, 2026 the iPhone job was briefly held to this one, and in its first CI run it waited for the iPad job that had taken it while the other two sat idle. `test/unit/ci-self-hosted-mac.test.js` holds this.
- Deleting `MAC_GUI_RUNNER_LABELS` lets those jobs use all three runners through `MAC_RUNNER_LABELS`.
- `scripts/ci-studio-runners.sh install` gives `blanc-studio-1` the label when it registers it.
- Those jobs wait for `blanc-studio-1` alone. If it is offline while the others are up (`scripts/ci-studio-runners.sh status` shows each runner), they queue until it returns: delete `MAC_GUI_RUNNER_LABELS` to let any runner take them.
- The desktop window jobs run on the Studio only nightly and by hand, so an iPhone suite overlaps one only if a push lands then. A scheduled `workspace-regressions` job failed two menu checks beside a full iPhone suite on December 27, 2026; whether the load caused it is unproven.
- Not yet known: whether the iPad Simulator (`xctest-ipad`, on any runner) can take focus the same way when Simulator comes to the front. No desktop job overlapped one between December 12 and 16, 2026. If a desktop failure ever does, route `xctest-ipad` to `blanc-gui` too.

### The iPhone suite (December 27, 2026)

The full suite took 48 to 57 minutes on the hosted three-core runner in December 2026. A pull request touching the app, the workflow or its Simulator, test or reporting helpers runs the full suite. A shared-input-only PR still runs the iPhone unit tests. Main pushes, scheduled runs and manual runs test everything. The scheduled iPhone run, forks and the hosted fallback use one Simulator on `macos-26` (iOS 26.5 when measured). The keyboard tests already require iOS 27, so they run on the Studio.

- **Device selection.** `scripts/ci-own-simulator.py` chooses the newest installed standard iOS runtime (27 or later) before looking up the runner's iPhone. A device on an older runtime stays untouched. The iPad job keeps its existing device. Both jobs start with an erased device.
- **Three workers.** Xcode builds once, then distributes whole test classes across three clones. Keep UI classes under about two minutes. Four or five workers kept the machine busy for minutes and a Spaces test failed with four.
- **Fewer screen tests (December 27, 2026).** Tests that opened the same screen were merged, and ones a unit test covers were removed. The close-tab, reopen and bracket shortcuts went with them: on iOS 27.2 and 27.3 those presses sometimes had no effect on a reused Simulator, cause unknown, so each had needed a boot of its own. `BrowserCommandTests` checks what every shortcut does, and the arrow-key and iPad tests still press real keys. A real press of ⌘W, ⇧⌘T, ⌘2 and the brackets is no longer tested.
- **Where the rest runs.** The iPhone job skips the tests that need a wide screen, and the iPad job runs them. The iPad job leaves nine slow unit suites that never touch the screen to the iPhone job and the nightly. A real app icon change and Settings in Spanish, French, Italian and Portuguese run only in the scheduled run and in runs started by hand (`SettingsNightlyUITests`).
- **Sharing the Studio.** `scripts/ci-ios-test.sh` serializes iPhone tests with `lockf -k` on `~/.blanc-iphone-suite.lock`, even if the GUI label is unset. It checks for `beta-nightly.sh` after taking the lock. From 01:40 through 02:04 Eastern, while the nightly is visible or if the process check fails, it uses one Simulator. The iPad smoke takes the same lock in that window and otherwise runs independently. This is a launch-time check. It cannot change a test session already in flight.
- **Cancelled runs.** Xcode normally deletes its clones. The runner also looks for its own exact clone names in the XCTest device set before selecting the phone and at job exit, including cancellation. A hard stop can defer cleanup to that runner's next iPhone job.
- **Failures.** The job still retries a failing test once. `scripts/ci-ios-flaky-tests.py` reads the result bundle because parallel console output can interleave. Check the job summary for retries and the uploaded bundle for a failing run.

## Recommended: one throwaway VM per job (Tart)

Each job then starts from a clean macOS image and leaves nothing behind for the next one. That matters because pull request code runs here.

`scripts/ci-mac-vm-runners.sh install` sets this up on the CI Mac. Run it as the account the VMs should run under, with `gh` signed in as a repository admin. It needs no admin rights on the Mac, and no Homebrew.

1. **Tart.** The script downloads Tart (Cirrus Labs' Apple Silicon virtualization, licensed FSL-1.1-ALv2 since 2.33, which allows this use) into `~/blanc-ci-vms`.
2. **The golden image.** It clones `ghcr.io/cirruslabs/macos-sequoia-base:latest`, matching `macos-15`; that's tens of GB the first time. The base image logs `admin` in automatically, gives it passwordless sudo, and ships the Command Line Tools and Homebrew; the script checks the first two. Inside it, the script installs the latest GitHub Actions runner and a LaunchAgent in admin's GUI session (Electron tests need one). The result is saved as `blanc-ci-golden`. It sizes each VM from the Mac: two VMs when the Mac has 24 GB of memory or more, otherwise one.
3. **The job loop.** A LaunchAgent on the host (`dev.blanc.ci-vms`) runs one loop per VM slot:
   1. ask GitHub for a just-in-time runner config (`POST /repos/bnfy/blanc/actions/runners/generate-jitconfig`), good for one job, with the labels below;
   2. write it into the slot's folder and boot a fresh clone of the golden image with that folder shared **read-only**;
   3. in the VM, the LaunchAgent runs the runner with that config. It takes exactly one job, then the VM powers itself off;
   4. delete the clone and start again. A VM still up after 6 hours (a hung job, or an idle runner) is replaced.

   The host's GitHub sign-in never enters a VM; each VM only sees its own single-use config. Apple's macOS licence allows two macOS VMs per Mac, and Virtualization.framework enforces that, so two VMs is the ceiling per machine.
4. **Labels:** `self-hosted`, `macOS`, `ARM64` and `blanc-ci`, the same as the direct install, so `MAC_RUNNER_LABELS` doesn't change.
5. **Switching over.** Once a VM runner is online, the script retires a direct-install runner left by `scripts/ci-mac-runner-setup.sh`, waiting for it to finish any job it's running, and sets `MAC_RUNNER_LABELS` if it isn't set. If GitHub won't unregister it yet, `retire-direct` finishes the job later.

**Real key input stays on GitHub-hosted macOS.** The browser-shortcuts smoke drives Ctrl+Tab with real key events (`test/desktop/support/native-keys-mac.swift`, `CGEvent`), which macOS delivers only for processes allowed under System Settings → Privacy & Security → Accessibility. GitHub's hosted macOS images already grant that to their runner (`configure-tccdb-macos.sh` in actions/runner-images), so the `browser-shortcuts` macOS leg always runs there (`test/unit/ci-self-hosted-mac.test.js`). Don't grant Accessibility to a self-hosted runner: every job it runs could then drive that Mac's keyboard and mouse.

Day to day: `status` shows the loop, the VMs and the runners GitHub sees. `rebuild-image` refreshes the image with a newer macOS image or runner. `stop` and `start` pause the loop; jobs wait meanwhile. `uninstall` deletes the variable first, then the loop, the VMs and their runners. Logs are in `~/blanc-ci-vms`.

## Simpler but weaker: the runner directly on the Mac

`scripts/ci-mac-runner-setup.sh` registers the runner on a dedicated non-admin user account and starts it as a LaunchAgent. It's quicker to set up, but jobs share one machine and can leave state behind for the next job. That's acceptable only because forks are excluded, and only on a machine with nothing else on it.

## Switching it on

1. **Confirm the runner is ready.** In GitHub → Settings → Actions → Runners, it should show as *Idle*, labelled `self-hosted, macOS, ARM64, blanc-ci`.
2. **Approve fork workflows.** In Settings → Actions → General → *Fork pull request workflows from outside collaborators*, choose **Require approval for all outside collaborators**. The workflows already keep forks off the Mac; this stops an unknown contributor's workflow changes from running at all until you've looked.
3. **Add the variable.** In Settings → Secrets and variables → Actions → *Variables* → **New repository variable**, set the name to `MAC_RUNNER_LABELS` and the value to `["self-hosted","macOS","ARM64","blanc-ci"]`. It must be valid JSON; the workflows read it with `fromJSON`.
4. **Check a pull request.** On a same-repository PR changing the iPhone app, the *Set up job* log for `xctest` should name one of your runners. The desktop unit jobs should show hosted runners.
5. **Measure the queue.** After a day, `npm run ci:queue -- --since=<the day you switched>` shows queue times per runner label. Compare `macos-15` / `macos-latest` with `self-hosted,macOS,ARM64,blanc-ci`.

## If something goes wrong

- **Jobs sit queued forever:** no idle runner has every label in the variable. Fix the runner's labels, or delete the variable to fall back at once.
- **A test passes on hosted macOS but fails on the Mac:** compare the runner image (Node, Xcode command-line tools, screen size). The hosted image is described at <https://github.com/actions/runner-images>. Fall back by deleting the variable while you investigate.
- **The Mac is offline:** jobs wait for it rather than falling back. Delete the variable until it's back.
