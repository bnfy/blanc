# Blanc's Linux Repository Carries Blanc Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `pkg.blanc.day` publishes `blanc-player` (x64) beside `blanc-beta` in every tree, Blanc Beta's releases carry Player's packages forward, and a Player release can publish a new tree on its own.

**Architecture:** All work is on `chromium/next` under `chromium/linux/` and `chromium/release/`. Approvals gain an optional `player` block; metadata, checks, upload planning, the Worker and the proofs handle each package separately. A new owner command signs Player's RPM during `release-player.sh` (Plan A), and `chromium/release/player-linux-release.mjs` publishes a Player release to staging, proves it, then publishes to production. Packages already published are carried forward byte for byte, never re-signed.

**Tech Stack:** Python 3.10 (`metadata.py`, `rpmrepo-metadata`), Node 22, bash owner commands, GnuPG/rpmsign on the owner's Mac, Cloudflare R2 + Worker, GitHub Actions (`chromium-linux-candidate.yml`).

**Spec:** `docs/superpowers/specs/2026-12-13-player-one-click-install-design.md` ("Blanc's repository carries Player"). Background: `chromium/linux/repository.md`.

**Sibling plans:** Plan A `docs/superpowers/plans/2026-12-13-player-linux-package-and-install-file.md` (on `main`), Plan C `docs/superpowers/plans/2026-12-13-fork-player-one-click-install.md`.

## Global Constraints

- Player's files: `blanc-player_<X.Y.Z>_amd64.deb` in `deb/pool/main/b/blanc-player/`, `blanc-player-<X.Y.Z>.x86_64.rpm` in `rpm/stable/x86_64/`. x64 only; versions are three-part.
- `blanc-beta` keeps its rules unchanged: four-part versions, B-1 and B on x64 and arm64, generation equal to B for a Beta publication.
- A Player publication's generation is a desktop build number claimed with `claimExact({build, sourceCommit, platforms: ['linux'], purpose: 'repository'})`, so no Beta can later use it.
- Signing stays on the owner's Mac (`blanc.linuxRepositoryOwnerUUID`), from 1Password, as today. Staging before production; production upload compares the recorded predecessor pointer.
- A package already in a published tree is carried forward with its exact bytes (pool objects are immutable, `upload.mjs` refuses different bytes); only new RPMs are signed.
- Run the fork suite locally before pushing: `node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs chromium/release/*.test.mjs`, plus `npm test` in `chromium/linux/repository/worker`. Push verified work to `chromium/next` (owner direction); never force-push.
- Any change under `chromium/blanc/` refreshes the source map in the same commit (`chromium/tools/refresh-source-map.py`); this plan shouldn't need one.

## Review Focus

1. A Beta release after Player is published: the new tree must still list `blanc-player` with the same bytes. Test in Task 3 (`a Beta approval carries the published player rows`).
2. A Player release while the newest Beta tree is generation N: the Player tree must carry Beta's B-1/B rows unchanged and take a claimed number above N. Test in Task 4.
3. Re-approving a carried RPM must not re-sign it. Test in Task 3 (`approve leaves carried RPM bytes alone`).
4. apt with both packages in one `Packages` index (two paragraphs per amd64 index): `check_indices` must parse it. Test in Task 1.
5. A tree with Player but whose Beta rows are older than production's: refused. Test in Task 4.

---

### Task 1: Metadata and index checks handle two packages

**Files:**
- Modify: `chromium/linux/repository/metadata.py` (`DEB`/`RPM`/`POOL`/`package_path`, `validate_matrix`, `approved`, `write_approval`, `build`, `check_indices`, `check_primary`, `dep11`, `check_dep11`)
- Modify: `chromium/linux/repository/fixtures/build-generations.sh`, `build-rpms.sh` (a fake `blanc-player` 1.56.0 deb + rpm with a metainfo file)
- Test: `chromium/tools/linux-repository.test.mjs`

**Interfaces:**
- Produces: approval schema 2, `{schema: 2, releaseVersion: "<B>", packages: [8 beta rows], player: {version: "X.Y.Z", packages: [{file, sha256, size}, {file, sha256, size}]}}`; schema 1 still accepted and means "no player". `validate_player(rows) -> str` (exactly one deb and one rpm, same version, x64 names). `build()` copies both sets; `Packages` for amd64 has two paragraphs, arm64 one; RPM primary for x86_64 lists two packages; DEP-11 `Components-amd64.yml` holds two documents (`blanc-beta.desktop`, then `blanc-player.desktop`, `Package: blanc-player`, icon `stock: blanc-player`), arm64 one.

