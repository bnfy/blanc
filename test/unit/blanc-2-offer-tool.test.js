'use strict';

// scripts/blanc-2-offer.mjs writes the file Blanc 1 reads: only offers Blanc 1
// would accept, always paused at first, and only the share changes after that.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseOffer } = require('../../src/main/blanc-2-offer');

const TOOL = path.join(__dirname, '..', '..', 'scripts', 'blanc-2-offer.mjs');
const RELEASE = 'https://github.com/bnfy/blanc/releases/download/v2.0.0/';
const EXE = 'Blanc-2-Move-2.0.0.exe';
const BYTES = Buffer.from('the installer');
const CHOICES = ['--sign-ins', '--passkeys'];

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-2-offer-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'site');
  const exe = path.join(root, EXE);
  fs.writeFileSync(exe, BYTES);
  const run = (...args) => {
    const result = spawnSync(process.execPath, [TOOL, ...args, '--dir', dir], { encoding: 'utf8' });
    return { ok: result.status === 0, out: result.stdout, err: result.stderr };
  };
  const file = (name) => path.join(dir, `${name}.json`);
  const read = (name) => fs.readFileSync(file(name), 'utf8');
  const set = (...more) => run('set', 'windows', '--version', '2.0.0', '--file', exe, '--url', `${RELEASE}${EXE}`, ...(more.length ? more : CHOICES));
  return { root, dir, exe, run, set, read, file };
}

test('a new offer is paused and carries the real file\'s size and hash', (t) => {
  const { set, read, dir } = setup(t);
  const result = set();
  assert.ok(result.ok, result.err);
  assert.deepEqual(parseOffer(read('windows'), { platform: 'win32' }), {
    version: '2.0.0', share: 0, signIns: true, passkeys: true, commands: null,
    file: { url: `${RELEASE}${EXE}`, size: BYTES.length, sha512: createHash('sha512').update(BYTES).digest('base64') },
  });
  assert.deepEqual(fs.readdirSync(dir), ['windows.json'], 'no temporary file is left');
});

test('what does not come along can be said', (t) => {
  const { set, read } = setup(t);
  assert.ok(set('--no-sign-ins', '--no-passkeys').ok);
  const offer = parseOffer(read('windows'), { platform: 'win32' });
  assert.equal(offer.signIns, false);
  assert.equal(offer.passkeys, false);
});

test('nobody is promised that sign-ins or passkeys move by leaving a word out', (t) => {
  const { set, file } = setup(t);
  for (const some of [['--sign-ins'], ['--no-passkeys'], ['--share-nothing']]) {
    const result = set(...some);
    assert.equal(result.ok, false);
    if (some[0] !== '--share-nothing') assert.match(result.err, /--no-sign-ins.*--no-passkeys/);
  }
  assert.equal(fs.existsSync(file('windows')), false);
});

test('changing the share changes only that number', (t) => {
  const { set, run, read } = setup(t);
  set('--sign-ins', '--no-passkeys');
  const before = JSON.parse(read('windows'));
  assert.ok(run('share', 'windows', '10').ok);
  assert.deepEqual(JSON.parse(read('windows')), { ...before, share: 10 });
});

test('setting a new version pauses again', (t) => {
  const { set, run, read } = setup(t);
  set();
  run('share', 'windows', '50');
  assert.ok(set().ok);
  assert.equal(JSON.parse(read('windows')).share, 0);
});

test('an offer Blanc 1 would refuse is never written, and the old one stays', (t) => {
  const { set, run, read, exe } = setup(t);
  set();
  const before = read('windows');
  const refused = [
    ['set', 'windows', '--version', '1.58.0', '--file', exe, '--url', `${RELEASE}${EXE}`, ...CHOICES],
    ['set', 'windows', '--version', '2.0.0', '--file', exe, '--url', `https://example.com/${EXE}`, ...CHOICES],
    ['set', 'windows', '--version', '2.0.0', '--file', exe, '--url', `${RELEASE}Blanc-2-Move-2.0.1.exe`, ...CHOICES],
    ['set', 'windows', '--version', '2.0.0', '--file', `${exe}.missing`, '--url', `${RELEASE}${EXE}`, ...CHOICES],
    ['set', 'windows', '--version', '2.0.0', ...CHOICES],
    ['share', 'windows', '101'], ['share', 'windows', '-1'], ['share', 'windows', '10.5'], ['share', 'windows', ''], ['share', 'windows'],
    ['share', 'windows', '10', '--unknown'], ['frob', 'windows'], [],
  ];
  for (const args of refused) {
    const result = run(...args);
    assert.equal(result.ok, false, args.join(' '));
    assert.ok(result.err.trim(), 'it says why');
    assert.equal(read('windows'), before, args.join(' '));
  }
});

test('there is no share to change without an offer, or for an unknown platform', (t) => {
  const { run, dir } = setup(t);
  assert.match(run('share', 'windows', '10').err, /windows has no offer yet/);
  assert.match(run('share', 'android', '10').err, /mac, windows or linux/);
  assert.match(run('share', '../windows', '10').err, /mac, windows or linux/);
  assert.equal(fs.existsSync(dir), false, 'nothing was written');
});

test('Linux carries the commands instead of a file', (t) => {
  const { run, read } = setup(t);
  assert.ok(run('set', 'linux', '--version', '2.0.0', '--deb', 'sudo apt install blanc', '--rpm', 'sudo dnf install blanc', ...CHOICES).ok);
  const offer = parseOffer(read('linux'), { platform: 'linux' });
  assert.deepEqual(offer.commands, { deb: 'sudo apt install blanc', rpm: 'sudo dnf install blanc' });
  assert.equal(offer.share, 0);
});

test('show says where each platform stands', (t) => {
  const { set, run } = setup(t);
  set();
  run('share', 'windows', '25');
  const { ok, out } = run('show');
  assert.ok(ok);
  assert.match(out, /^mac: no offer$/m);
  assert.match(out, /^windows: Blanc 2\.0\.0, share 25$/m);
  assert.match(out, /^linux: no offer$/m);
});

test('the website serves the offer as JSON and lets it change within five minutes', () => {
  const headers = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'public', '_headers'), 'utf8');
  const block = headers.split(/\n(?=\S)/).find((part) => part.startsWith('/updates/blanc-2/*\n'));
  assert.ok(block, 'a rule for the offer files');
  assert.match(block, /^ {2}Content-Type: application\/json$/m);
  assert.match(block, /^ {2}Cache-Control: public, max-age=300, must-revalidate$/m);
});
