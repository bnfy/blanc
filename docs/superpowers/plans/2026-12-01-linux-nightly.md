# Blanc Beta for Linux in the desktop nightly: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Mac Studio's 04:00 desktop night also builds, uploads and checks Blanc Beta for Linux (both prototypes, B-1 and B for x64 and arm64), and `linux-beta-prep.mjs` starts a Linux release from the last passing Linux night.

**Architecture:** Each platform's night becomes a generator that yields once, after its dispatches; `runNights` advances Windows to its yield, then Linux to its yield, then finishes each, so Linux's server work runs while Windows's hosted suite does. Linux gets its own rules module, server script, draft hold (the two per-architecture lock assets), records folder and prep script; the Linux candidate workflow and `run-suite.mjs` learn the nightly inputs Windows already has.

**Tech Stack:** Node 22 ES modules with `node:test`, bash over SSH, GitHub Actions (`gh`), the fork's build guard.

**Spec:** `docs/superpowers/specs/2026-12-01-linux-nightly-design.md` (approved 2026-12-01).

## Global Constraints

- All work on `chromium/next` (this branch is `claude/linux-nightly` from it); push by merge, never rebase or force-push. No Electron app files change.
- Build only through `chromium/tools/build.mjs` with the night flags `--allow-large-build --max-actions=3000 --reject-buildflags` (`GUARD_FLAGS`), under `~/chromium-desktop/.blanc-checkout.lock` held by the bootstrap's token.
- The build server holds no GitHub credential; the Mac Studio reaches it as `blanc@blanc-android-build` with `~/.ssh/id_ed25519_blanc_android`. The server's address never enters the repository.
- Linux night runs from the server clone `~/blanc-desktop`; it never touches `~/blanc-linux`.
- Numbers (owner decision 2): B-1 = 1 + max(Linux ledger, all claims, Windows's number this night, builds named by the Windows and Linux `LAST-PASS` nights); B = B-1 + 1. Windows also counts the Linux `LAST-PASS` builds.
- Nightly prototype asset names: `blanc-linux-x64-nightly-prototype.tar.gz`, `blanc-linux-arm64-nightly-prototype.tar.gz`; rerun lists `nightly-rerun-x64.json`, `nightly-rerun-arm64.json`; beta tarballs keep `ASSET_NAME(arch, 'beta', build)`.
- Linux drafts: `fork-linux-candidate`, `fork-linux-candidate-rehearsal` only. Hold = both `blanc-linux-x64-candidate.lock` and `blanc-linux-arm64-candidate.lock`, each JSON `{kind, owner, startedAt, note}`; a lock asset that isn't that JSON counts as held by someone else.
- Records: `~/Projects/Blanc/records/nightly/linux/<stamp>/result.json` and `LAST-PASS`; the night lock stays `records/nightly/windows/RUNNING/`.
- A non-default `--records` or `--draft` without both `--linux-records` and `--linux-draft` refuses before anything runs.
- Failure reasons and skip messages are fixed text, never values from reports or command output (the Windows rule).
- No commit message or file names an AI model.
- Fork unit suite before every push: `node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs chromium/release/*.test.mjs`.

## Review Focus

- A Linux exception (server stop, upload failure, judge throw) must leave the Windows night's record and hold handling exactly as today. Test in Task 5.
- An existing beta tarball on the draft with the night's name: replaced only when its build is unclaimed, not in the ledger and not named by Linux `LAST-PASS`; otherwise the night fails before uploading. Test in Task 5.
- Cleanup after a pass must not delete the new night's own tarballs, nor any claimed or ledger build. Test in Task 5.
- A person's plain-text lock asset on the Linux draft: the night skips, never deletes it, and `break` refuses it. Test in Task 2.
- A rehearsal invocation missing `--linux-records` or `--linux-draft` refuses before taking the night lock's work. Test in Task 5.

---

### Task 1: Linux night rules and the shared judge

**Files:**
- Modify: `chromium/release/daily/desktop-nightly-rules.mjs` (export `identityProblem`/`coverageProblem` taking `{platform, arch?, exclusions}`; `nextWindowsBuild(ledger, reservations, extraBuilds = [])`)
- Create: `chromium/release/daily/linux-nightly-rules.mjs`
- Create: `chromium/release/daily/linux-known-failures.json` (`{"note": "...", "cases": []}`, same note style as Windows's; each case may carry `"arches": ["x64"|"arm64"]`)
- Test: `chromium/release/daily-linux-nightly.test.mjs`; extend `chromium/release/daily-desktop-nightly.test.mjs`

**Interfaces:**
- Produces: `nextLinuxBuilds({ledger, reservations, taken = [], lastPassBuilds = []}) -> {proofBuild, build}`; `knownFor(known, arch) -> {cases}`; `LINUX_NIGHT_CHECKS` (`['suiteX64', 'suiteArm64', 'install']`); `judgeLinuxNight({checks, suites: {x64, arm64}, reruns: {x64?, arm64?}, known, inventory, expect: {sourceCommit, prototypeIds: {x64, arm64}, runIds: {x64: {suite, rerun?}, arm64: {...}}, rerunCases: {x64?, arm64?}}}) -> {status, reason?, arches: {x64: verdict, arm64: verdict}}`; `nightlyPrototypeAsset(arch)`; `rerunAsset(arch)`.
- Windows behavior unchanged except `nextWindowsBuild`'s third argument.

- [ ] **Step 1: Write failing tests** in `daily-linux-nightly.test.mjs`:
  - `nextLinuxBuilds` with ledger `[{build: 918}]`, claims up to 919, `taken: [920]` → `{proofBuild: 921, build: 922}`; with `lastPassBuilds: [923, 924]` → `{925, 926}`; with nothing taken → `{920, 921}`.
  - `nextWindowsBuild({builds:[{build:916}]}, claims to 919, [921, 922])` → 923.
  - `judgeLinuxNight` passes a full matching report pair (built like Windows's `fullReport`, with `platform: 'linux'`, `arch`, exclusions from `linuxForkExclusions`); fails with `'x64: the report is not for this architecture'` when x64's report says `arch: 'arm64'`; fails `'a release-path check did not pass'` when `checks.install` is false; a case known only for `arches: ['arm64']` failing on x64 is unknown on x64.
  - A rerun on one architecture only is judged with that architecture's run ids and requested cases (reuse the Windows rerun rules).
- [ ] **Step 2: Run** `node --test chromium/release/daily-linux-nightly.test.mjs chromium/release/daily-desktop-nightly.test.mjs` — expect the new cases to FAIL (missing exports).
- [ ] **Step 3: Implement.** Refactor `identityProblem`/`coverageProblem` to take the platform, optional arch (checked against `report.arch`) and the exclusions map; `judgeWindowsNight` passes `{platform: 'windows', exclusions: windowsForkExclusions}` and its fixed reasons stay word for word. `judgeLinuxNight` judges each architecture with the same helpers and `judgeSuite(suite, knownFor(known, arch), rerun)`, prefixing a failing architecture's reason with `x64: ` / `arm64: `; it passes only if both do and every `LINUX_NIGHT_CHECKS` is `true`.
- [ ] **Step 4: Run** both test files — PASS, and the whole existing Windows file still passes.
- [ ] **Step 5: Commit** `Linux nightly: rules for build numbers and judging a Linux night`.

### Task 2: The Linux draft hold

**Files:**
- Modify: `chromium/windows/draft-hold.mjs` (export `gh`, `tempFile`; no behavior change)
- Create: `chromium/linux/draft-hold.mjs`
- Test: `chromium/tools/linux-draft-hold.test.mjs`

**Interfaces:**
- Consumes: `assertDraft`, `gh`, `tempFile`, `newOwner`, `REPO`, `studioNightAlive`, `clearStudioNightLock` from `windows/draft-hold.mjs`.
- Produces: `LINUX_DRAFTS`, `LOCK_ASSETS` (x64 first), `readLinuxHold(io, draft) -> null | {owners: {x64, arm64}, foreign: boolean, assets}` (`foreign` when any lock asset isn't hold JSON or the two owners differ); `acquireLinuxHold(io, kind, note, draft, owner = newOwner()) -> {owner}` (upload x64, then arm64; if arm64 is refused, delete its own x64 lock by URL and throw); `releaseLinuxHold(io, owner, draft) -> boolean` (deletes only locks naming `owner`); `uploadUnderLinuxHold(io, owner, file, name, draft)` (names: the two nightly prototypes, the two rerun lists, any `ASSET_NAME(arch, 'beta', n)`; `--clobber`); `deleteUnderLinuxHold(io, owner, name, draft)` (same names); `breakLinuxHold(io, {nightAlive, clearNightLock}, draft)` (refuses a `foreign` hold and a live night's). CLI: `status | release OWNER | break --confirm [--records ~/DIR]`, `--draft TAG`.

- [ ] **Step 1: Write failing tests** with a fake `gh` (the Windows test's style): take/release round trip leaves no lock assets; arm64 already held → x64 lock removed, throws; a plain-text lock (`Writing the x64 candidate`) → `readLinuxHold(...).foreign === true`, `acquireLinuxHold` throws, `breakLinuxHold` throws `'A lock a person's command holds stays; it is not the night's.'` and deletes nothing; `uploadUnderLinuxHold` refuses `blanc-linux-x64-candidate.tar.gz` and accepts `blanc-linux-beta-x64-921-candidate.tar.gz`; an unknown draft tag is refused.
- [ ] **Step 2: Run** `node --test chromium/tools/linux-draft-hold.test.mjs` — FAIL.
- [ ] **Step 3: Implement** `chromium/linux/draft-hold.mjs` as specified; every failure message fixed text.
- [ ] **Step 4: Run** it and `node --test chromium/release/daily-desktop-nightly.test.mjs` — PASS.
- [ ] **Step 5: Commit** `Linux nightly: a hold on the Linux candidate draft`.

### Task 3: The Linux server phase

**Files:**
- Modify: `chromium/windows/server/nightly-build.mjs` (extract the apply section into exported `applyDesktopLane({io, paths, undo}) -> current source map`; Windows calls it unchanged)
- Create: `chromium/linux/server/nightly-build.mjs`
- Modify: `chromium/windows/server/nightly-bootstrap.sh` (optional 4th argument `windows|linux`, default `windows`; `linux` runs `chromium/linux/server/nightly-build.mjs COMMIT BUILD STAMP`)
- Modify: `chromium/linux/package-candidate.mjs` (`acquireCheckoutLock(src, fs.mkdirSync, process.env.BLANC_CHECKOUT_LOCK_OWNER)`)
- Modify: `chromium/linux/server/README.md` (nights use `~/blanc-desktop`; `~/blanc-linux` stays for hand builds)
- Test: `chromium/tools/linux-nightly-build.test.mjs`

**Interfaces:**
- Consumes: `applyDesktopLane`, `GUARD_FLAGS`, `guardReason`, `guardNamesOnlyArgs` (Windows); `betaArgsFor`, `argsDrift` from `chromium/release/beta-args.mjs`.
- Produces: `runLinuxNightBuild({commit, build, stamp, io, paths, token}) -> {status: 'built'|'stopped', phase: 'build', reason?, prototype?: {x64, arm64}, beta?: {proof: {x64, arm64}, release: {x64, arm64}}}` where each entry is the package's `package.json` record (`id`, `tarSha256`, `tar`, `treeCommit`, `version`, `build?`, `packages`); `build` is B (B-1 = build - 1). `defaultLinuxPaths(stamp)` with evidence `~/blanc-evidence/linux/nightly-<stamp>/{prototype-x64,prototype-arm64,beta-<n>-<arch>}`.
- Order: lane apply; arm64 sysroot `.stamp` present and non-empty; for each prototype (`BlancLinuxPrototype`, `BlancLinuxArm64Prototype`): `args.gn` equals `chromium/linux/args/prototype-<arch>.gn` byte for byte and its recorded `argsSha256`, `gn gen`, guard `--check`, `--build`, package; for each arch, for n in [B-1, B]: write `betaArgsFor(committed, {build: n})` (drift vs. current must be empty per `beta-args.mjs` `argsDrift`), `gn gen`, check (record the environment only when the refusal names only `argsSha256`), build, package. A stop restores each beta `args.gn` written but not recorded.

- [ ] **Step 1: Write failing tests** with a fake io that records commands: a clean run builds 6 outputs in the order above and returns six records; a guard refusal naming `toolchain` stops with `'BlancLinuxBeta: the build environment changed: toolchain'` and restores the beta args; prototype args drift stops with `'BlancLinuxPrototype: args.gn differs from the committed arguments'`; a missing arm64 `.stamp` stops before any build; a token mismatch touches nothing; `applyDesktopLane` extraction keeps the Windows server tests green.
- [ ] **Step 2: Run** `node --test chromium/tools/linux-nightly-build.test.mjs chromium/release/*.test.mjs` — new cases FAIL.
- [ ] **Step 3: Implement** the script, the bootstrap argument (validate `windows|linux`, else `say stopped "bad arguments"`), the `package-candidate.mjs` lock owner, and the README paragraph.
- [ ] **Step 4: Run** the same command — PASS; `bash -n chromium/windows/server/nightly-bootstrap.sh`.
- [ ] **Step 5: Commit** `Linux nightly: the server phase builds both prototypes and both betas`.

### Task 4: Nightly inputs for the Linux candidate workflow and suite

**Files:**
- Modify: `.github/workflows/chromium-linux-candidate.yml`
- Modify: `chromium/linux/run-suite.mjs`
- Test: `chromium/tools/linux-candidate-contract.test.mjs` (extend), `chromium/tools/linux-l2-suite.test.mjs` (extend)

**Interfaces:**
- Consumes: `nightlySuiteArguments`, `nightlyRun`, `stampNightly` from `chromium/windows/run-suite.mjs`.
- Produces: workflow inputs `nightly` (boolean), `case_list_asset` (`''|nightly-rerun-x64.json|nightly-rerun-arm64.json`), `asset` (choice `candidate|nightly-prototype`, default `candidate`), `draft_tag` (choice `fork-linux-candidate|fork-linux-candidate-rehearsal`); the existing `sourceCommit` also pins the `candidate` job's harness (compare API `ahead|identical` against `chromium/next`, fetch, detach) and must equal the candidate's `treeCommit`. `run-suite.mjs` exports `linuxNightlyTracker(tracker, config, arch, runId)`; in the job, `nightly` adds `--nightly=$GITHUB_RUN_ID` and a case list adds `--case-list=FILE` (not with `only`).
- `asset=nightly-prototype` selects `blanc-linux-<arch>-nightly-prototype.tar.gz`; `DRAFT_TAG` becomes `${{ inputs.draft_tag || 'fork-linux-candidate' }}` in the `candidate` and `install` jobs only.

- [ ] **Step 1: Write failing tests:** the contract test reads the workflow and asserts the four inputs with exactly those options, the validate step's patterns for them, the pin step before any `node` step in `candidate`, and that `install` reads `DRAFT_TAG` from the input. The suite test asserts `linuxNightlyTracker` names the candidate for that arch only (the other arch's entry unchanged, `qualification` `nightly run 7; not a tracker baseline`), that a nightly with `--case-list` reaches the runner, that the tracker file is restored after a throwing runner, and that a full nightly baseline is stamped with `runId` and the S1 report is still written.
- [ ] **Step 2: Run** `node --test chromium/tools/linux-candidate-contract.test.mjs chromium/tools/linux-l2-suite.test.mjs` — FAIL.
- [ ] **Step 3: Implement** both files; keep every existing input and job unchanged for non-nightly dispatches (the release's `beta-install` keeps working with no new inputs).
- [ ] **Step 4: Run** the two tests plus `node --test chromium/tools/linux-*.test.mjs` — PASS. Check the YAML parses: `node -e "require('yaml')"` is not available, so `python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/chromium-linux-candidate.yml'))"`.
- [ ] **Step 5: Commit** `Linux candidate workflow: nightly inputs, the nightly prototype and the rehearsal draft`.

### Task 5: The interleaved desktop night

**Files:**
- Modify: `chromium/release/daily/desktop-nightly.mjs` (Windows night → generator `windowsNight`, `yield` after its three dispatches; `runNight` kept as a wrapper that runs it to completion; `runNights` interleaves; the Windows number goes into a shared `night` object; `nextWindowsBuild` gets the Linux `LAST-PASS` builds; argument parsing for `--linux-records`, `--linux-draft` and the rehearsal refusal)
- Create: `chromium/release/daily/linux-nightly.mjs` (`linuxNight` generator)
- Modify: `chromium/release/linux-release.mjs` (export `checkInstallEvidence(files, {arch, version, packages, fingerprint})`, used by `buildCheck` unchanged in effect)
- Modify: `chromium/release/daily/install-desktop-nightly.sh` (create `records/nightly/linux`; the entry script canonicalizes `--linux-records` like `--records`)
- Test: `chromium/release/daily-desktop-nightly.test.mjs` (adapt the platform-list test), `chromium/release/daily-linux-nightly.test.mjs` (orchestrator cases), `chromium/release/desktop-nightly-install.test.mjs` (extend)

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `PLATFORMS = [{name: 'windows', night: windowsNight}, {name: 'linux', night: linuxNight}]`; `runNights({io, paths, token}, platforms = PLATFORMS) -> results[]` (start every generator, then finish each; an exception in one platform is recorded by that platform and the next continues); `linuxNight({io, paths, token, night}) -> Generator<undefined, result>`; result `{stamp, platform: 'linux', status, reason?, sourceCommit, proofBuild, build, version, runs, checks, judged, candidates: {proof: {x64, arm64}, release: {x64, arm64}}, prototypes: {x64, arm64}}`.
- Linux start: lock-owner check (same token rule), mkdir `<linuxRecords>/<stamp>`, read Linux hold (`foreign` or present → skip `'the Linux candidate draft is held; the night does not touch it'`), probe server (skip reasons as Windows's `skipReason`), unchanged-since-last-pass skip, numbers, `ssh … bash -s -- COMMIT B STAMP linux`, scp six tarballs into the night folder, check SHA-256 and `candidate.json` (`tar -xzOf … ./candidate.json`), existing-asset rule, short hold for uploads, delete local copies, dispatch: two suites (`check=candidate suite=f0 asset=nightly-prototype nightly=true sourceCommit draft_tag arch sha256`) and four `beta-install` (`arch version sha256 sourceCommit draft_tag`), `yield`.
- Linux finish: wait like Windows's `completed`; download artifacts; checks `{suiteX64, suiteArm64, install}` (suite = run concluded `success` and `f0/baseline.json` present; install = each run `success` and `checkInstallEvidence` passes with the fingerprint read from `chromium/linux/repository.md` at the night's commit); per-arch rerun under a short hold; judge; record; `LAST-PASS` atomically on a pass; cleanup under a short hold (failed night: its beta tarballs; pass: previous Linux pass's beta tarballs except claimed, ledger or the new pass's builds; reservations read at `paths.reservationsRef`); server evidence as the design says.

- [ ] **Step 1: Write failing tests** with a world in the Windows test's style that also simulates the Linux draft and six-tarball server reply:
  - interleaving: the call log shows Windows's dispatches, then the Linux server `bash -s` call, then Linux dispatches, then the first `gh run watch`;
  - Windows numbers 920 and Linux 921/922 in the same night; Windows skipped → Linux 920/921; Linux `LAST-PASS` holding 921/922 → Windows 923;
  - Linux throws in start → Windows still records `pass` and releases its hold; Windows throws → Linux still records;
  - an existing `blanc-linux-beta-x64-921-candidate.tar.gz` claimed in reservations → Linux fails `'a beta tarball with this build is already on the draft'` before any upload;
  - after a pass, cleanup deletes the previous pass's betas but keeps a claimed build's and the new night's;
  - a plain-text lock asset → Linux `skipped`, no asset deleted;
  - `--records /tmp/r` without `--linux-records` → refusal before any `ssh` call;
  - the old Windows tests pass unchanged through `runNight`.
- [ ] **Step 2: Run** `node --test chromium/release/daily-*.test.mjs chromium/release/desktop-nightly-install.test.mjs` — new cases FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full fork unit suite (Global Constraints) — PASS.
- [ ] **Step 5: Commit** `Desktop nightly: Linux joins the night, interleaved with Windows`.

### Task 6: Releasing Linux from a night

**Files:**
- Modify: `chromium/release/linux-release.mjs` (export `load`)
- Create: `chromium/release/daily/linux-beta-prep.mjs`
- Test: `chromium/release/daily-linux-prep.test.mjs`

**Interfaces:**
- Consumes: `claimExact` (`build-claims.mjs`), `validateLinuxRelease`, `load` (`linux-release.mjs`), `ASSET_NAME`.
- Produces: `linuxNightProblem(night) -> string|null`; `prepareLinuxRelease({io, records, ledger, nights = '~/Projects/Blanc/records/nightly/linux', windowsNights = '~/Projects/Blanc/records/nightly/windows', draft = 'fork-linux-candidate'}) -> {work}`. CLI `[--records DIR] [--nights ~/DIR] [--draft TAG]`, records default `~/Projects/Blanc/records/linux-release`.
- Steps: read Linux `LAST-PASS` result over SSH to the Studio; `linuxNightProblem`; list the draft, each of four tarballs present with `digest === 'sha256:' + tarSha256`; for the real draft `claimExact` proof then release (`platforms: ['linux']`), printing a warning when the Windows `LAST-PASS` night's build is below B-1 and unclaimed; a rehearsal claims nothing; build `linux-release.json` (schema 1, `build`, `version`, `tag: 'chromium-beta-linux-' + version`, `prerelease: true`, `makeLatest: false`, `sourceCommit`, `proofBuild`, `previousBuild` = last non-proof ledger build or null, `candidates`, `proofCandidates`), `release-notes.md` draft with `git log --oneline --no-merges <last release source>..<night commit>`, `state.json` `{schema: 1, release: sha256(record bytes), done: {}}`, mode 0600 in a 0700 staging folder; `load(staged)`; rename into `<records>/<version>`; write `CURRENT` atomically. An existing version folder stops prep.

- [ ] **Step 1: Write failing tests:** a passing night prepares a folder that `load` and `validateLinuxRelease` accept and `CURRENT` names it; claims are called proof-then-release with the night's commit; a rehearsal draft makes no claim; a draft tarball with another digest stops with `'the draft does not hold the night's beta tarballs'` and writes nothing; a night whose candidates name another `treeCommit`, or B-1 ≠ B-1, is refused; an existing version folder stops.
- [ ] **Step 2: Run** `node --test chromium/release/daily-linux-prep.test.mjs` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it plus `node --test chromium/release/linux-release.test.mjs` — PASS.
- [ ] **Step 5: Commit** `Linux nightly: linux-beta-prep.mjs starts a release from the last passing night`.

### Task 7: Known failures, runbook, rehearsal, push

**Files:**
- Modify: `chromium/release/daily/linux-known-failures.json` (seed)
- Modify: `docs/chromium-beta-release.md` ("Windows nightly (2026-11-21)" → "Desktop nightly (Windows 2026-11-21, Linux 2026-12-01)")
- Modify: `docs/superpowers/specs/2026-12-01-linux-nightly-design.md` (status line: implemented, rehearsal evidence)

- [ ] **Step 1: Seed known failures** from the December 1 full Linux suite on `linux-x64-7f354fa1a89eb9d1` and `linux-arm64-9025050080019ee0` (find its runs with `gh run list --workflow chromium-linux-candidate.yml --repo bnfy/blanc --limit 20`): only cases failing on that run that the Linux triage (`chromium/linux/triage-l2.md`, `chromium/STATUS.md` Linux section) lists as open and not intermittent, each with `id`, `results`, `arches`, `reason` and the run id as evidence. Add a test case in `daily-linux-nightly.test.mjs` that every entry is an inventory case, not excluded, with a reason (as Windows's).
- [ ] **Step 2: Rewrite the runbook section**: the interleaved night; reading a Linux night; releasing Linux from a night (`linux-beta-prep.mjs`, rewrite notes, the eleven stages); number order and the release-order rule; draft cleanup; the Linux hold commands (`chromium/linux/draft-hold.mjs`); rehearsing both platforms with all four rehearsal arguments; the 3000-action cap applying to Linux too.
- [ ] **Step 3: Push the branch to `chromium/next` by merge** (`git fetch origin chromium/next && git merge origin/chromium/next`, full fork unit suite, `git push origin HEAD:chromium/next`), so the Mac Studio worktree and hosted runs can use it. Create the rehearsal draft once if missing: `gh release create fork-linux-candidate-rehearsal --repo bnfy/blanc --draft --title "Fork Linux candidate rehearsal (never published)" --notes "Rehearsal transfers for the Linux nightly. Keep in draft."`.
- [ ] **Step 4: Rehearse** outside 03:30–08:30 local and only when `ssh … blanc-android-build 'test -e ~/chromium-desktop/.blanc-checkout.lock'` says free and no `siso ninja` runs. On the Mac Studio: `~/Projects/Blanc/scripts/desktop-nightly.sh --records ~/Projects/Blanc/records/rehearsal/windows --linux-records ~/Projects/Blanc/records/rehearsal/linux --draft fork-windows-candidate-rehearsal --linux-draft fork-linux-candidate-rehearsal --reservations-ref origin/chromium/next` (after reinstalling the entry script with `install-desktop-nightly.sh`). Expected: a Linux `result.json` with six runs and a status; the real drafts' assets, `records/nightly/*/LAST-PASS` and `build-reservations.json` unchanged (compare `gh release view fork-linux-candidate --json assets` and `fork-windows-candidate` before and after). Then on the MacBook Pro: `node chromium/release/daily/linux-beta-prep.mjs --records <scratch>/linux-release --nights ~/Projects/Blanc/records/rehearsal/linux --draft fork-linux-candidate-rehearsal` prepares a folder (if the rehearsal night passed).
- [ ] **Step 5: Record and push**: the rehearsal's stamp, statuses and run ids in the spec's status line and the runbook; commit `Desktop nightly runbook: Linux nights and releasing Linux from one`; merge-push to `chromium/next`.
