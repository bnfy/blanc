# ECS runtime security review — October 23, 2026

## Owner waiver — October 23, 2026, 22:06 UTC

**R1 and R2 are waived by the owner, not passed.** In chat, after being shown
that no supported ECS build carries Node 24.22.1 and that the native-source
review cannot be completed today, the owner selected "Waive and ship today":
waive in writing the Node 24.22.0 TLS defects and the native source review,
record the risk, wire and validate the ECS release path, and publish only after
the press gate passes and the owner signs off on What's New.

- **Missing evidence:** a vendor runtime with the Node 24.22.1 fixes (none
  exists: Electron pins it only on the unreleased `44-x-y` head; castLabs'
  newest 44.x is `44.9.3+wvcus`), dynamic checks of the other October Node
  advisories, and the exact native source or backport manifest with its
  redistribution notices.
- **Accepted risk:** the shipped main process embeds Node 24.22.0, whose
  `tls.checkServerIdentity` accepts non-canonical IP spellings against numeric
  DNS SANs, plus the untested HTTP agent, DNS, permission-model, crypto and
  Brotli advisories fixed in 24.22.1. Known Blanc Node-TLS use is narrow (the
  canonicalizing favicon transport); no exploitable Blanc path is claimed or
  ruled out. The vendor's native changes are unaudited.
- **Conditions:** no TLS validation is weakened or patched around; the
  regression probe stays in the evidence; every other release gate still runs.
- **Follow-up owed:** when Electron 44.9.4+ and its `+wvcus` release exist, pin
  all four archives, rerun the TLS probe, rebuild, sign and requalify, and ship
  that as the next release. This waiver covers this runtime pin only.

## Follow-up — November 6, 2026: ECS 44.10.1+wvcus

castLabs published `v44.10.1+wvcus` on November 4, 2026, so the follow-up above
is now possible. This section records the source work only. **R1 is closed for
the TLS defect once 44.10.1 ships; nothing here is a release approval.**

- All four archives were downloaded and match castLabs' `SHASUMS256.txt` and
  `build/ecs-runtime.json`. The runtime reports Electron `44.10.1`, Chromium
  `152.0.7977.169`, Node `24.22.1`, Undici `7.30.1`, c-ares `1.34.9`.
- The TLS probe was rerun in pure `tls.checkServerIdentity` calls against the
  extracted Apple Silicon framework (SHA-256
  `1f51a568476de81f045f4c9b7c822fe170d17ca9153d1ab2e8489db4331a4fef`). Fullwidth,
  octal, hexadecimal and shortened IP spellings are now rejected against a
  numeric DNS SAN, and the three controls still behave. The same script on
  Electron 44.9.3 accepts all four, so it does detect the defect.
- **Not closed by this:** the other Node advisories were still not dynamically
  tested, and upstream 44.10.2 (Node 24.22.2 and further backports) has no ECS
  build yet.
- **R2 is waived again by the owner, not passed.** See the waiver below.
- Signed-package uBO acceptance passed on all four targets on `c40477ab7`, and
  `src/main/ublock-platforms.json` records it. See the
  [uBO support matrix](ublock-origin-support-matrix-2026-10-03.md).

### Owner waiver — November 7, 2026, 03:21 UTC (R2, 44.10.1 only)

**R2 is waived by the owner for `44.10.1+wvcus`, not passed.** In chat, after
being told that the October waiver covered the 44.9.3 pin only and that R2 is
open for any newer runtime, the owner selected "Waive R2, continue".

- **Missing evidence:** the exact native source or backport manifest for
  `44.10.1+wvcus`, with its redistribution notices. `vendorCommit` is release
  metadata, not reviewed source.
- **Accepted risk:** the vendor's native changes in this runtime are unaudited.
  Archive hashes, code signing and VMP show integrity and identity only.
- **Conditions:** every other release gate still runs, including native
  qualification on all four targets and the `PENDING` uBO evidence check. Do not
  describe the runtime as reviewed. No vendor contact or legal waiver is implied.
- **Scope:** this runtime pin only. Electron 45 or any later pin needs a new
  owner decision.

## Decision

