#!/usr/bin/env node
// The desktop night's hold on the Linux candidate draft (docs/superpowers/plans/
// 2026-12-01-linux-nightly.md, Task 2). The draft already has one lock asset
// per architecture, which ship-candidate.sh and the signing command take
// (owner/repository-common.sh with_candidate_lock) and which GitHub refuses to
// upload twice. A night's hold is both of them, x64 first, each holding JSON
// that names the hold's owner; those commands then refuse until it lets go. A
// lock that isn't that JSON is a person's command at work: the night skips it
// and never deletes it. Unlike Windows, the night holds the draft only while it
// writes.
//
//   node chromium/linux/draft-hold.mjs [--draft TAG] status | release OWNER | break --confirm [--records ~/DIR]
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {REPO, assertDraft, gh, tempFile, newOwner, studioNightAlive, clearStudioNightLock, realIO} from '../windows/draft-hold.mjs';
import {ASSET_NAME} from './candidate.mjs';
import {ARCHES, nightlyPrototypeAsset, rerunAsset} from '../release/daily/linux-nightly-rules.mjs';

export const LINUX_DRAFTS = Object.freeze(['fork-linux-candidate', 'fork-linux-candidate-rehearsal']);
export const LOCK_ASSETS = Object.freeze(ARCHES.map(arch => `blanc-linux-${arch}-candidate.lock`));
const LINUX_STUDIO_RECORDS = '~/Projects/Blanc/records/nightly/windows';

function linuxDraft(draft) {
  if (!LINUX_DRAFTS.includes(draft)) throw new Error('That is not a Linux candidate draft.');
  return draft;
}
// The night's own names: its prototypes, its rerun lists and beta tarballs.
function nightName(name) {
  if (ARCHES.some(arch => name === nightlyPrototypeAsset(arch) || name === rerunAsset(arch))) return true;
  const beta = /^blanc-linux-beta-(x64|arm64)-([1-9][0-9]{0,3})-candidate\.tar\.gz$/.exec(name);
  return Boolean(beta) && ASSET_NAME(beta[1], 'beta', Number(beta[2])) === name;
}
function listAssets(io, draft) {
  return JSON.parse(gh(io, ['release', 'view', draft, '--repo', REPO, '--json', 'assets'], 'GitHub did not list the draft\'s assets') || '{}').assets ?? [];
}

// null when neither lock asset exists. Otherwise {owners: {x64, arm64}, kind,
// note, startedAt, foreign, assets}: foreign when a lock isn't the night's JSON,
// or the two name different owners. A lock that can't be read is an error.
export function readLinuxHold(io, draft) {
  linuxDraft(draft);
  const found = listAssets(io, draft).filter(a => LOCK_ASSETS.includes(a.name));
  if (!found.length) return null;
  const owners = {}, bodies = [];
  let foreign = false;
  for (const asset of found) {
    const body = io.exec('gh', ['api', '-H', 'Accept: application/octet-stream', asset.apiUrl]);
    if (body.status !== 0) throw new Error('A Linux draft lock is not readable.');
    let parsed = null;
    try { parsed = JSON.parse(body.stdout); } catch { parsed = null; }
    if (!parsed || typeof parsed.owner !== 'string' || !/^[0-9a-f]{32}$/.test(parsed.owner)) foreign = true;
    else { owners[asset.name.includes('arm64') ? 'arm64' : 'x64'] = parsed.owner; bodies.push(parsed); }
  }
  if (new Set(Object.values(owners)).size > 1) foreign = true;
  const first = bodies[0] ?? {};
  return {owners, kind: first.kind ?? null, note: first.note ?? null, startedAt: first.startedAt ?? null, foreign,
    assets: found.map(a => ({name: a.name, apiUrl: a.apiUrl}))};
}
const ownedBy = (hold, owner) => Boolean(hold) && !hold.foreign && Boolean(owner) &&
  LOCK_ASSETS.length === hold.assets.length && hold.owners.x64 === owner && hold.owners.arm64 === owner;

function deleteOwnLocks(io, draft, owner) {
  // Each lock goes only while it still names |owner|, by the URL it was read from.
  const hold = readLinuxHold(io, draft);
  if (!hold) return;
  for (const asset of hold.assets) {
    const arch = asset.name.includes('arm64') ? 'arm64' : 'x64';
    if (hold.owners[arch] !== owner) continue;
    if (io.exec('gh', ['api', '-X', 'DELETE', asset.apiUrl]).status !== 0) throw new Error('Could not remove a Linux draft lock; try again.');
  }
}

export function acquireLinuxHold(io, kind, note, draft, owner = newOwner()) {
  linuxDraft(draft);
  if (!['nightly', 'release', 'manual'].includes(kind)) throw new Error('Unknown hold kind.');
  if (!/^[0-9a-f]{32}$/.test(owner)) throw new Error('A hold owner is 32 hex digits.');
  assertDraft(io, draft);
  const body = JSON.stringify({kind, owner, startedAt: new Date().toISOString(), note}) + '\n';
  for (const name of LOCK_ASSETS) {
    const {dir, file} = tempFile(name, body);
    try {
      // GitHub refuses an existing name, so only one taker succeeds; the readback decides.
      io.exec('gh', ['release', 'upload', draft, file, '--repo', REPO]);
    } finally { fs.rmSync(dir, {recursive: true, force: true}); }
    const hold = readLinuxHold(io, draft);
    const arch = name.includes('arm64') ? 'arm64' : 'x64';
    if (hold?.owners?.[arch] !== owner) {
      try { deleteOwnLocks(io, draft, owner); } catch { /* the owner's lock stays; break clears it */ }
      throw new Error('The Linux candidate draft is held by someone else; not taken.');
    }
  }
  if (!ownedBy(readLinuxHold(io, draft), owner)) {
    try { deleteOwnLocks(io, draft, owner); } catch { /* as above */ }
    throw new Error('The Linux candidate draft is held by someone else; not taken.');
  }
  return {owner};
}

