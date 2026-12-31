'use strict';

// Who is offered Blanc 2 from inside Blanc 1 (spec 2026-12-28): at once for
// people who ask, by share for everyone else, and never while it is paused.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseOffer, decide, offerUrl, ASK_AGAIN_MS } = require('../../src/main/blanc-2-offer');

const SHA = `${'A'.repeat(86)}==`;
const RELEASE = 'https://github.com/bnfy/blanc/releases/download/v2.0.0/';
const file = (o = {}) => ({ url: `${RELEASE}Blanc-2.0.0-mac-arm64.zip`, size: 9, sha512: SHA, ...o });
const mac = (o = {}) => JSON.stringify({ schema: 1, version: '2.0.0', share: 10, signIns: true, passkeys: true, file: file(), ...o });
const parseMac = (o) => parseOffer(mac(o), { platform: 'darwin' });
const offer = parseMac();
const NOW = 1e12;
const DAY = 24 * 60 * 60 * 1000;
const ask = (o = {}) => decide({
  offer, platform: 'darwin', arch: 'arm64', translated: false, asked: false, place: 50, declinedAt: 0, now: NOW, ...o,
});

test('a good offer is read whole', () => {
  assert.deepEqual(offer, { version: '2.0.0', share: 10, signIns: true, passkeys: true, file: file(), packages: null });
});

test('asking gets Blanc 2 whatever the share; waiting takes your turn', () => {
  assert.deepEqual(ask({ asked: true, place: 99 }), { action: 'download' });
  assert.deepEqual(ask({ place: 10 }), { action: 'none', reason: 'not-your-turn' });
  assert.deepEqual(ask({ place: 9 }), { action: 'download' });
  assert.deepEqual(ask({ offer: parseMac({ share: 100 }), place: 99 }), { action: 'download' });
});

test('a share of 0 stops everyone, people who ask included', () => {
  assert.deepEqual(ask({ offer: parseMac({ share: 0 }), asked: true, place: 0 }), { action: 'none', reason: 'paused' });
});

test('no offer is no offer', () => {
  assert.deepEqual(ask({ offer: null, asked: true }), { action: 'none', reason: 'no-offer' });
});

test('Intel Macs are never offered it; an Intel build on Apple silicon is', () => {
  assert.deepEqual(ask({ arch: 'x64', asked: true }), { action: 'none', reason: 'intel' });
  assert.deepEqual(ask({ arch: 'x64', translated: true, asked: true }), { action: 'download' });
  assert.deepEqual(ask({ platform: 'win32', arch: 'x64', asked: true }), { action: 'download' });
});

test('Not Now lasts a week, and a clock set back does not extend it', () => {
  assert.equal(ASK_AGAIN_MS, 7 * DAY);
  assert.deepEqual(ask({ place: 0, declinedAt: NOW - 6 * DAY }), { action: 'none', reason: 'declined' });
  assert.equal(ask({ place: 0, declinedAt: NOW - 7 * DAY }).action, 'download');
  assert.equal(ask({ place: 0, declinedAt: NOW + DAY }).action, 'download');
  assert.equal(ask({ asked: true, declinedAt: NOW }).action, 'download');
});

const DEB = `${RELEASE}blanc_161.0.8219.990-1_amd64.deb`;
const RPM = `${RELEASE}blanc-161.0.8219.990-1.x86_64.rpm`;

test('Linux gets instructions, not a download', () => {
  const linux = (packages, more) => parseOffer(JSON.stringify({ schema: 1, version: '2.0.0', share: 100, signIns: false, passkeys: true, packages, ...more }), { platform: 'linux' });
  const good = linux({ deb: DEB, rpm: RPM });
  assert.equal(good.file, null);
  assert.deepEqual(good.packages, { deb: DEB, rpm: RPM });
  assert.deepEqual(ask({ offer: good, platform: 'linux', arch: 'x64', asked: true }), { action: 'instructions' });
  assert.equal('commands' in linux({ deb: DEB, rpm: RPM }, { commands: { deb: 'rm -rf ~', rpm: 'x' } }), false, 'the website names packages, never a command');
  for (const packages of [
    undefined, {}, { deb: DEB }, { rpm: RPM }, { deb: RPM, rpm: DEB },
    { deb: DEB.replace('990', '991'), rpm: RPM }, // two different builds
    { deb: DEB.replace('blanc_', 'blanc-beta_'), rpm: RPM },
    { deb: DEB.replace('bnfy/blanc', 'someone/blanc'), rpm: RPM },
    { deb: DEB.replace('v2.0.0', 'v2;id'), rpm: RPM }, { deb: DEB.replace('v2.0.0', '$(id)'), rpm: RPM }, { deb: DEB.replace('v2.0.0', "v'2"), rpm: RPM },
    { deb: `${DEB} && id`, rpm: RPM }, { deb: DEB.replace('https', 'http'), rpm: RPM },
  ]) assert.equal(linux(packages), null, JSON.stringify(packages));
});