**Not cleared for release.** The selected ECS engine reproduces upstream Node
TLS hostname-validation defects. Its exact runtime needs a vendor fix or
verified backport evidence before the runtime-security gate can close. This
review does not establish a remotely exploitable path through Blanc, and it is
not a full audit of the vendor's native source.

No production application, runtime fuse, entitlement, update feed or signed
candidate was changed. The probe used a separately extracted, unmodified vendor
archive, made no network connections during the checks, and changed no fuses.

## R1 — High: upstream TLS validation defect reproduced in the selected engine

- Selection: `build/ecs-runtime.json:2`, ECS `44.9.3+wvcus`.
- Input: pinned Apple Silicon archive SHA-256
  `3f49f11710e87974b6b7c7acb2c172c1f37c804f319f7c887e0a791bbda8dc6b`.
- Extracted framework SHA-256:
  `0191252c5a817431858f51e61d10e3fb864ecffb77a41feb11ce4032858c2e55`.
- Actual runtime reports Node `24.22.0`, Undici `7.29.1`, c-ares `1.34.8`.
- In pure `tls.checkServerIdentity` controls, the canonical IP with only a DNS
  SAN correctly failed, and the matching IP SAN and ordinary DNS controls
  correctly succeeded. Fullwidth, octal, hexadecimal and shortened IP spellings
  incorrectly accepted the numeric DNS SAN. These are the classes covered by
  the published Node TLS advisories; the result is no longer inferred solely
  from a version string.
  The fixed Node [regression cases](https://github.com/nodejs/node/blob/v24.22.1/test/parallel/test-tls-check-server-identity.js#L383)
  explicitly require these spellings to be rejected.

Node's [October security advisory](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases)
describes the hostname-validation issues and other fixes delivered in
[24.22.1](https://nodejs.org/en/blog/release/v24.22.1).
Electron's [44.x Node update](https://github.com/electron/electron/pull/55162)
was merged after the selected 44.9.3 release. The currently available 44.x ECS
release has not supplied evidence that these checks are fixed.

**Impact and reachability:** the affected Node primitive can validate a
certificate against an inappropriate identity for non-canonical IP input.
This is a runtime defect, not proof that an arbitrary web page can access Node.
Blanc's page Node isolation remains mandatory. Its reviewed favicon transport
(`src/main/favicon-network.js:53`) canonicalizes URLs, rejects private addresses,
pins resolved peers, and disables the HTTP agent; these controls must not be
removed and reduce applicability of several advisory scenarios. A follow-up offline
probe in the same extracted framework showed its WHATWG URL parser (Ada
4.0.0) canonicalizing hexadecimal, octal, shortened, plain-decimal and
fullwidth IPv4 spellings to dotted-decimal, so that transport, which takes its
host from `new URL(...)`, never presents a non-canonical IP to the defective
check. electron-updater downloads through Electron's `net` session, that is
Chromium's TLS, not Node's, and no first-party main-process module uses Node's
Brotli or zlib decoders. These findings narrow the applicability of the
reproduced defect to Blanc; they do not close the gate, because the embedded
runtime still carries the unfixed code and the other advisories. Other native
dependencies and engine paths have not been comprehensively cleared by this
limited review. The Brotli and remaining Node advisories were not dynamically
tested here, and no absence of those defects is claimed.

**Required remediation:** obtain a supported ECS build carrying Node 24.22.1
or equivalent verified fixes. As of October 23, none exists: Electron's
`DEPS` pins Node `v24.22.0` at tag `v44.9.3` and `v24.22.1` only on the
unreleased `44-x-y` branch head (no `v44.9.4` tag), and castLabs' newest 44.x
release is still `v44.9.3+wvcus` (October 22). The path is therefore an
Electron 44.x release carrying the bump, the matching ECS release, then a new
pin of all four archives, rebuild, signing and requalification; pin all intended platform archives, then rebuild,
sign and requalify the affected packages. A newer version string alone is not
enough: repeat the relevant regression controls. Do not replace TLS validation,
disable verification, hide the defect behind an allowlist, or update the public
runtime matrix to force this candidate through. New signing/notarization work
requires the applicable owner approval.

## R2 — Runtime provenance review (rule revised December 4, 2026)

**The rule changed on December 4, 2026 (owner: "change the rule to comply
with R2").** castLabs publishes ECS as compiled binaries only, so the original
R2 below (review the exact native source) could never pass, and every runtime
needed a waiver. R2 is now a provenance and parity review that each castLabs
pin must pass, with no waiver:

1. **Digests.** Each of the four archives matches the SHA-256 digest GitHub
   publishes for castLabs' release asset and `build/ecs-runtime.json`.
   `vendorCommit` is the release tag's commit.
2. **Same upstream.** castLabs' release names an upstream Electron version,
   and that Electron release exists on electron/electron with its own
   `SHASUMS256.txt`, which matches the upstream archives downloaded for the
   comparison.
3. **Same files.** On every target, the ECS archive holds exactly the same
   file paths as the upstream archive of that version: no extra or missing
   executables, libraries or resources.
4. **Same versions.** The ECS binary run as Node reports the same Electron,
   Chromium and Node versions as the upstream binary.
5. **Notices.** The ECS `LICENSES.chromium.html` lists no component that the
   upstream file doesn't, and `LICENSE` is present. Components it omits are
   recorded.
6. **Upstream changes read.** Electron's release notes between the previous
   pin and this one are read for security changes and recorded.
7. **Signed behaviour.** The signed-package gates still run on all four
   targets (uBO acceptance, file isolation, protected playback with VMP on
   macOS and Windows, the Linux CDM sandbox).

This does not review castLabs' native source changes, which remain
unaudited; never describe the runtime as source-reviewed. It does establish
that the runtime is castLabs' published build of the named upstream release,
with nothing added. A pin that fails any step is held.

### The original R2 (October 23, 2026), kept for the record


The pinned `vendorCommit` is a commit in the release-metadata repository, not a
reviewed full native-runtime source tree. Release archive hashes, code signing
and VMP provide useful integrity/identity evidence but do not establish that
the corresponding native changes have been audited. Obtain the exact source
or patch/backport manifest and confirm applicable redistribution notices.
Do not describe the entire runtime as reviewed or blanket-MIT from the release
repository's license alone. No legal waiver or vendor contact is implied.

## Checks that passed, with their limits

- `npm audit --omit=dev` reported zero advisories for the npm production
  dependency graph on October 23. It does not audit the embedded Node,
  Chromium, CDM or other native binaries.
- The already recorded native CDM isolation, VMP, file boundaries and signed
  package tests remain valid for their exact bytes; they do not replace this
  source/security review.
- This review applied the security skill's evidence and supply-chain rules.
  Its generic frontend guidance is not an Electron/native-runtime audit standard.

The bounded raw probe and npm audit JSON are retained in the isolated
qualification directory as `ecs-node-tls-security-probe.json` and
`npm-runtime-audit.json`. The source selection and remediation remain visible
in `docs/ecs-production-integration.md` and draft PR #1063.

## Follow-up — November 7, 2026: ECS 45.2.1+wvcus

The runtime pin moves to castLabs `v45.2.1+wvcus` (published November 5, 2026):
Electron `45.2.1`, Chromium `156.0.8078.75`, Node `24.22.1`. This section
records the source work only; **nothing here is a release approval.**

- All four archives match the SHA-256 digests GitHub publishes for castLabs'
  release assets and `build/ecs-runtime.json`. `vendorCommit` is the release
  tag's commit, `ab2120c6a5d49d412bcb2b7e3f9c9c3e74cb0243`.
- **R1 (TLS):** the same probe rejected all four odd IP spellings on 45.2.1 and
  the 44.9.3 positive control accepted them (spike of November 6, 2026). Node
  24.22.1 is the same fixed Node as 44.10.1.
- **Not in this runtime:** upstream 45.2.2 and 45.2.3 (Chromium 156.0.8078.80,
  Node 24.22.2 and backports for ANGLE, Chromium, Dawn, FFmpeg, PDFium, Skia and
  V8) have no ECS build yet.
- **R2:** the morning waiver of November 7 covered `44.10.1+wvcus` only.
- Signed-package uBO acceptance and protected playback passed on all four
  targets on `73992c725`, and `src/main/ublock-platforms.json` records it. See
  the [uBO support matrix](ublock-origin-support-matrix-2026-10-03.md).
- **R2 is waived again by the owner, not passed.** See the waiver below.

### Owner waiver — November 7, 2026, 14:08 UTC (R2, 45.2.1 only)

**R2 is waived by the owner for `45.2.1+wvcus`, not passed.** In chat, the
owner first chose to hold the pin, then, after R2 was explained (castLabs ships
binaries only, so its native changes cannot be reviewed; the earlier waivers
covered 44.9.3 and 44.10.1 only), selected "Waive R2".

- **Missing evidence:** the exact native source or backport manifest for
  `45.2.1+wvcus`, with its redistribution notices. `vendorCommit` is release
  metadata, not reviewed source.
- **Accepted risk:** the vendor's native changes in this runtime are unaudited.
  Archive hashes, code signing and VMP show integrity and identity only.
- **Conditions:** every other release gate still runs. Do not describe the
  runtime as reviewed. No vendor contact or legal waiver is implied.
- **Scope:** this runtime pin only. Any later pin needs a new owner decision.

## Follow-up — December 4, 2026: ECS 45.5.0+wvcus, R2 passed under the revised rule

castLabs published `v45.5.0+wvcus` on December 3, 2026: Electron `45.5.0`,
Chromium `156.0.8078.109`, Node `24.22.3`. The owner chose this runtime for
the next release over shipping on 45.2.1, declined to waive the original R2,
and then changed the rule (above).

1. **Digests:** all four archives match GitHub's published digests and the
   pin (`darwin-arm64` `5c711801…`, `darwin-x64` `6e864854…`, `linux-x64`
   `e935b347…`, `win32-x64` `395da63f…`). `vendorCommit` is the tag's commit,
   `8e5ec3a25bf03b02c8bb6a67712b7982e9affaca`.
2. **Same upstream:** castLabs' release names Electron 45.5.0. Upstream
   `electron-v45.5.0-{darwin-arm64,darwin-x64,linux-x64,win32-x64}.zip`
   match Electron's `SHASUMS256.txt` (`00d345b0…`, `9ce4b0e2…`, `36b44cd0…`,
   `20155c8b…`).
3. **Same files:** identical file paths on all four targets (260 files on
   Apple Silicon). Binaries differ in bytes, as expected for castLabs'
   Widevine-enabled build and its own signatures.
4. **Same versions:** both Apple Silicon binaries report Electron 45.5.0,
   Chromium 156.0.8078.109 and Node 24.22.3.
5. **Notices:** castLabs' macOS `LICENSES.chromium.html` lists 491
   components, all in upstream's 498; it omits seven Linux-only ones
   (Chromium OS system API, fontconfig, gtk, linux-syscall-support,
   plasma-wayland-protocols, wayland, wayland-protocols). `LICENSE` is present.
6. **Upstream changes:** from 45.2.1 to 45.5.0, Electron's notes for 45.3.3,
   45.3.4 and 45.4.1 carry bug fixes only; 45.5.0 updates Chromium to
   156.0.8078.109 (electron/electron#55883). Upstream 45.6.0 and 45.6.1
   (December 2 and 3) have no ECS build yet.
7. **Signed behaviour:** passed on December 4, 2026, on packages built from
   `b11afd45e`. Apple Silicon: the notarized build on the Mac Studio passed
   the four suites `release.sh` runs (uBO controls, restarts and Quit; the
   ECS smoke; local file isolation; protected playback, with the CDM only in
   `Blanc Helper (Plugin)` and OS sandboxed). The first playback run failed
   in the harness, not the app: it matched helpers under `/tmp` while macOS
   reports `/private/tmp`, and passed with the real path. Intel: the same
   notarized build on a native Intel runner (run 47434356124, from a private
   draft deleted afterwards). Windows x64: signed validation run 47431354656.
   Linux x64: validation run 47431358535.

**R2 passes for `45.5.0+wvcus` under the revised rule, steps 1–7.** This is
runtime qualification, not a release approval.