- [ ] **Step 1: Write the failing tests** in `linux-repository.test.mjs`: `a schema-2 approval builds a tree with both packages` (pool paths, two amd64 paragraphs, one arm64, two x86_64 primary entries, DEP-11 documents as above); `check-index accepts it and refuses a player deb whose control fields differ from its header`; `a schema-1 approval still builds Beta alone`; `validate_player refuses an arm64 player file, two versions, or a missing rpm`.
- [ ] **Step 2:** Run `BLANC_REQUIRE_REPO_TOOLS=1 node --test chromium/tools/linux-repository.test.mjs` in a Linux container with the repository tools (as the `repo-metadata` job does). Expected: FAIL.
- [ ] **Step 3: Implement** per-package patterns (a small table keyed by package name: regex, pool, architectures, DEP-11 id), multi-paragraph control parsing, and per-package primary checks. Leave `unpack_candidate`/`unpack_beta` alone.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Commit** `Index Blanc Player beside Blanc Beta in the Linux repository`.

### Task 2: Upload planning and the Worker accept Player's files

**Files:**
- Modify: `chromium/linux/repository/paths.mjs` (`packageInfo`), `chromium/linux/repository/plan-upload.mjs` (generation rule `:42`), `chromium/linux/repository/worker/upload.mjs` (`prune` re-checks), `chromium/linux/repository/worker/index.mjs` if it matches names
- Test: `chromium/tools/linux-repository.test.mjs`, `chromium/linux/repository/worker/worker.test.mjs`

**Interfaces:**
- Produces: `packageInfo(path)` returns `{name: 'blanc-player', version: 'X.Y.Z', arch}` for Player paths; `planUpload` requires generation ≥ every `blanc-beta` build in the tree (equal to the newest for a Beta publication, which `linux-release.mjs` already asserts) and ignores `blanc-player` versions; pruning keeps the newest three per package and arch, as today.

- [ ] **Step 1: Write the failing tests**: `planUpload accepts a tree with blanc-player 1.56.0 at a generation above its Beta build`; `it still refuses a Beta package newer than the generation`; Worker: `serves deb/pool/main/b/blanc-player/... and rpm/stable/x86_64/blanc-player-...`, `prune keeps a carried player file every retained tree lists`.
- [ ] **Step 2:** Run `node --test chromium/tools/linux-repository.test.mjs` and `npm test` in `chromium/linux/repository/worker`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run both. Expected: PASS.
- [ ] **Step 5: Commit** `Let the repository's upload plan and Worker serve Blanc Player`.

### Task 3: Carry published packages forward without re-signing

**Files:**
- Create: `chromium/linux/repository/carry.mjs`
- Modify: `chromium/linux/owner/repository-approve.command` (sign only RPMs not carried), `chromium/release/linux-release.mjs` (`adapter.sign`: add carried player rows; the approval-set check at `:604-605` becomes "both Beta versions plus the carried player rows")
- Test: `chromium/release/linux-release.test.mjs`, new `chromium/linux/repository/carry.test.mjs`

**Interfaces:**
- Produces: `carriedRows({ signedTree, pointer, packageName, fetchPublic }) -> Promise<Array<{file, sha256, size, path}>>`. It reads the production generation's `signed-tree.json` (verified against its detached signature with the repository key, as `repository-sign.command` writes it), selects that package's pool paths, downloads each from the public host with `fetchPublic(path)`, and refuses any byte whose SHA-256 differs. `repository-approve.command VERIFIED_PACKAGES APPROVED SUMS [CARRIED_DIR]` copies carried files unchanged.

- [ ] **Step 1: Write the failing tests**: `carriedRows returns the published player files and refuses a changed byte or an unsigned tree`; `approve leaves carried RPM bytes alone` (run the command against the fixture signing environment with one carried RPM and compare digests); `a Beta approval carries the published player rows` (adapter test: production tree lists `blanc-player 1.56.0`, the new approval has `player.version === '1.56.0'` with identical sha256); `a Beta approval with no published player stays schema 1`.
- [ ] **Step 2:** Run `node --test chromium/linux/repository/carry.test.mjs chromium/release/linux-release.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run them, plus `node --test chromium/tools/linux-repository.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit** `Carry published Linux packages into each new repository tree`.

