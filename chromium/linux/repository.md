# Linux package repository

Preview packages (`blanc-prototype`) use staging at `https://pkg-staging.blanc.day`.
Production at `https://pkg.blanc.day` serves `blanc-beta` and, from its first
release, `blanc-player`. Both hosts serve
signed trees since November 22–23, 2026: staging took generation 906 first, and
production published the same tree (digest `32459e866305910dad7bac5881b458580e4841f8b8a4c247477c166de25fce93`)
with the first public Blanc Beta for Linux, 158.0.8127.906.

| Source | Staging | Production |
| --- | --- | --- |
| apt | `deb [arch=<arch> signed-by=<keyring>] https://pkg-staging.blanc.day/deb stable main` | `deb [arch=<arch> signed-by=<keyring>] https://pkg.blanc.day/deb stable main` |
| dnf `mirrorlist` | `https://pkg-staging.blanc.day/rpm/stable/$basearch/mirrorlist` | `https://pkg.blanc.day/rpm/stable/$basearch/mirrorlist` |

Under `deb/`, apt indexes live in `dists/stable/main/binary-{amd64,arm64}/` and
packages in `pool/main/b/<package>/`. Each dnf directory under
`rpm/stable/{x86_64,aarch64}/` holds RPMs and a `repodata/` directory.

After approval, the owner signs on the owner's Mac only. For apt, the owner
signs `Release` to produce `InRelease` and `Release.gpg`. For dnf, the owner
signs each new `.rpm` and produces `repodata/repomd.xml.asc` for the metadata.

Fingerprint: 50D361974F477C8C87E117BD95AE97ABCACFEE6C

## Repository clients

