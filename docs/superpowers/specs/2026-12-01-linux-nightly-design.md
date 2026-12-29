# Blanc Beta for Linux in the desktop nightly: design

**Date:** 2026-12-01
**Status:** approved by the owner on 2026-12-01 (decisions 1 and 2 taken the same day); built on
`chromium/next` (`049c8d494`), and its first rehearsal, night `20261201-1335`, passed the same day
(Windows 922 and Linux 923/924; `docs/chromium-beta-release.md`, "Rehearsing"). The first real
night with Linux is December 2, 2026 at 04:00.
**Background:** the Windows nightly ([2026-11-21 design](2026-11-21-windows-nightly-design.md),
plan `docs/superpowers/plans/2026-11-21-windows-nightly.md`), whose design already said Linux would
join "by adding a platform entry"; the Linux lane (`docs/superpowers/specs/2026-11-21-linux-fork-design.md`,
plans L0–L3) and its release tool `chromium/release/linux-release.mjs`; the shared build claims
(`chromium/release/build-claims.mjs`, `build-reservations.json`).

## Why

Windows betas start each morning from a night that already built and tested them: preparing
Windows 919 took minutes. Linux betas are still prepared by hand: `~/linux-beta-build.sh N` on the
server for B-1 and B, packaging, `ship-candidate.sh` for each of four tarballs, then the release
stages. The full Linux suite runs only when someone starts it, so a change on `chromium/next` that
breaks Linux is found when a Linux beta is being prepared (as on December 1, when Linux stayed at
918 while Mac beta.14 and Windows 919 shipped from `624dee881`). The owner wants Linux "part of the
nightlies runbook" (December 1, 2026): ready to release each morning, like Windows.

## Owner decisions

Carried over from the Windows nightly (2026-11-21): the night leaves a candidate the release uses as
it is; the Mac Studio drives the night and the build server never holds a GitHub credential; build
numbers are set at build time and claimed at release; Linux joins the same job, not a new one.

New (2026-12-01):

1. **One desktop night, interleaved.** Windows builds on the server, uploads and starts its hosted
   checks; while they run, the server builds Linux, which then uploads and starts its own checks.
   Each platform is judged and recorded on its own.
2. **Numbers may be skipped rather than reused.** A night never reuses a number an unreleased
   passing night of either platform holds, so the draft can be the only copy of Linux's tarballs.
   When a passing night is never released (a newer one is), its numbers are skipped for good.
   Public numbers already skip (Linux 912, 915, 918).

## Goals

- Each night with new source, from one commit of `chromium/next`, everything a Linux release
  needs: `BlancLinuxBeta` and `BlancLinuxArm64Beta` at the proof build **B-1** and at the public
  build **B**, packaged (`.deb` and `.rpm` inside each tarball), plus both prototypes
  (`BlancLinuxPrototype`, `BlancLinuxArm64Prototype`) for the suite.
- All four beta tarballs and both prototype tarballs on the `fork-linux-candidate` draft.
- Hosted checks: the full suite (`check=candidate`, `suite=f0`) on the x64 and the arm64 prototype,
  with their X11 and Wayland launch checks; the `beta-install` check (Ubuntu, Debian, Fedora) for
  each of the four beta tarballs. One rerun of unexpected suite failures, per architecture.
- A record per night: commit, B-1 and B, every candidate's id and tarball SHA-256, run ids, the
  judged suites, pass or fail. `LAST-PASS` names the newest passing Linux night.
- `linux-beta-prep.mjs`: on the MacBook Pro, turns the last passing Linux night into a
  `linux-release.json` work folder, claiming B-1 and B first; `linux-release.mjs` then runs its
  stages unchanged from `preflight`.
- A rehearsal that runs the whole Linux night against a rehearsal draft and rehearsal records
  without touching the real draft, `LAST-PASS`, `CURRENT` or the reservations.
- The runbook's "Windows nightly" section becomes one "Desktop nightly" section for both platforms.

## Non-goals