### Task 4: A Player release publishes its own tree

**Files:**
- Create: `chromium/linux/owner/player-sign-rpm.command`, `chromium/linux/owner/player-repository.command`, `chromium/release/player-linux-release.mjs`
- Modify: `chromium/release/build-claims.mjs` (accept `purpose: 'repository'`), `.github/workflows/chromium-linux-candidate.yml` (`player-proof` job)
- Create: `chromium/tests/linux-player-proof.mjs`
- Test: `chromium/release/player-linux-release.test.mjs`, `chromium/release/build-claims.test.mjs`, `chromium/tests/linux-player-proof.test.mjs`

**Interfaces:**
- Consumes: Tasks 1-3; Plan A's GitHub release `bnfy/blanc-player` `vX.Y.Z` with `SHA256SUMS`, `SHA256SUMS.sigstore.json`, the `.deb` and the signed `.rpm`.
- Produces: `player-sign-rpm.command <unsigned.rpm> <signed.rpm>` (signs one RPM with the repository key, checks it against an isolated RPM key database, never overwrites its input). `player-linux-release.mjs <stage> <work>` with stages `preflight` (download the two packages and checksums logged out; verify SHA256SUMS and `cosign verify-blob` with the pinned identity; the rpm's signature against `chromium/linux/keys/blanc-repository.asc`), `claim` (next desktop build, purpose `repository`), `approve` (Beta rows carried from production + new player rows), `metadata` (dispatch `repo-metadata` as Beta does), `sign`, `staging` (upload with the generation), `proof` (dispatch `player-proof`), `publish` (production upload with the recorded predecessor), `verify-public` (apt and dnf on clean containers install `blanc-player` from `pkg.blanc.day`). Each stage journals like `linux-release.mjs` and refuses to run out of order. `player-repository.command VERSION` opens the work folder `~/Projects/Blanc/records/player-linux-release/<version>` and runs the next stage.
- `linux-player-proof.mjs` (Ubuntu 24.04 host with the restriction on, `debian:12`, `fedora:45`): from a system with Blanc Beta installed from staging, `pkcon install blanc-player` (polkit rule granting the CI user `org.freedesktop.packagekit.package-install`, written only in the job), then `apt-get install`/`dnf install` on a system without Blanc Beta via the manual setup in `chromium/linux/manual-repository.md`; both must leave one source file and launch `blanc-player --version` through the launcher.

- [ ] **Step 1: Write the failing tests**: stage order and journal (`a stage before its predecessor refuses`), `preflight refuses a checksum mismatch or the wrong Sigstore identity`, `claim takes the next desktop build and refuses a number a Beta claimed`, `approve carries production's Beta rows unchanged`, `publish refuses when production moved since the draft pointer`; `claimExact accepts purpose 'repository'`; proof script argument checks.
- [ ] **Step 2:** Run `node --test chromium/release/player-linux-release.test.mjs chromium/release/build-claims.test.mjs chromium/tests/linux-player-proof.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement**, reusing `follow-run.mjs` for workflow waits and the existing upload command for staging and production.
- [ ] **Step 4:** Run the tests and the full fork suite. Expected: PASS. Dispatch `player-proof` once against staging with a fixture Player package (staging only, owner-approved) if the owner wants it before the first release.
- [ ] **Step 5: Commit** `Publish Blanc Player's packages to Blanc's Linux repository`.

### Task 5: Proofs and docs know about the second package

**Files:**
- Modify: `chromium/tests/linux-update-proof.mjs` (`stageMetadata` adds the approval's player pool entries before `planUpload`), `chromium/tests/linux-repo-lifecycle.mjs` (tolerates a second DEP-11 document)
- Modify: `chromium/linux/repository.md` (a "Blanc Player" section), `docs/chromium-beta-release.md` (Linux release runbook: carried Player rows; the Player publication runbook)
- Test: `chromium/tests/linux-update-proof.test.mjs`

- [ ] **Step 1: Write the failing test** `stageMetadata accepts a staging tree that also holds blanc-player`.
- [ ] **Step 2:** Run `node --test chromium/tests/linux-update-proof.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** and write the docs.
- [ ] **Step 4:** Run the full fork suite. Expected: PASS.
- [ ] **Step 5: Commit** `Prove Blanc Beta updates with Player in the repository` and push to `chromium/next`.