test('a damaged offer is no offer', () => {
  const read = (text) => parseOffer(text, { platform: 'darwin' });
  for (const text of ['', '{', '[]', 'null', '"x"', null, undefined, `${mac()}${' '.repeat(16 * 1024)}`]) assert.equal(read(text), null, String(text).slice(0, 20));
  const bad = [
    { schema: 2 }, { version: '1.58.0' }, { version: '2.0' }, { version: 2 }, { share: -1 }, { share: 101 }, { share: 10.5 }, { share: '10' },
    { signIns: undefined }, { passkeys: 'yes' }, { file: undefined }, { file: file({ size: 0 }) }, { file: file({ size: '9' }) }, { file: file({ sha512: 'AAAA' }) },
  ];
  for (const change of bad) assert.equal(parseMac(change), null, JSON.stringify(change));
});

test('files come only from Blanc\'s own releases, in the kind the platform installs', () => {
  const at = (url, platform = 'darwin', fileOrigin) => parseOffer(mac({ file: file({ url }) }), { platform, fileOrigin });
  assert.ok(at(`${RELEASE}Blanc-2-Move-2.0.0.exe`, 'win32'));
  for (const url of [
    `${RELEASE}Blanc-2.0.0-mac-arm64.zip`.replace('https:', 'http:'),
    `${RELEASE}Blanc-2.0.0-mac-arm64.zip`.replace('github.com', 'github.com.evil.test'),
    `${RELEASE}Blanc-2.0.0-mac-arm64.zip`.replace('//', '//user@'),
    `${RELEASE}Blanc-2.0.0-mac-arm64.zip`.replace('github.com', 'github.com:8443'),
    `${RELEASE}Blanc-2.0.0-mac-arm64.zip`.replace('bnfy/blanc', 'someone/blanc'),
    `${RELEASE}../../../../../someone/blanc/releases/download/v2.0.0/Blanc-2.0.0-mac-arm64.zip`,
    `${RELEASE}Blanc-2.0.0-mac-arm64.zip?x=1`, `${RELEASE}Blanc-2.0.0-mac-arm64.zip#x`,
    `${RELEASE}Blanc-2-Move-2.0.0.exe`, `${RELEASE}Blanc-2.0.0-mac.zip`, 'not a url', 7,
  ]) assert.equal(at(url), null, String(url));
  assert.equal(at(`${RELEASE}Blanc-2.0.0-mac-arm64.zip`, 'win32'), null, 'Windows takes no ZIP');
});

test('the file is the version the offer names, never an older Blanc under its name', () => {
  const windows = (name, version = '2.0.0') => parseOffer(mac({ version, file: file({ url: `${RELEASE}${name}` }) }), { platform: 'win32' });
  assert.ok(windows('Blanc-2-Move-2.0.0.exe'));
  for (const name of ['Blanc-Setup-1.50.0.exe', 'Blanc-Setup-2.0.0.exe', 'Blanc-2-Move-2.0.1.exe', 'Blanc-2-Move-12.0.0.exe', 'Blanc-2-Move-2.0.0.1.exe', 'Blanc-2-Move-2x0x0.exe', 'Blanc-Beta-Setup-2.0.0.exe']) {
    assert.equal(windows(name), null, name);
  }
  const onMac = (name) => parseMac({ file: file({ url: `${RELEASE}${name}` }) });
  assert.ok(onMac('Blanc-2.0.0-mac-arm64.zip'));
  for (const name of ['Blanc-1.50.0-arm64-mac.zip', 'Blanc-1.50.0-2.0.0-arm64.zip', 'Blanc-2.0.01-mac-arm64.zip', 'Blanc-2x0x0-mac-arm64.zip']) assert.equal(onMac(name), null, name);
});

test('a rehearsal may name one other origin, and only that one', () => {
  const at = (url, fileOrigin) => parseOffer(mac({ file: file({ url }) }), { platform: 'darwin', fileOrigin });
  assert.ok(at('http://127.0.0.1:4810/Blanc-2.0.0-mac-arm64.zip', 'http://127.0.0.1:4810'));
  assert.equal(at('http://127.0.0.1:4811/Blanc-2.0.0-mac-arm64.zip', 'http://127.0.0.1:4810'), null);
  assert.equal(at(`${RELEASE}Blanc-2.0.0-mac-arm64.zip`, 'http://127.0.0.1:4810'), null);
});

test('each platform has its own address', () => {
  assert.equal(offerUrl('darwin'), 'https://blanc.day/updates/blanc-2/mac.json');
  assert.equal(offerUrl('win32'), 'https://blanc.day/updates/blanc-2/windows.json');
  assert.equal(offerUrl('linux'), 'https://blanc.day/updates/blanc-2/linux.json');
  assert.equal(offerUrl('freebsd'), null);
});