export function releaseLinuxHold(io, owner, draft) {
  linuxDraft(draft);
  assertDraft(io, draft);
  const hold = readLinuxHold(io, draft);
  if (!hold || !owner || !Object.values(hold.owners).includes(owner)) return false;
  deleteOwnLocks(io, draft, owner);
  return true;
}

function checkOwner(io, owner, draft) {
  assertDraft(io, draft);
  if (!ownedBy(readLinuxHold(io, draft), owner)) throw new Error('The Linux candidate draft is held by another owner, or not held; nothing written.');
}

// A large tarball's upload can drop partway (December 15, 2026: the arm64
// prototype's, with no GitHub incident). --clobber makes another try safe.
export const UPLOAD_ATTEMPTS = 3;
const UPLOAD_PAUSE_SECONDS = '30';
// gh's own words for the night's record: printable, one line, and when long,
// its start (where gh names the error) and its end.
const ghWords = text => {
  const line = String(text ?? '').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return line.length <= 480 ? line : `${line.slice(0, 240)} … ${line.slice(-236)}`;
};

export function uploadUnderLinuxHold(io, owner, file, name, draft) {
  linuxDraft(draft);
  if (!nightName(name)) throw new Error('That is not a name the night writes to the Linux draft.');
  const {dir, file: named} = tempFile(name);
  try {
    (io.copyFile ?? fs.copyFileSync)(file, named);
    let last = null;
    for (let attempt = 1; attempt <= UPLOAD_ATTEMPTS; attempt++) {
      if (attempt > 1) io.exec('sleep', [UPLOAD_PAUSE_SECONDS]);
      checkOwner(io, owner, draft);
      last = io.exec('gh', ['release', 'upload', draft, named, '--repo', REPO, '--clobber']);
      if (last.status === 0) return;
    }
    const error = new Error(`Could not upload to the Linux candidate draft after ${UPLOAD_ATTEMPTS} tries.`);
    error.detail = `${name}: ${ghWords(last.stderr) || `gh exited ${last.status}`}`;
    throw error;
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}

export function deleteUnderLinuxHold(io, owner, name, draft) {
  linuxDraft(draft);
  if (!nightName(name)) throw new Error('That is not a name the night writes to the Linux draft.');
  checkOwner(io, owner, draft);
  const asset = listAssets(io, draft).find(a => a.name === name);
  if (!asset) return;
  if (io.exec('gh', ['api', '-X', 'DELETE', asset.apiUrl]).status !== 0 || listAssets(io, draft).some(a => a.name === name))
    throw new Error('Could not delete the asset; try again.');
}

// For a person: removes a dead night's hold. A person's lock is never the night's to remove.
export function breakLinuxHold(io, {nightAlive, clearNightLock = null}, draft) {
  linuxDraft(draft);
  assertDraft(io, draft);
  const hold = readLinuxHold(io, draft);
  if (!hold) {
    if (clearNightLock && !nightAlive()) clearNightLock();
    return null;
  }
  if (hold.foreign) throw new Error('A lock a person\'s command holds stays; it is not the night\'s.');
  if (hold.kind === 'nightly' && nightAlive()) throw new Error('The night is still running on the Mac Studio; its hold stays.');
  if (hold.kind === 'nightly' && clearNightLock) clearNightLock();
  for (const asset of hold.assets)
    if (io.exec('gh', ['api', '-X', 'DELETE', asset.apiUrl]).status !== 0) throw new Error('Could not remove the hold.');
  return {kind: hold.kind, note: hold.note, startedAt: hold.startedAt};
}

function main() {
  const argv = process.argv.slice(2);
  const option = name => { const at = argv.indexOf(name); if (at < 0) return null; const value = argv[at + 1]; argv.splice(at, 2); return value; };
  const draft = linuxDraft(option('--draft') ?? LINUX_DRAFTS[0]);
  const records = option('--records') ?? LINUX_STUDIO_RECORDS;
  const [command, ...rest] = argv;
  const io = realIO();
  if (command === 'status' && rest.length === 0) {
    const hold = readLinuxHold(io, draft);
    console.log(!hold ? 'not held' : hold.foreign ? 'held by a person\'s ship or sign command' : JSON.stringify({kind: hold.kind, startedAt: hold.startedAt, note: hold.note}));
  } else if (command === 'release' && rest.length === 1) {
    if (!releaseLinuxHold(io, rest[0], draft)) throw new Error('Not released: the draft is not held by that owner.');
    console.log('released');
  } else if (command === 'break' && rest.length === 1 && rest[0] === '--confirm') {
    const broken = breakLinuxHold(io, {nightAlive: () => studioNightAlive(io, records), clearNightLock: () => clearStudioNightLock(io, records)}, draft);
    console.log(broken ? `Removed: ${JSON.stringify(broken)}` : 'not held');
  } else {
    throw new Error('Usage: draft-hold.mjs [--draft TAG] status | release OWNER | break --confirm [--records ~/DIR]');
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try { main(); } catch (error) { console.error(`linux draft-hold: ${error.message}`); process.exitCode = 1; }
}
