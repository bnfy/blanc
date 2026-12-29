# Verify a Blanc release

Download Blanc only from the official
[GitHub releases page](https://github.com/bnfy/blanc/releases). A current
release contains the installers plus these verification assets:

- `SHA256SUMS` — a SHA-256 digest for every release artifact;
- `SHA256SUMS.sigstore.json` — the Sigstore bundle authenticating that
  manifest;
- `Blanc-<version>.cdx.json` — a CycloneDX software bill of materials;
- `windows-signature.json` when Windows is included — the publisher and
  digest observed after Authenticode verification.

## Release-operator prerequisites

`scripts/release.sh` fails closed unless `cosign` is on `PATH` and both of
these variables are set:

```sh
export BLANC_COSIGN_IDENTITY='anthony@bnfy.me'
export BLANC_COSIGN_OIDC_ISSUER='https://github.com/login/oauth'
```

These are the authorized values (chosen 2026-08-12): the release operator
signs in with the `bnfy` GitHub account, whose primary verified email is
`anthony@bnfy.me`. The same pair is published on the Blanc security page
(https://blanc.day/features/security) so verifiers can pin it
independently of any release. If the pair ever changes, update the security
page and this document in the same change, and note the rotation in the next
release's notes. Verify the publication from a clean machine before the next
public release.

## Release-operator runbook

### Electron ECS maintenance gate

For every ECS release preparation, check the official
[castLabs stable releases](https://github.com/castlabs/electron-releases/releases)
and their security changes. Repeat before signing if a newer security release
appears during preparation. Record the check date, exact ECS tag/publication
date, per-platform download URLs and published/independently computed SHA-256
hashes. Pin the same verified bytes in local and CI builds, and verify the
packaged and executing Electron, Chromium and Node versions. Never substitute
a floating download or silently downgrade to make another gate pass.

Every ECS update reopens runtime-sensitive acceptance: local HTML, nested file
frames, service workers and WebRTC; offline/online CDM startup; final-fuse EVS
and platform signatures; protected Spotify/Netflix playback and Mac flicker;
uBO, 1Password and passkeys; profile migration and real updater handoffs on
every shipped architecture. Recheck the exact CDM service/sandbox tuple and
ordinary-helper library validation if using the candidate dispatcher. Previous
runtime approval and vendor correspondence do not replace these checks.

For Linux, additionally require cold and cached offline startup, active-CDM
selection through updates/rollbacks, and kernel CDM isolation after each
transition. Synthetic cache metadata is not proof of a signed CDM binary
upgrade or rollback. Test actual AppImage Restart Now replacement and repeated
ECS updater continuity without a development launcher or a helper from an old
unpacked build. The preload setup and native profile must survive a standalone
relaunch. Qualify two consecutive real Restart Now handoffs with the old loose
tree unavailable, encrypted playback and kernel isolation in each successor,
and the local HTML/frames/workers/WebRTC checks on the final image. Verify the
real fused Electron executable, not the native entrypoint wrapper. See
[Linux production qualification](ecs-linux-production-qualification-2026-10-22.md)
for the current evidence and open blockers.

Keep production entitlement restrictions unchanged unless a separate change is
explicitly reviewed and approved. Every new ECS pin must pass the runtime
provenance review (R2, revised December 4, 2026, in
[the ECS runtime security review](ecs-runtime-security-review-2026-10-23.md)):
matching digests, the same upstream Electron release, the same file set and
versions on every target, no added notices, and Electron's release notes read.
Missing security/native evidence blocks release absent an explicit recorded
owner waiver. A vendor email response is
not itself a release prerequisite. See [ECS native qualification](ecs-native-qualification.md)
for the isolated validation workflow, signing limitations and staging-only
updater boundary; its successful tests do not authorize publication.

When preparing `docs/press/release-notes/v<version>.md`, review the
[unreleased notes](press/release-notes/unreleased.md) and include only changes
present in the selected release commit. For the Linux setup-guide buttons,
also replace the troubleshooting doc's Upcoming release label with the
shipping version. Do not describe them as part of public v1.26.0.

This is a human-gated workflow with two supported interactive operator modes:

- `terminal` (default): run directly in a native macOS Terminal.app window.
- `agent`: Codex or Claude must use an interactive PTY and run the complete
  command outside its sandbox with the user's execution approval.

Background/non-interactive releases are forbidden. Agent mode is explicit so
no agent should spoof `TERM_PROGRAM` to bypass the operator check.

The surrounding orchestration environment may impose a stricter native-
Terminal-only rule even though `release.sh` supports agent mode. That happened
during v1.5.1: two agent-PTY launches were rejected, including one after the
user's explicit approval. Do not keep retrying. After the first policy
rejection, explain the constraint once, obtain approval to use native Terminal,
and launch the complete terminal-mode command there automatically. The user
must not be asked to copy, paste, or reconstruct the command. The release must
remain visible and interactive; this is not permission for a background
wrapper.

### Run the press gate ahead of time, and resume it

The press gate (`npm run release:verify:press`, which `release.sh` runs after
its own `npm ci`) keeps a ledger in the release worktree at
`output/release-gate/<commit>/`. A stage or acceptance scenario that passed
there is not run again while all of these still match: the commit (with a
clean tree), Node and npm, the installed dependency trees
(`node_modules/.package-lock.json` and the site's), the Electron binary, and
any `BLANC_*`/`ELECTRON_*`/`NODE_OPTIONS` test override. A pass also has to
be under 48 hours old, and its log or Cucumber message file has to match the
SHA-256 recorded with it. `release:security` always reruns, because it
checks today's advisory database. Spec:
`docs/superpowers/specs/2026-11-02-press-gate-ledger-design.md`.

Run it ahead of the release, after the prep PR and any What's New PR have
merged, in the private release worktree detached at `origin/main` that
`release.sh` will run in:

```sh
npm run release:prepare
```

It installs exactly as `release.sh` does (`ublock:distribution`, `npm ci`,
`npm ci --prefix site`), keeps the Mac awake, and runs every stage, carrying
on past a failure so one run collects every pass it can. It needs no
1Password, Sigstore, Terminal.app or TTY and publishes nothing, so an agent
may run it in the background; it is not a release. Nothing else may use the
Mac while acceptance runs (window focus). Run it again to retry only what
failed or never ran.

`npm run release:gate:status` prints what is recorded for the current
commit and what is still owed, running nothing. When it reports that
everything but `release:security` passed, start the release; the gate then
takes seconds, and both 1Password prompts come within a minute of each other.

- **Any commit on `main` after the gate ran voids it**, because the commit is
  part of the key. Hold merges to `main` from `release:prepare` until the
  release command starts.
- Use the same shell setup (the same `node`) for `release:prepare` and the
  release, or the key differs and everything reruns.
- Inside `release.sh` the gate stops at the first failing stage. Relaunching
  the same release command on the same commit runs only what is still owed,
  including after a Ctrl+C; inside acceptance that means only the scenarios
  that failed or never finished. Each attempt still gets the full in-run
  budget (Cucumber's retry and the one fresh-process rerun of 1–10 failures).
- The gate ends with a `Press gate evidence:` block listing every stage's
  pass (time, attempt, log digest), acceptance's count and attempts, every
  scenario that passed only after failing in an earlier run with that run's
  error, and the ledger's SHA-256. Quote it verbatim in the release incident,
  with any `Acceptance rerun passed` blocks. Keep the release worktree's
  `output/release-gate/` until the records PR merges.

### Resuming after a flaky packaged check

A packaged check between the macOS build and the tag push can fail for a
reason that is not a Blanc bug, such as a live website missing its favicon
once. Rerun just that check against the same `dist/` build first. If it passes
and shows no bug, do not rebuild and re-notarize: rerun the release with

```sh
BLANC_RELEASE_RESUME_FROM=<step> \
BLANC_RELEASE_RESUME_REASON='<the failure and its passing rerun>' \
<the same release command>
```

`<step>` is one of `fuses`, `blocker-payloads`, `compliance`, `first-run`,
`regressions`, `workspaces`, `favicons-primary`, `favicons-additional` or
`migration`. Every preflight still runs. The press gate, signing preflight and
build are skipped, as are the packaged checks before `<step>`. The script
refuses unless `dist/.release-build-stamp`, written after a successful build,
names this commit, version and Mac architecture set, and every file it lists
(each top-level artifact, plus each app's executable and `app.asar`) still has
its recorded SHA-256. Record the reason in the release incident. A failure in
the build or anything after the tag push is not resumable this way; the press
gate resumes through its own ledger (above). A real bug always means a fix and
a full release.

When every press-gate step has already passed on the release commit, but not
in one run (a flake stopped `release.sh` and the rest were run by hand), the
owner may waive the gate in writing:

```sh
BLANC_RELEASE_PRESS_WAIVER='<the commit, which run passed each step, and the owner approval>' \
<the same release command>
```

It skips `npm run release:verify:press` alone; the dependency installs, every
preflight, the build and every packaged check still run. Never use it without
that evidence for every step, and record the waiver in the release incident as
a waiver, not as a passed gate. It was a one-off stopgap for 1.46.0: with the
gate's ledger (above), relaunching the release resumes the gate instead, so a
waiver is only for passes the ledger did not record.

### Private Windows and Linux validation before release

When a platform feature needs affected-machine confirmation, build private
candidates without creating a tag, draft, or public updater entry:

```sh
gh workflow run release-windows-linux.yml \
  --repo bnfy/blanc \
  --ref <candidate-branch> \
  -f mode=validation \
  -f platform=all
```

The Windows runner applies the normal fail-closed signing, timestamp, fuse, and
artifact checks, then stores the installer, blockmap, signature record, and
`latest.yml` together as a private GitHub Actions artifact for three days.
The Linux runner applies the normal AppImage, fuse, and packaged-payload checks,
then stores the AppImage and `latest-linux.yml` in a separate private artifact
with the same retention. Linux has no OS-level publisher signature, so retain
the GitHub Actions run as the source-commit record for the candidate. Select
`platform=windows` or `platform=linux` when only one candidate is needed.
Validation mode cannot create or modify a GitHub Release or public updater
entry. Install the candidate on each affected machine and get the user's
explicit confirmation before merging, tagging, or starting the public release.
The public release path is separate: `scripts/release.sh` explicitly dispatches
the workflow with `mode=release`.

There are two distinct Windows checks. Installing the candidate EXE validates
the signature, installation, launch, persisted profile, and packaged feature
behavior. It does **not** validate the updater handoff. Do not count a direct
`installer.exe /S` launch over a running Blanc process as an updater test. A
handoff check must begin inside the old packaged Blanc, discover the exact
staged `latest.yml`, download the matching installer/blockmap, show the
downloaded-update prompt, and invoke **Restart Now**. If that harness is not
available, report the evidence gap rather than improvising or checking the box.
An owner can waive the gate only after being told the missing evidence and
risk; preserve the explicit approval in the release incident.

There is a third check that neither of those covers: **close the last visible
window, then relaunch.** Windows and Linux quit Blanc from `window-all-closed`,
which Electron withholds while any hidden `BrowserWindow` exists, and the
updater handoff cannot catch that class of bug because **Restart Now** calls
`app.quit()`, which closes hidden windows too. v1.16.0 shipped exactly that
defect (issue #368: the display-capture helper kept Blanc alive in Task Manager
after the window closed, and a relaunch deferred to the stuck instance) and
passed every gate above. On each affected-machine candidate, and again on the
updated build after the handoff: close the window with the X button or Alt+F4,
confirm no Blanc process remains (Task Manager, or `Get-Process Blanc`), then
relaunch from the shortcut and confirm a window appears. On Linux, close the
window and confirm the AppImage process exits before relaunching.
`npm run test:window-close-quit` covers the unpackaged app on Linux in CI and,
with `--simulate-platform=win32`, on a Mac; neither replaces the packaged check.

Before starting, unlock the 1Password desktop app and ensure `gh auth status`
succeeds in the selected operator environment. Do not fetch or paste either
secret and do not run a separate sign-in flow: `release.sh` owns both 1Password
boundaries. It first runs the exact proven preflight
`OP_BIOMETRIC_UNLOCK_ENABLED=true op signin`, then uses the same forced
desktop-app path for `op run`. In agent mode, a sandboxed CLI cannot reach
1Password's local IPC channel; launch the whole release outside the sandbox
instead of retrying setup. If `op` offers to add an account manually, cancel it:
that is never a valid release authentication step.

**GitHub authentication rule:** a sandboxed agent can falsely report the cached
`gh` token as invalid because it cannot access the macOS keyring. Retry
`gh auth status` outside the sandbox first. If CLI access is still unavailable,
use the connected GitHub app for repository/PR operations and verify whether
the existing Git credential can push. Do not ask the user to run `gh auth login`
unless the unsandboxed CLI check, GitHub app, and Git credential have all failed.

For the normal stable release from Terminal.app. Apple Silicon is the default
Mac build and Intel ships alongside it in every release; `release.sh` refuses a
single Mac architecture unless `BLANC_MAC_ARCH_WAIVER` gives a reason, which
the release incident must record:

```sh
cd "/Users/anthonyjloria/Projects/Blanc Browser"
BLANC_RELEASE_OPERATOR=terminal \
BLANC_COSIGN_IDENTITY='anthony@bnfy.me' \
BLANC_COSIGN_OIDC_ISSUER='https://github.com/login/oauth' \
BLANC_RELEASE_MODE=stable \
BLANC_RELEASE_RUNTIME=ecs \
BLANC_EVS_PYTHON="$HOME/.config/evs/venv/bin/python" \
EVS_CONFIG_FILE="$HOME/.config/evs/config.json" \
EVS_CACHE_FILE="$HOME/.config/evs/cache.json" \
BLANC_RELEASE_PLATFORMS=mac,windows,linux \
BLANC_MAC_ARCHES=arm64,x64 \
npm run release
```

For the same release directly from Codex or Claude, use the identical checkout
and release inputs but select agent mode:

```sh
cd "/Users/anthonyjloria/Projects/Blanc Browser"
BLANC_RELEASE_OPERATOR=agent \
BLANC_COSIGN_IDENTITY='anthony@bnfy.me' \
BLANC_COSIGN_OIDC_ISSUER='https://github.com/login/oauth' \
BLANC_RELEASE_MODE=stable \
BLANC_RELEASE_RUNTIME=ecs \
BLANC_EVS_PYTHON="$HOME/.config/evs/venv/bin/python" \
EVS_CONFIG_FILE="$HOME/.config/evs/config.json" \
EVS_CACHE_FILE="$HOME/.config/evs/cache.json" \
BLANC_RELEASE_PLATFORMS=mac,windows,linux \
BLANC_MAC_ARCHES=arm64,x64 \
npm run release
```

The agent must execute that whole command in a PTY outside its sandbox; in
Codex terms, request escalated/unsandboxed execution for `npm run release`.
Do not run only `op signin` outside the sandbox and then put the release back
inside it.

Keep the operator session available for these approvals:

1. **1Password / Apple notarization.** The prompt must name the actual selected
   operator: Terminal in terminal mode, or Codex/Claude in agent mode. If it
   names a different process or asks to add an account manually, stop.
2. **Sigstore / GitHub identity.** The release-scoped browser shim opens the
   fresh OIDC page in Safari and the callback targets
   `127.0.0.1:${BLANC_COSIGN_REDIRECT_PORT:-49197}`. Complete it immediately;
   do not reuse an old page and do not authorize it in Blanc. Override the port
   only if 49197 is already occupied.

During notarization, monitor only process names and elapsed time, for example:

```sh
ps -axo pid=,ppid=,etime=,comm=
```

Never inspect or paste the full `notarytool` command line. Apple's app-specific
password is passed in its argv by the notarization library. If it reaches a
terminal capture, agent tool result, or log, revoke it and replace the
`Apple Notarization` credential in 1Password before another release.

### If the release fails

- **Before the source tag/draft exists:** fix the failure, verify that neither
  the local/remote tag nor GitHub release exists, and restart the same version
  from the native Terminal command.
- **After the source tag or draft exists:** do not rerun `npm run release`, do
  not delete the tag, and do not overwrite native installers. The draft and tag
  are evidence for that immutable attempt.
- If only the final Sigstore step failed, confirm the native GitHub Actions run
  is green, download the draft into a fresh temporary directory, validate the
  native asset set, regenerate the SBOM and `SHA256SUMS`, create a **fresh**
  Safari/IPv4 Sigstore authorization, verify the bundle against the pinned
  identity and issuer, validate the complete manifest, upload only the three
  derived finalization assets, publish the already-verified draft, and run the
  logged-out download smoke. These are the same ordered operations at the end
  of `scripts/release.sh`; preserve that order and fail closed.
- Never use the complete-manifest validator between checksum creation and
  Sigstore signing: once `SHA256SUMS` exists it correctly requires
  `SHA256SUMS.sigstore.json`. At that intermediate point use
  `shasum -a 256 -c SHA256SUMS`; run the complete validator after the bundle is
  created.

After publication, regenerate and commit `site/src/data/releases.json`, advance
the public and migration baselines, run `npm run site:build`, push, then run
`npm run site:deploy` from the clean checkout at `origin/main`. That script must
keep its explicit `--branch=main`: a detached release worktree otherwise deploys
to a `HEAD` preview without updating the live site (`blanc.day`). Confirm `wrangler pages
deployment list --project-name=blancbrowser` reports the expected source SHA as
`Environment: Production` and `Branch: main`, then verify the canonical
changelog and homepage version, not only a Cloudflare preview URL. The v1.4.0 incident and recovery are recorded
in `docs/release-incidents/2026-08-15-v1.4.0.md`; the v1.5.1 blocker/updater,
operator-mode, waiver, and production-deploy lessons are recorded in
`docs/release-incidents/2026-08-17-v1.5.1.md`.

After the deploy, draft the release post for r/blancbrowser, Blanc's own
subreddit, in the format of the v1.36.0 post in
`docs/reddit-community/r-blancbrowser-setup.md`, and check every claim against
the new release with `docs/marketing-claims.md`. The owner approves the exact
text and posts it with the Release flair. It's the only post that goes out as
part of a release.

## 1. Verify the files

From the directory containing the release assets:

```sh
shasum -a 256 -c SHA256SUMS
```

On Windows PowerShell, compare the value from
`Get-FileHash -Algorithm SHA256 <installer>` with the corresponding line in
`SHA256SUMS`.

A checksum detects a damaged or substituted file relative to the manifest. It
does not authenticate a manifest downloaded from the same compromised source.

## 2. Authenticate the manifest

Blanc's release gate requires an exact Sigstore certificate identity and OIDC
issuer, then verifies the generated bundle before a draft can be published:

```sh
cosign verify-blob \
  --bundle SHA256SUMS.sigstore.json \
  --certificate-identity '<published signing identity>' \
  --certificate-oidc-issuer '<published OIDC issuer>' \
  SHA256SUMS
```

The expected identity and issuer must be published in the release notes and on
an independently served Blanc security page before this becomes a useful
public authentication step. Until that operational step is complete, treat
the Sigstore bundle as release evidence rather than an independently pinned
trust anchor. Never copy the expected identity from the bundle being checked.

## 3. Check the platform signature

- **macOS:** after mounting the DMG, run
  `spctl --assess --type execute --verbose /Volumes/Blanc/Blanc.app` and
  `codesign --verify --deep --strict --verbose=2 /Volumes/Blanc/Blanc.app`.
  Gatekeeper should accept the app and report Blanc's Developer ID signature.
- **Windows:** open the installer's Properties → Digital Signatures, or run
  `Get-AuthenticodeSignature .\Blanc-Setup-<version>.exe`. Status must be
  `Valid`, the publisher must match the publisher named on the release, and a
  timestamp certificate must be present.
- **Linux:** AppImage has no platform-equivalent publisher signature. Verify
  its SHA-256 digest and the authenticated manifest.

The exact-tag `.github/workflows/prerelease-smoke.yml` dispatch also downloads
each public macOS DMG on a native hosted runner (Apple Silicon on `macos-15`,
Intel on `macos-15-intel`), checks its manifest digest, mounts it read-only,
runs strict deep `codesign`, pins the Developer ID team and leaf-certificate
fingerprint, validates the stapled application ticket, confirms the executable's
architecture, and checks that the app stays running after a native launch.
This independent hosted check complements rather than replaces the local
Gatekeeper assessment above.

GitHub build-provenance attestations cover native CI artifacts as a second
source of build evidence. They complement, rather than replace, platform
signatures and the signed complete release manifest.
