#!/usr/bin/env node
// Starts a Linux beta release from the newest passing Linux night
// (docs/superpowers/plans/2026-12-01-linux-nightly.md, Task 6), on the MacBook Pro:
//
//   node chromium/release/daily/linux-beta-prep.mjs [--records DIR] [--nights ~/DIR] [--draft TAG]
//
// It reads the night LAST-PASS names on the Mac Studio, checks that it passed
// and that its four beta tarballs (B-1 and B, x64 and arm64) are one commit's,
// checks the Linux draft still holds exactly those tarballs, claims B-1
// (proof) then B (release) for Linux and that commit on chromium/next
// (build-claims.mjs claimExact; a rehearsal claims nothing), then writes the
// linux-release.json work folder in a staging folder, checks it with
// linux-release.mjs's own loader and validator, moves it into place and only
// then points CURRENT at it. It takes no hold: the release reads only its own
// build-numbered tarballs, and a night never removes a claimed build's.
// Failures print fixed messages.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ROOT} from '../preflight.mjs';
import {CHROME_VERSION, ReleaseCheckError, reason} from '../policy.mjs';
import {load, validateLinuxRelease} from '../linux-release.mjs';
import {claimExact} from '../build-claims.mjs';
import {REPO} from '../../windows/draft-hold.mjs';
import {LINUX_DRAFTS} from '../../linux/draft-hold.mjs';

const STUDIO = ['-i', path.join(os.homedir(), '.ssh/id_ed25519_macmini'), '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=15', 'anthonyjloria@Mac-Studio.local'];
export const NIGHTS = '~/Projects/Blanc/records/nightly/linux';
export const WINDOWS_NIGHTS = '~/Projects/Blanc/records/nightly/windows';
const VERSION_PREFIX = `${CHROME_VERSION.split('.').slice(0, 3).join('.')}.`;
const ARCHES = ['x64', 'arm64'];
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const stop = message => { throw new ReleaseCheckError(message); };

// A passing night whose four betas are exactly B-1 and B of its own commit.
export function linuxNightProblem(night) {
  if (night?.status !== 'pass') return 'the newest Linux night did not pass';
  if (!/^[0-9a-f]{40}$/.test(night.sourceCommit ?? '')) return 'the night names no source commit';
  if (!Number.isInteger(night.build) || night.build < 2 || night.build > 9999 || night.version !== `${VERSION_PREFIX}${night.build}`) return 'the night\'s build and version disagree';
  if (night.proofBuild !== night.build - 1) return 'the night\'s proof build is not B-1';
  for (const [kind, number] of [['proof', night.proofBuild], ['release', night.build]]) for (const arch of ARCHES) {
    const c = night.candidates?.[kind]?.[arch] ?? {};
    if (c.treeCommit !== night.sourceCommit) return 'a beta was built from other source';
    if (c.build !== number || c.version !== `${VERSION_PREFIX}${number}`) return 'a beta is another version';
    if (!new RegExp(`^linux-${arch}-[0-9a-f]{16}$`).test(c.id ?? '') || !/^[0-9a-f]{64}$/.test(c.tarSha256 ?? '')) return 'a beta has no candidate id or digest';
    if (c.asset !== `blanc-linux-beta-${arch}-${number}-candidate.tar.gz`) return 'a beta has an unexpected asset name';
  }
  return null;
}

const plainHome = dir => { if (!/^~\/[\w./-]+$/.test(dir) || dir.includes('..')) stop('the nights folder must be a plain path under ~/'); return dir; };

