#!/usr/bin/env node
// The update feed of Blanc for macOS (the release channel), beside Blanc
// Beta's (policy.mjs, appcast.mjs), whose rules it doesn't share. The browser's
// half is blanc/browser/mac/stable_update_policy.h. The feed is unsigned and the
// disk image is signed, so a change of rollout needs no key and no new build.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifyEdDSA} from './appcast.mjs';

export const FEED = 'https://blanc.day/updates/mac/arm64.xml';
export const FEED_FILE = 'site/public/updates/mac/arm64.xml';
export const FIRST_BUILD = 2000;
const check = (ok, message) => { if (!ok) throw Error(message); };
const isBuild = value => Number.isInteger(value) && value >= FIRST_BUILD && value <= 99999;

export const assetName = ({version, rollback}) => `Blanc-${version}${rollback ? '-arm64.dmg' : '-mac-arm64.dmg'}`;
export const assetURL = update => `https://github.com/bnfy/blanc/releases/download/v${update.version}/${assetName(update)}`;

// One release: {version, build, length, signature, rollout, withdrawnBuilds,
// rollback}. `rollback` is an Electron Blanc (1.x) that replaces a withdrawn
// 2.x; Sparkle refuses a lower build number, so it carries the next one.
export function validate(update) {
  const {version, build, length, signature, rollout, withdrawnBuilds, rollback} = update;
  check(typeof rollback === 'boolean', 'rollback must be true or false');
  check(/^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/.test(version), 'the version must be X.Y.Z');
  const major = Number(version.split('.')[0]);
  check(rollback ? major === 1 : major >= 2, rollback ? 'a rollback is a 1.x Electron Blanc' : 'a release is 2.0.0 or later');
  check(isBuild(build), 'the build must be from 2000 to 99999');
  check(Number.isInteger(length) && length > 0, 'the disk image is empty');
  check(typeof signature === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(signature), 'the disk image needs its EdDSA signature');
  check(Number.isInteger(rollout) && rollout >= 0 && rollout <= 100, 'the rollout must be from 0 to 100');
  check(Array.isArray(withdrawnBuilds) && withdrawnBuilds.every(isBuild) &&
    withdrawnBuilds.every((value, i) => !i || value > withdrawnBuilds[i - 1]), 'withdrawn builds must be ascending build numbers');
  check(!withdrawnBuilds.some(value => value > build), 'a withdrawn build is newer than this release');
  check(!withdrawnBuilds.includes(build) || rollout === 0, 'a withdrawn release must have rollout 0');
  check(!rollback || withdrawnBuilds.length > 0, 'a rollback names the builds it replaces');
  return update;
}

export function feed(update) {
  const {version, build, length, signature, rollout, withdrawnBuilds, rollback} = validate(update);
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" xmlns:blanc="https://blanc.day/ns/updates">
  <channel>
    <title>Blanc for macOS</title>
    <link>${FEED}</link>
    <description>Blanc updates</description>
    <item>
      <title>Blanc ${version}</title>
      <sparkle:version>${build}</sparkle:version>
      <sparkle:shortVersionString>${version}</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>13.0</sparkle:minimumSystemVersion>
      <blanc:rollout>${rollout}</blanc:rollout>
      <blanc:withdrawnBuilds>${withdrawnBuilds.join(',')}</blanc:withdrawnBuilds>
      <blanc:rollback>${rollback ? 'yes' : 'no'}</blanc:rollback>
      <enclosure url="${assetURL({version, rollback})}" length="${length}" type="application/octet-stream" sparkle:edSignature="${signature}" />
    </item>
  </channel>
</rss>
`;
}

// Only a feed this file wrote: it is read back, written again and compared.
export function parse(xml) {
  const one = pattern => {
    const found = [...xml.matchAll(pattern)];
    check(found.length === 1, 'not a Blanc for macOS feed');
    return found[0][1];
  };
  const withdrawn = one(/<blanc:withdrawnBuilds>([\d,]*)<\/blanc:withdrawnBuilds>/g);
  const update = {
    version: one(/<sparkle:shortVersionString>([\d.]+)<\/sparkle:shortVersionString>/g),
    build: Number(one(/<sparkle:version>(\d+)<\/sparkle:version>/g)),
    length: Number(one(/ length="(\d+)"/g)),
    signature: one(/ sparkle:edSignature="([^"]+)"/g),
    rollout: Number(one(/<blanc:rollout>(\d+)<\/blanc:rollout>/g)),
    withdrawnBuilds: withdrawn ? withdrawn.split(',').map(Number) : [],
    rollback: one(/<blanc:rollback>(yes|no)<\/blanc:rollback>/g) === 'yes',
  };
  check(feed(update) === xml, 'the feed differs from the one this tool writes');
  return update;
}

// The feed for a new release: later than the one it replaces, which keeps its
// withdrawn builds named for anyone still running them.
export function release(previous, {version, build, rollout, withdraw = [], rollback = false}, bytes, signature, publicKey) {
  verifyEdDSA(bytes, signature, publicKey);
  const before = previous ? parse(previous) : null;
  check(!before || build > before.build, 'the build must be higher than the last one offered');
  const withdrawnBuilds = [...new Set([...(before?.withdrawnBuilds ?? []), ...withdraw])].sort((a, b) => a - b);
  return feed({version, build, length: bytes.length, signature, rollout, withdrawnBuilds, rollback});
}
// Widen, narrow or pause (0) the release on offer.
export const setRollout = (xml, rollout) => {
  const update = parse(xml);
  check(!update.withdrawnBuilds.includes(update.build), 'this release was withdrawn; publish another');
  return feed({...update, rollout});
};
// Stop the release on offer and tell the people who have it.
export const withdraw = xml => {
  const update = parse(xml);
  return feed({...update, rollout: 0, withdrawnBuilds: [...new Set([...update.withdrawnBuilds, update.build])].sort((a, b) => a - b)});
};

const USAGE = `usage: stable-channel.mjs show FEED
       stable-channel.mjs rollout FEED PERCENT   (0 pauses)
       stable-channel.mjs withdraw FEED`;
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const [command, file, value, ...rest] = process.argv.slice(2);
    check(file && !rest.length && ({show: !value, withdraw: !value, rollout: /^\d{1,3}$/.test(value ?? '')})[command], USAGE);
    const xml = fs.readFileSync(file, 'utf8');
    const next = command === 'rollout' ? setRollout(xml, Number(value)) : command === 'withdraw' ? withdraw(xml) : xml;
    const {version, build, rollout, withdrawnBuilds} = parse(next);
    if (next !== xml) fs.writeFileSync(file, next);
    console.log(`Blanc ${version} (build ${build}): offered to ${rollout}%; withdrawn builds: ${withdrawnBuilds.join(', ') || 'none'}`);
    if (next !== xml) console.log(`${file} changed. Nothing changes for anyone until the website is deployed.`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