- Changing any `linux-release.mjs` stage. Signing (the owner's RPM signature and repository key),
  the staging update proof, the VM hand check, Sigstore and publishing stay as they are.
- The update proof at night: it needs the owner-signed repository tree, so it stays in the
  release's `update-proof` stage.
- The 2x layout comparison (`check=suite`), which needs an owner-signed `.deb`; the native checks
  (`native_checks`), which serve the row tracker. Either can be added to a night later.
- Changing what a Windows night builds, checks or records, beyond the order its steps run in.
- A nightly for Android or Windows on Arm; publishing anything at night.

## Anti-goals (a failure even if it works)

- A Linux failure (build, upload, check) that changes a Windows night's result, or the reverse.
- A night that deletes or replaces a beta tarball a prepared Linux release still needs.
- A release whose B-1 and B come from different commits, or whose evidence is from another
  candidate than the one it ships.
- A night that runs a cold build, or a guard plan over the night cap (3000 actions).
- A rehearsal that touches the real `fork-linux-candidate`, real `LAST-PASS` or the reservations.
- Copies of every night's 3.4 GB of tarballs piling up on the Mac Studio or the server.

## Approaches considered

**How Linux shares the night with Windows.**
- **A. One night, interleaved (chosen by the owner).** The server is idle while Windows's hosted
  suite runs (on December 1: server work 09:00–09:14 UTC, suite 09:14–11:57). Linux's server work
  fits in that gap, and its hosted checks run beside Windows's. The night ends about when Windows
  alone does, or up to an hour later. Cost: `desktop-nightly.mjs` splits each platform into a
  *start* half (server work, upload, dispatch) and a *finish* half (wait, rerun, judge, record),
  and Windows's rerun starts after Linux's server work rather than right after its suite.
- B. One platform after the other in the same launcher: simplest, but Linux's server work would
  start around 07:00 local and hold the checkout lock into the morning.
- C. A separate Linux schedule: the two would keep finding the checkout locked and skip.

**What Linux builds at night.** Only B (and build B-1 at prep time) was rejected: prep runs on the
MacBook Pro and must not drive server builds. All four betas cost little: a beta whose only change
is its build number rebuilt and packaged in about 8 minutes per architecture on November 29.

**How the night guards the Linux draft.** (My call.) The Linux draft has per-architecture lock
assets (`blanc-linux-<arch>-candidate.lock`, taken by `ship-candidate.sh` and the signing command)
but no hold like Windows's `draft-hold.json`. Rather than a second mechanism, `draft-hold.mjs`
learns the Linux drafts: on `fork-linux-candidate` (and `fork-linux-candidate-rehearsal`) a hold is
**both** lock assets, each holding JSON that names the hold's owner token, taken in a fixed order
(x64, then arm64; if arm64 fails, x64 is let go). `ship-candidate.sh` and the signing command
already refuse while those assets exist, so they need no change; `status`, `release` and `break`
work for both drafts. A lock asset whose content isn't the hold's JSON (a person's ship or sign
command, which writes plain text) counts as held: the night skips, it never fails or deletes it.

Unlike Windows, the Linux night holds the draft **only while it writes** (uploading tarballs, the
rerun lists, cleanup), not while its hosted runs go on. Its runs read their tarballs by SHA-256 and
under names only the night writes, so a person's ship or sign command between those writes can't
disturb them, and the night doesn't block hand work for the three hours its checks take.

## Design

### The night, in order

`desktop-nightly.mjs` keeps one night lock, one worktree and one launcher. For each platform in
`PLATFORMS = [windows, linux]` it runs `start`, then for each it runs `finish`:

1. **Windows start:** exactly today's steps up to and including the three dispatches.
2. **Linux start:**
   1. Skip on positive evidence only, recorded as `skipped` with a reason: the Linux draft is held;
      a Mac release is prepared; the server checkout is locked or a Siso build is running (checked
      again now, since Windows's server work just ended); the commit equals the last passing Linux
      night's. A probe that fails is a failed Linux night, never a skip.
   2. Number (owner decision 2): B-1 = one above every Linux ledger build, every claim in the
      shared sequence, the number Windows took this night (if any), and every build the current
      Windows and Linux `LAST-PASS` nights name; B = B-1 + 1. Numbers of failed nights are reused.
      So on a night where both build, Windows takes N and Linux N+1 (proof) and N+2 (public). (My
      call on the order: Windows releases are quicker and usually go first, and a claim at a
      higher number blocks a lower one claimed later.)

      Windows numbering changes in one way to match: `nextWindowsBuild` also counts the builds the
      Linux `LAST-PASS` night names, so a Windows night never takes a number an unreleased Linux
      night holds. It still reuses its own `LAST-PASS` number, since Windows keeps that night's
      zip and prep re-uploads it.
   3. Server work: `nightly-bootstrap.sh` gains a platform argument (`windows`|`linux`) and runs
      `nightly-build.mjs` for that platform under the checkout lock (below).
   4. Copy the six tarballs to the night folder on the Mac Studio and check each SHA-256 against
      the server's `package.json` and its `candidate.json` (tree commit, channel, arch, build,
      version, id). Take the Linux draft's hold, upload them, let go of the hold, then delete the
      local copies.
   5. Dispatch, all pinned to the night's commit and draft: the suite on the x64 and the arm64
      prototype, and `beta-install` for each of the four betas (six runs).
3. **Windows finish:** today's wait, rerun, judge, record, `LAST-PASS`, cleanup and hold release.
4. **Linux finish:** wait for all six; for each architecture whose suite fails only on cases not
   listed as known, rerun those cases once (`case_list_asset=nightly-rerun-<arch>.json`, uploaded
   under a short hold); judge; record; on a pass move `LAST-PASS`; clean up under a short hold. Every
   run it started must have ended before cleanup (a run whose cancel is refused stops cleanup and is
   noted in the record).

An exception in one platform's start or finish is recorded as that platform's failed night; the
other platform carries on. A platform that skipped or failed in `start` has nothing to finish.

### Server work for Linux (`nightly-build.mjs`)

The script gets a platform table. For Linux, under the lock the bootstrap holds, it runs from the
same server clone as the Windows night, `~/blanc-desktop`, checked out at the night's commit, so
`treeCommit` in every package is the night's commit. `~/blanc-linux` stays the Linux session's clone
for hand builds and the night never touches it (the server README says which clone is whose).
(My call.)

- Apply the desktop lane exactly as the Windows path does (the same checks: pin unchanged, applied
  tree equals pin plus map, clean status). When Windows built the same commit minutes earlier this
  is a no-op.
- Check the arm64 sysroot `.stamp`; no toolchain mount (Windows only).
- Prototypes: each `args.gn` must equal the committed `chromium/linux/args/prototype-<arch>.gn` and
  the guard's recorded environment; `gn gen`; guard `--check` and `--build` with the night flags
  (`--allow-large-build --max-actions=3000 --reject-buildflags`); package.
- Betas, per architecture, in order B-1 then B: write `args.gn` from the committed
  `beta-<arch>.gn` with `betaArgsFor` (only the two version lines differ, checked with
  `beta-args.mjs`'s `argsDrift`); `gn gen`; if the guard names only `argsSha256`, record the
  environment and check again; build; package into the night's folder. Any other guard refusal
  stops the night with the guard's reason, as on Windows.
- `package-candidate.mjs` takes the checkout lock itself today; it learns to accept the night's
  lock through `BLANC_CHECKOUT_LOCK_OWNER`, as `build.mjs` does.
- Evidence goes to `~/blanc-evidence/linux/nightly-<stamp>/{prototype-x64,prototype-arm64,
  beta-<B-1>-x64,…}`. A stop puts the beta `args.gn` back as it found it (the Windows undo rule).
- It prints one JSON line with the six package records.

### The Linux candidate workflow

`chromium-linux-candidate.yml` gets the inputs the Windows workflow has for nights:

- The existing `sourceCommit` input (today only `beta-install` reads it) also serves the
  `candidate` job: when set, the candidate's `treeCommit` must equal it and the harness runs from
  that commit, after checking it is on `chromium/next`, as Windows's `source_commit` does.
- `nightly`: passes `--nightly=RUN_ID` to the suite so the report names this run and candidate.
- `case_list_asset` (`nightly-rerun-x64.json` or `nightly-rerun-arm64.json` only): runs exactly
  that list instead of the full suite; not with `only`.
- `asset` (`candidate` or `nightly-prototype`): the night's prototypes get their own names,
  `blanc-linux-<arch>-nightly-prototype.tar.gz`, so the night never replaces the
  `blanc-linux-<arch>-candidate.tar.gz` that hand work and the row tracker's dispatches use. (My
  call, as Windows did with `blanc-windows-prototype.zip`.)
- `draft_tag` (`fork-linux-candidate` or `fork-linux-candidate-rehearsal` only), used by the
  `candidate` and `install` jobs.

The workflow has 11 inputs; GitHub allows 25.

The Linux runner today accepts only the candidate the tracker names, or a development subset
given with `--only` (`chromium/tests/runner.mjs`). So the Linux `run-suite.mjs` gets the Windows
runner's nightly treatment: it takes `nightlySuiteArguments` (`--nightly=RUN_ID`, `--case-list=FILE`),
and for a nightly it points `tracker.currentCandidates.linux` at the candidate under test for that
run only (a Linux entry in the shape `matchesLinuxCandidate` reads, labelled "nightly run N; not a
tracker baseline"), puts the tracker back afterwards whatever happened, and stamps the report with
its run id (`stampNightly`). The 2x layout rerun stays off for nightlies.

### Judging a Linux night

(My call on keeping `beta-install` at night: the release's `build-check` stage still runs its own,
unchanged, so the night's four runs are an early warning that a release would fail there, not
evidence the release reuses. They are cheap hosted jobs, and without them a "passing" night could
still fail the release's first check.)

A Linux night passes when, for **both** architectures: the suite run succeeded, its X11 and
Wayland launch checks passed, the report is this night's (run id, candidate id, platform `linux`,
arch, harness commit), it covers the whole inventory (Linux exclusions from
`linux-fork-exclusions.mjs`), and every failure is known or passed its one rerun; and every
`beta-install` run passed with smoke evidence from Ubuntu, Debian and Fedora whose version, arch,
package file and SHA-256 match the candidate, checked with the same rules as `linux-release.mjs`'s
`build-check`. `judgeWindowsNight`'s identity and coverage helpers become shared, taking the
platform and its exclusions.

Known failures live in `chromium/release/daily/linux-known-failures.json` (same shape as
Windows's, with an optional `arches` list per case). It starts with only cases the current Linux
triage lists as open and not intermittent, each with its reason and evidence; intermittent cases
get the rerun instead. (My call; the December 1 full Linux suite on today's prototypes is the
starting evidence.)

### Records

`~/Projects/Blanc/records/nightly/linux/<stamp>/result.json` (`platform: "linux"`, `stamp`,
`status`, `reason`, `sourceCommit`, `proofBuild`, `build`, `version`, run ids, checks, the two
judged suites, and per build and arch the candidate `id`, `tarSha256`, `treeCommit`, `version`,
`asset`), and `LAST-PASS` beside it. The night lock stays where it is
(`records/nightly/windows/RUNNING/`) because it guards the whole night. The launcher's
`--records DIR` keeps meaning the Windows records; a new `--linux-records DIR` names Linux's. A
night given a non-default `--records` or `--draft` without also `--linux-records` and
`--linux-draft` refuses to start, so a rehearsal can't reach the real Linux records or draft.

No tarballs are kept on the Mac Studio: beta tarballs have one name per build on the draft, and no
night reuses a number the Linux `LAST-PASS` night holds (owner decision 2), so the draft is the
kept copy. The server keeps the passing night's evidence
folder and removes it when a newer night passes; a failed or skipped night's server evidence goes
at once.

### Draft cleanup

A night uploads six tarballs (about 3.4 GB). After a night is recorded it deletes, under its hold:
the beta tarballs it uploaded if the night failed; and, when it passed, the beta tarballs of the
previous passing night. It never deletes a beta tarball whose build is in the Linux ledger or
claimed in `build-reservations.json` at `origin/chromium/next` (read at cleanup time), so a release
prepared from an older night keeps its files. A night never replaces a beta tarball that the
Linux `LAST-PASS` night names, or that a claim or the ledger names; it replaces any other existing
one of its own names (left by an earlier failed night whose cleanup didn't finish). The nightly
prototype tarballs keep fixed names and are replaced every night, as Windows's prototype zip is.

### Releasing Linux from a night: `linux-beta-prep.mjs`

On the MacBook Pro: `node chromium/release/daily/linux-beta-prep.mjs [--records DIR] [--nights ~/DIR]
[--draft TAG]`.

1. Read the Mac Studio's Linux `LAST-PASS` night over SSH; check it passed, names a commit, has
   B-1 = B-1 and both versions, and four beta candidates whose `treeCommit` is the night's commit.
2. Check the draft holds each of the four tarballs with GitHub's digest equal to the night's
   `tarSha256`; stop if not (nothing is re-uploaded: the night is the only uploader).
3. Claim B-1 (`purpose: proof`) then B (`purpose: release`) for Linux and the night's commit with
   `claimExact`, which stops if a higher number was claimed since (release Linux from its newest
   passing night, and before a Windows night numbered above it). If the same night's Windows build N is unclaimed and below, say that releasing
   Linux first means that Windows night can't be released (the next Windows night takes a higher
   number). A rehearsal claims nothing.
4. Write `~/Projects/Blanc/records/linux-release/<version>/linux-release.json` (schema 1, the
   record `validateLinuxRelease` accepts, with `candidates` and `proofCandidates` pinned from the
   night, `previousBuild` = the last released Linux build in the ledger), a draft
   `release-notes.md` listing the commits since the last Linux release, owner-only permissions,
   checked through `linux-release.mjs`'s own loader (exported for this) in a staging folder, moved into place, then
   `CURRENT` pointed at it. An existing folder for that version stops prep.

Prep takes no hold: the release reads only its own build-numbered tarballs, and cleanup never
deletes claimed builds.

### Launcher, installer and runbook

- `install-desktop-nightly.sh` creates `records/nightly/linux` too and passes nothing new by
  default; its entry script forwards `--linux-records` and `--linux-draft`.
- `draft-hold.mjs`: the Linux drafts and the two-asset hold, `status`/`release`/`break` for them;
  `break --records` clears the shared night lock as now.
- `docs/chromium-beta-release.md`: "Windows nightly (2026-11-21)" becomes "Desktop nightly
  (Windows 2026-11-21, Linux 2026-12-01)": the interleaved night, reading a Linux night, releasing
  Linux from a night (prep, rewrite notes, the eleven stages), the number order, cleanup, holds and
  rehearsal for both platforms. CLAUDE.md and AGENTS.md get the matching lines through the usual
  "update memory" PR to `main` later, not in this work.

### Tests

Unit tests beside the existing ones (`chromium/release/daily-desktop-nightly.test.mjs` and new
Linux files), all with fake I/O: start/finish ordering and isolation (a Linux throw leaves Windows's
record intact and vice versa); Linux numbering against claims and Windows's number; skip reasons;
the server phase's arg checks, undo and guard handling; judging (identity, coverage, known
failures per arch, rerun list); cleanup never deleting claimed or ledger builds; the rehearsal
refusal; prep's night checks, claim order and work-folder validity; the two-asset hold. The fork
unit suite (`node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs
chromium/release/*.test.mjs`) passes before each push.

### Done when

A rehearsal night (`desktop-nightly.sh --records DIR --linux-records DIR2 --draft
fork-windows-candidate-rehearsal --linux-draft fork-linux-candidate-rehearsal --reservations-ref
REF`) builds and checks Linux end to end on the real server and hosted runners, without touching the
real drafts, `LAST-PASS` or reservations; `linux-beta-prep.mjs` with rehearsal arguments prepares a
work folder from it; and the runbook says how to release Linux from a night. The work is pushed to
`chromium/next` by merge.

## Left to the builder

Function and file names; how `start`/`finish` share state; exact JSON field names beyond those
above; the rehearsal drafts' creation (as unpublished drafts, like Windows's); message wording.
The rehearsal must not run between 03:30 and 08:30 local time or while another session holds the
checkout lock; it uses the shared server like any build.