DNF needs the `mirrorlist` above in the installed and manual `.repo` files,
with `gpgcheck=1`, `repo_gpgcheck=1`, and the committed key. Each response
names a single generation URL. DNF uses that mirror for both `repomd.xml` and
its detached signature. A fixed `baseurl` resolving the two requests against
the current pointer can return a mismatched pair during publication. Task 3
must carry the mirrorlist into the package configuration. [librepo signature download](https://github.com/rpm-software-management/librepo/blob/1.17.0/librepo/yum.c#L432-L482)

Apt uses `InRelease` and `Acquire-By-Hash`. Its SHA-256 index URLs continue
to work after a switch. Both hosts serve the public key at `/blanc-repository.asc`.

## Owner and runner handoff

Run the commands below from the repository root. The Mac needs GnuPG, RPM
(including `rpmsign` and `rpmkeys`), `dpkg-deb` (Homebrew `dpkg`), Python 3.10+
with `rpmrepo-metadata==0.9.1`, Node 22, 1Password CLI, and a
local encrypted temporary volume. Each signing run opens the Dev vault. It
streams the key and passphrase from the items made by `make-repository-key.command`
once, keeps the passphrase only in the temporary GnuPG agent's memory for that
step's signatures, stops the agent, overwrites its private key files and removes the
temporary directory. Filesystem snapshots and SSDs limit overwrite guarantees.

Install the RPM header reader in the signing Python environment with
`python3 -m pip install --only-binary=:all: --no-deps rpmrepo-metadata==0.9.1`.

Register the signing Mac once, from that Mac. The owner commands compare its
hardware UUID with this user-local Git setting before opening the vault or the
uploader. Keep the setting local.

```sh
git config --global blanc.linuxRepositoryOwnerUUID \
  "$(ioreg -rd1 -c IOPlatformExpertDevice | awk -F '"' '/"IOPlatformUUID" =/ {print $(NF-1)}')"
```

1. Put the four build-checked candidate tarballs in `CANDIDATES`. From the
   digests selected during build-check, write `ARCHIVE_SHA256SUMS` with one
   line per archive in the form `<sha256>  blanc-linux-beta-<arch>-<build>-candidate.tar.gz`.
   Run `chromium/linux/owner/sign-candidate.command beta ARCHIVE_SHA256SUMS CANDIDATES APPROVED`.
   The signer checks the tarball bytes, candidate manifest, executable and both
   packages for each architecture and build. All four must share a source commit.
   An existing handoff of eight individually build-checked packages can also use
   `chromium/linux/owner/repository-approve.command VERIFIED_PACKAGES APPROVED "$(cat PACKAGE_SHA256SUMS)"`,
   where `PACKAGE_SHA256SUMS` contains the eight filename and digest pairs from build-check
   in the same two-space format as the archive checksums.
   It signs copies of all four RPMs, checks them against an isolated RPM key
   database, then signs `approved-packages.json`. Its eight rows bind filename,
   SHA-256 and byte size. The newer of the two versions is `releaseVersion`.
2. Transfer the eight files, `approved-packages.json` and
   `approved-packages.json.asc` as individual assets on the existing private
   `fork-linux-candidate` draft. Dispatch `chromium-linux-candidate.yml` on
   `chromium/next` with `check=repo-metadata` and `sha256` equal to the digest
   of the approval JSON. The job verifies the signature and every input, then
   indexes only `releaseVersion`. The artifact carries the indexes and their
   tree inventory. Keep the approved package copies on the Mac. Download and extract the
   `linux-repo-metadata-<sha256>` workflow artifact into `UNSIGNED`.
   Omitting `sha256` runs the fixture checks alone.
3. Run `chromium/linux/owner/repository-sign.command APPROVED UNSIGNED SIGNED`.
   The Mac reconstructs the tree with its approved packages and repository key.
   It verifies package bytes and RPM signatures, compares apt control fields and
   RPM dependencies and file provides to the package headers, checks the Release
   and repomd checksum chains, and signs their roots. Its detached signature
   on `signed-tree.json` authenticates the upload inventory. The tree digest
   hashes the sorted lines `<lowercase SHA-256>  <relative path>\n` for every
   public file, including the metadata signatures.
4. From `chromium/linux/repository/worker` run `npm ci` once and sign in with
   `npx wrangler login`. Back at the root, run
   `chromium/linux/owner/repository-upload.command staging SIGNED GENERATION`.
   For a Beta publication, the generation must equal the Beta release build.
   The release tool records the
   staging update proof against the tree digest. The release tool runs
   `chromium/linux/owner/repository-upload.command production SIGNED GENERATION PROVEN_DIGEST PREDECESSOR_JSON`.
   It passes the complete production pointer recorded in the release journal, or
   `null` for the first publication. The uploader compares it under the lock.
   Both commands use Wrangler's authenticated remote R2 binding.

Both buckets were created on November 22, 2026 with the owner's approval, on the
BNFY Cloudflare account (`4416bdc2e1dfd40864ff4efd7c208584`, which also holds the
blanc.day zone): `blanc-linux-packages-staging` and `blanc-linux-packages`.
`repository/worker/wrangler.toml` names them, and each environment deploys with
`npx wrangler deploy --env staging` or `--env production` from
`chromium/linux/repository/worker/`. The Worker is bound as `PACKAGES` and serves
`pkg-staging.blanc.day` and `pkg.blanc.day` as custom domains; until the first
publication writes `current.json`, every path answers 404.

## Blanc Player

Player ships for x64 only. Its first production tree must wait for the public
Player release. Deploy the updated Worker to staging and production before
using either host for Player. Run each command from `chromium/linux/repository/worker`
after reviewing the target account and bucket.

```sh
npx wrangler deploy --env staging
npx wrangler deploy --env production
```

A schema 1 approval has the eight Beta rows described above. Schema 2 keeps
those rows and adds `player.version` and `player.packages`. For example,
Player 1.56.0 adds the following two public files.

- `deb/pool/main/b/blanc-player/blanc-player_1.56.0_amd64.deb`
- `rpm/stable/x86_64/blanc-player-1.56.0.x86_64.rpm`

Only the newer Beta build goes into the pool. The x64 apt and RPM indexes
list both packages. The amd64 DEP-11 catalog lists `blanc-beta.desktop` and
then `blanc-player.desktop` under one header. The arm64 indexes stay Beta only.

Keep the private release folders under `~/Projects/Blanc/records/linux-release/`
and `~/Projects/Blanc/records/player-linux-release/`. Each publication looks up
the production pointer's digest in `signed-tree/signed-tree.json` and verifies
its detached signature with the committed key. It copies the packages from
the matching local approval and checks each copy against the signed SHA-256
and size when recorded. Keep the Beta `signing-receipt.json` and the folder
it names, or the Player release's `approved/` folder, including all signatures
and the four private B-1 packages. Restore missing records before continuing.

For a Beta release, `linux-release.command` adds the published Player pair
to the approval and transfers all ten files to the private draft. Only Beta
assets go to Beta's GitHub release. For a Player release, the owner signs
Player's RPM before the release checksums are made. The repository publication
carries both Beta builds and uses the signed Player release files unchanged.
When calling `repository-approve.command` directly, give it all inputs and
checksums, plus a fourth argument naming a directory containing the subset
already signed. It compares each copy and verifies every carried RPM.

A Player publication claims a separate desktop number above both repository
pointers, both desktop ledgers and all claims. A later Beta must use a newer
number. Run the [Player publication stages](../../docs/chromium-beta-release.md#publishing-blanc-player-for-linux)
on the registered Mac. If production changes before publication, stop and
prepare again against the current signed inventory with a fresh claim.
Never replace the saved predecessor or reuse a claimed generation.

Player goes into each browser's repository separately: `player-repository.command VERSION`
publishes to Blanc Beta's, and `player-repository.command --stable VERSION` to stable
Blanc's, with its own claimed number and its own records.


## The stable browser

Stable Blanc (`blanc`) has its own repository under `stable/` on the same two
hosts and in the same buckets: `https://pkg.blanc.day/stable/deb` and
`https://pkg.blanc.day/stable/rpm/stable/$basearch/mirrorlist`. It has its own
pointer, lock, generations and pruning. Nothing is published there yet.

- `channels.mjs` holds the prefix. The uploader works out the channel from the
  signed packages and refuses a tree with both browsers, so there is no flag to
  get wrong.
- Approve it with `repository-approve.command --rollout=PERCENT …`. Below 100,
  apt's index gets `Phased-Update-Percentage`, and Fedora stays on the last
  fully released generation (`rpmGeneration` in `stable/current.json`), which
  pruning keeps.
- To change the rollout, approve the same packages again with another
  percentage and publish the tree under the next generation number.
- To withdraw a release, publish the last good packages under the next
  generation number at 100, then a higher build as soon as there is one.
- Blanc Player is carried the same way as in the beta's repository, with records
  under `~/Projects/Blanc/records/linux-stable-release/` and
  `player-linux-stable-release/`. A rollout never applies to Player. Fedora
  follows a whole generation, so while a browser rollout is running a new Player
  couldn't reach it; the Player command refuses to start until the rollout is
  at 100.
- Installed without either browser, Player adds this repository, so publish
  stable Blanc here before Player's first Linux release
  (`docs/blanc-player-release.md`).

Why it is apart, and what is still missing:
`docs/superpowers/specs/2026-12-21-windows-linux-stable-update-channels-design.md`.

## AppStream (DEP-11) metadata

Ubuntu 26.04's App Center lists an apt update only when it can match the package to an
AppStream component by package name, which comes from a repository's DEP-11 catalog. A
package's own AppStream file names no package. Generation 906 had no catalog, so App Center hid
Blanc's updates; with a local entry naming `Package: blanc-beta` it listed
"Blanc Beta 905 → 906" ([VM check](hand-checks-l3.md#app-center-and-dep-11)). The owner decided
on November 22, 2026 to publish it before the 158.0.8127.37 update.

Each tree from then on carries `deb/dists/stable/main/dep11/Components-{amd64,arm64}.yml.gz`,
listed and hashed in the signed `Release`, with `by-hash` copies like the `Packages` indexes.
`dep11()` in `metadata.py` writes it from the package's own
`usr/share/metainfo/blanc-beta.metainfo.xml` (`usr/share/appdata/blanc-beta.appdata.xml` before
Chromium 160; component `blanc-beta.desktop`, its name, summary,
description, developer, licence and https links, the installed `blanc-beta` icon and the desktop
launchable). The runner builds it; the owner's index check rebuilds the same bytes from the
approved `.deb` and refuses any difference, so the catalog says only what the signed package
says. It changes no package and no client: once a tree with it is published, apt fetches it on
any system with the `appstream` package (Ubuntu's desktop has it), and App Center lists the
update for every existing install. The lifecycle check installs `appstream` on Debian and
Ubuntu and requires apt to have fetched a catalog naming the package; `stageMetadata` captures
it whenever the signed `Release` lists it. The repository Worker serves the new paths from
the versions deployed on November 23, 2026 (staging `4fd3e641`, production `edbed54c`, from
`chromium/next` 045092a18); both kept serving generation 906 unchanged, and apt in a clean
Ubuntu 24.04 container still fetched production's signed index and offered 906.

## Tarball for self-packagers

From the first Linux beta after December 5, 2026, each GitHub release also
carries `blanc-beta-<version>-linux-<arch>.tar.gz` for x64 and arm64, for
people who package Blanc themselves (NixOS, Arch; bnfy/blanc#1422; owner
decision December 5, 2026: Linux beta only, not the Electron app). The
manifest stage makes it with `chromium/linux/tarball.mjs` from the signed
`.deb`: the entries under `opt/bnfy/blanc-beta/` are copied straight out of
the package's data archive with bsdtar's `@archive` (macOS `tar`), renamed
under one top folder of the same name, so modes and owners stay the
package's own (`chrome-sandbox` stays setuid root; unpacking and repacking as
an ordinary user would drop that). The stage then compares the two verbose
listings and the unpacked bytes and refuses any difference. The tarball is
in `RELEASE-MANIFEST.json`, `SHA256SUMS` and its Sigstore bundle like every
other asset, and verify-public's Ubuntu and Debian legs unpack it as an
ordinary user and run its `chrome --version`.

It never updates itself and adds no repository: the packager updates it.
Unpacked by an ordinary user, `chrome-sandbox` loses its setuid bit, so the
browser uses Chromium's user-namespace sandbox, which Ubuntu 24.04 and later
allow only with an AppArmor profile (the tarball's `apparmor.d/blanc-beta` is
the package's). Its `cron/blanc-beta` adds Blanc's apt or dnf source when
run; a packager should leave it out. Make no claim about the tarball beyond
these points.

## Publication and recovery

The publisher conditionally creates `publisher.lock` in the target bucket,
checks any existing immutable object, uploads packages, then writes signed
metadata and a retention inventory under `generations/<n>/`. Its last write
publishes `current.json` with the generation, tree digest and two previous
generation numbers. It reads every public file back through the target
domain before pruning. Each package and architecture keeps its newest three
versions plus every package referenced by those three generations.
[R2 conditional operations](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/#conditional-operations)

After an interruption, resume with the same signed tree, generation and target.
A matching current pointer resumes at public verification. A different tree
at that generation or a lower generation is refused. After a killed process,
check that the publisher has exited and reconcile the current pointer with
the release journal before removing its stale lock. Locks have no timer.

## Key rotation

The key expires on 2028-11-21. One year before expiry, extend the same key and
republish its public half. The packages' cron jobs reinstall it.

If the key is compromised, stop signing with it immediately and publish the
revocation certificate in the repository root and in Git. Publish the replacement
fingerprint on blanc.day over HTTPS and in a Git commit signed with an independent
key. Testers install the replacement key by hand after checking that fingerprint,
or install it from a package they verify against the fingerprint. Trust in the
compromised key ends immediately, with no overlap.