export function prepareLinuxRelease({io, records, ledger, nights = NIGHTS, windowsNights = WINDOWS_NIGHTS, draft = LINUX_DRAFTS[0],
                                     claimed = null, log = line => console.log(line)}) {
  if (!LINUX_DRAFTS.includes(draft)) stop('unknown Linux candidate draft');
  plainHome(nights); plainHome(windowsNights);
  const readNight = dir => io.exec('ssh', [...STUDIO, `cat ${dir}/$(cat ${dir}/LAST-PASS)/result.json`]);
  const shown = readNight(nights);
  if (shown.status !== 0) stop('the Mac Studio has no passing Linux night to release');
  let night;
  try { night = JSON.parse(shown.stdout); } catch { stop('the night\'s record is not readable'); }
  const problem = linuxNightProblem(night);
  if (problem) stop(problem);

  // The draft must still hold the night's four tarballs, byte for byte.
  const view = io.exec('gh', ['release', 'view', draft, '--repo', REPO, '--json', 'assets']);
  let assets;
  try { assets = view.status === 0 ? JSON.parse(view.stdout).assets ?? [] : null; } catch { assets = null; }
  if (!assets) stop('GitHub did not show the Linux candidate draft');
  for (const kind of ['proof', 'release']) for (const arch of ARCHES) {
    const c = night.candidates[kind][arch];
    if (assets.find(a => a.name === c.asset)?.digest !== `sha256:${c.tarSha256}`) stop('the draft does not hold the night\'s beta tarballs');
  }

  const version = night.version, work = path.join(records, version);
  if (fs.existsSync(work)) stop('a work folder for this version already exists');

  // The record is checked before anything is claimed.
  const last = ledger.builds.filter(b => !b.proofOnly).at(-1);
  const pin = kind => Object.fromEntries(ARCHES.map(arch => [arch, {id: night.candidates[kind][arch].id, tarSha256: night.candidates[kind][arch].tarSha256}]));
  const release = {schema: 1, version, build: night.build, previousBuild: last?.build ?? 0, proofBuild: night.proofBuild,
    sourceCommit: night.sourceCommit, tag: `chromium-beta-linux-${version}`, prerelease: true, makeLatest: false,
    candidates: pin('release'), proofCandidates: pin('proof')};
  validateLinuxRelease(release, ledger);

  // B-1 then B, for this commit: a number held for other source, or below a
  // later claim, stops here before anything is written.
  if (draft !== LINUX_DRAFTS[0]) log('A rehearsal claims no build number.');
  else {
    if (typeof io.claim !== 'function') stop('no build claim helper');
    for (const [build, purpose] of [[night.proofBuild, 'proof'], [night.build, 'release']]) {
      const made = io.claim({build, sourceCommit: night.sourceCommit, platforms: ['linux'], purpose});
      log(made.created ? `Claimed build ${build} (${purpose}) on chromium/next (${made.commit}).` : `Build ${build} was already claimed for this source on chromium/next.`);
    }
    const windows = readNight(windowsNights);
    let windowsNight = null;
    try { windowsNight = windows.status === 0 ? JSON.parse(windows.stdout) : null; } catch { windowsNight = null; }
    if (windowsNight?.status === 'pass' && Number.isInteger(windowsNight.build) && windowsNight.build < night.proofBuild && !(claimed?.(windowsNight.build)))
      log(`The Windows night with build ${windowsNight.build} can't be released after this (a lower number claimed later is refused); the next Windows night takes a higher one.`);
  }

  const commits = last?.sourceCommit ? io.exec('git', ['-C', ROOT, 'log', '--oneline', '--no-merges', `${last.sourceCommit}..${night.sourceCommit}`]) : {status: 0, stdout: ''};
  if (commits.status !== 0) stop('could not list the commits since the last Linux release');

  fs.mkdirSync(records, {recursive: true, mode: 0o700});
  const staged = fs.mkdtempSync(path.join(records, '.prep-'));
  let placed = false;
  try {
    fs.chmodSync(staged, 0o700);
    fs.writeFileSync(path.join(staged, 'linux-release.json'), JSON.stringify(release, null, 2) + '\n', {mode: 0o600});
    fs.writeFileSync(path.join(staged, 'release-notes.md'),
      `DRAFT, for the owner to rewrite and approve before the draft stage.\n\nFrom night ${night.stamp}. Commits since ${last ? `build ${last.build}` : 'the first build'}:\n\n${commits.stdout}`, {mode: 0o600});
    load(staged);
    fs.renameSync(staged, work);
    placed = true;
    const current = path.join(records, 'CURRENT');
    fs.writeFileSync(current + '.tmp', work + '\n');
    fs.renameSync(current + '.tmp', current);
  } catch (error) {
    fs.rmSync(placed ? work : staged, {recursive: true, force: true});
    fs.rmSync(path.join(records, 'CURRENT.tmp'), {force: true});
    throw error;
  }
  return {work, sha256: sha256(fs.readFileSync(path.join(work, 'linux-release.json')))};
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const arg = name => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : null; };
  const records = path.resolve(arg('--records') ?? path.join(os.homedir(), 'Projects/Blanc/records/linux-release'));
  const io = {
    exec(command, args) {
      const result = spawnSync(command, args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
      return {status: result.error ? -1 : result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? ''};
    },
    claim: entry => claimExact(entry, {root: ROOT, git: 'git', remote: 'origin', branch: 'chromium/next'}),
  };
  // Whether a build is claimed at chromium/next's tip (for the Windows warning only).
  const claimed = build => {
    const shown = spawnSync('git', ['-C', ROOT, 'show', 'origin/chromium/next:chromium/release/build-reservations.json'], {encoding: 'utf8'});
    try { return (JSON.parse(shown.stdout).sequences?.['desktop-158'] ?? []).some(entry => entry.build === build); } catch { return true; }
  };
  try {
    const ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'chromium/release/linux-ledger.json'), 'utf8'));
    const {work} = prepareLinuxRelease({io, records, ledger, nights: arg('--nights') ?? NIGHTS, draft: arg('--draft') ?? LINUX_DRAFTS[0], claimed});
    console.log(`Prepared ${work}. Rewrite release-notes.md for the owner's approval, then run the linux-release.mjs stages.`);
  } catch (error) {
    console.error(`linux-beta-prep stopped: ${reason(error)}.`);
    process.exitCode = 1;
  }
}
