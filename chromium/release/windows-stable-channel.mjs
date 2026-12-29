#!/usr/bin/env node
// The releases Blanc for Windows (the release channel) is offered, in
// cloudflare/update-worker/src/stable.json, beside Blanc Beta's release.json.
// The rules for who gets one are the update server's own (src/stable.js). A
// change needs no key and no new build, and takes effect when the Worker is
// deployed.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {releaseData} from './windows-release-data.mjs';
import {validateStable} from '../../cloudflare/update-worker/src/stable.js';
import {compareVersions} from '../../cloudflare/update-worker/src/versions.js';

export const STABLE_FILE = 'cloudflare/update-worker/src/stable.json';
// Enough for new installations to fall back on while the newest is paused.
const KEPT = 3;
const check = (ok, message) => { if (!ok) throw Error(message); };
const percent = value => { check(/^\d{1,3}$/.test(String(value)) && Number(value) <= 100, 'the rollout must be from 0 to 100'); return Number(value); };

// |record| is the signed package's package.json, as for a beta.
export function addRelease(data, record, rollout, options) {
  validateStable(data);
  const {appId: _beta, ...release} = releaseData(record, options);
  const taken = [...data.releases.map(r => r.version), ...data.withdrawn];
  check(taken.every(v => compareVersions(release.version, v) > 0), 'the version must be higher than every one offered or withdrawn before');
  return validateStable({...data, releases: [{...release, rollout: percent(rollout)}, ...data.releases].slice(0, KEPT)});
}
export function setRollout(data, rollout) {
  validateStable(data);
  const [newest, ...older] = data.releases;
  check(newest, 'there is no release yet');
  check(!data.withdrawn.includes(newest.version), `${newest.version} was withdrawn; publish another`);
  return validateStable({...data, releases: [{...newest, rollout: percent(rollout)}, ...older]});
}
// Stops a release and puts the people running it first in line for its replacement.
export function withdraw(data, version) {
  validateStable(data);
  check(data.releases.some(r => r.version === version), `${version} isn't one of the releases on offer`);
  return validateStable({...data,
    releases: data.releases.map(r => r.version === version ? {...r, rollout: 0} : r),
    withdrawn: [...new Set([...data.withdrawn, version])].sort(compareVersions)});
}
export const describe = ({releases, withdrawn}) => [
  ...releases.map(r => `Blanc ${r.version}: ${withdrawn.includes(r.version) ? 'withdrawn' : `offered to ${r.rollout}%`}`),
  ...(releases.length ? [] : ['No release of Blanc for Windows yet']),
  `Withdrawn versions: ${withdrawn.join(', ') || 'none'}`].join('\n');

const USAGE = `usage: windows-stable-channel.mjs show FILE
       windows-stable-channel.mjs release FILE PACKAGE_JSON PERCENT
       windows-stable-channel.mjs rollout FILE PERCENT   (0 pauses)
       windows-stable-channel.mjs withdraw FILE VERSION`;
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const [command, file, ...rest] = process.argv.slice(2);
    check(file && rest.length === {show: 0, release: 2, rollout: 1, withdraw: 1}[command], USAGE);
    const data = validateStable(JSON.parse(fs.readFileSync(file, 'utf8')));
    const next = command === 'release' ? addRelease(data, JSON.parse(fs.readFileSync(rest[0], 'utf8')), rest[1])
      : command === 'rollout' ? setRollout(data, rest[0]) : command === 'withdraw' ? withdraw(data, rest[0]) : data;
    if (next !== data) fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
    console.log(describe(next));
    if (next !== data) console.log(`${file} changed. Nothing changes for anyone until the Worker is deployed.`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
