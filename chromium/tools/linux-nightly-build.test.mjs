// The Linux night's server phase (docs/superpowers/plans/2026-12-01-linux-nightly.md,
// Task 3): under the bootstrap's checkout lock, apply the lane, then build and
// package both prototypes and B-1 and B of both betas.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {runLinuxNightBuild, defaultLinuxPaths, LINUX_OUTPUTS, reportNightBuild} from '../linux/server/nightly-build.mjs';

const file = rel => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const committed = name => fs.readFileSync(file(`linux/args/${name}.gn`), 'utf8');
const COMMIT = 'c'.repeat(40), PIN = '681cd621e82e606d7536eae8ea2576afb3c7d65c';
const P = {src: '/s/src', tree: '/s/tree', applied: '/s/applied.json', evidence: '/s/ev', gn: '/s/src/buildtools/linux64/gn', node: '/node', lock: '/s/lock'};
const OUT = {BlancLinuxPrototype: 'prototype-x64', BlancLinuxArm64Prototype: 'prototype-arm64', BlancLinuxBeta: 'beta-x64', BlancLinuxArm64Beta: 'beta-arm64'};

function server({guard = {}, lockOwner = 'tok', stamp = '900', protoArgs = null} = {}) {
  const map = {upstream: PIN, upstreamFiles: {'a.cc': sha('patched-a')}, canonicalSha256: {'blanc/x.cc': sha('x')}};
  const files = new Map([
    [P.applied, JSON.stringify(map)],
    [`${P.tree}/chromium/lanes/desktop.json`, JSON.stringify({sourceMap: 'source-map.json'})],
    [`${P.tree}/chromium/source-map.json`, JSON.stringify(map)],
    [`${P.lock}/owner`, `${lockOwner}\n`],
    [`${P.src}/DEPS`, ''],
    [`${P.src}/build/linux/debian_bullseye_arm64-sysroot/.stamp`, stamp],
  ]);
  for (const [out, args] of Object.entries(OUT)) {
    const text = out === 'BlancLinuxPrototype' && protoArgs ? protoArgs : committed(args);
    files.set(`${P.tree}/chromium/linux/args/${args}.gn`, committed(args));
    files.set(`${P.src}/out/${out}/args.gn`, text);
    files.set(`${P.src}/out/${out}/.blanc-build-environment.json`, JSON.stringify({argsSha256: sha(text)}));
  }
  const calls = [];
  const io = {
    read: p => { if (!files.has(p)) throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'}); return String(files.get(p)); },
    readBytes: p => Buffer.from(files.get(p)), remove: p => files.delete(p), write: (p, t) => files.set(p, t),
    exists: p => files.has(p), sha256: p => files.has(p) ? sha(files.get(p)) : null,
    exec(command, args, options = {}) {
      calls.push([command, ...args]);
      if (command === 'git' && args.includes('ls-files')) return {status: 0, stdout: `100644 ${'f'.repeat(40)} 0\t${args.at(-1)}\n`, stderr: ''};
      if (command === 'git' && args.includes('rev-parse')) return {status: 0, stdout: PIN + '\n', stderr: ''};
      if (command === 'git' && args.includes('status')) return {status: 0, stdout: '', stderr: ''};
      if (args.some(a => a.endsWith('apply.py'))) return {status: 0, stdout: JSON.stringify({changes: args.includes('--apply') ? 1 : 0}), stderr: ''};
      if (command === P.gn) return {status: 0, stdout: 'Done.', stderr: ''};
      if (args.some(a => a.endsWith('build.mjs'))) {
        const out = args.find(a => a.startsWith('--out=')).slice(6);
        const mode = ['--check', '--build', '--record-environment'].find(m => args.includes(m));
        const script = guard[`${out} ${mode}`];
        const result = Array.isArray(script) ? script.shift() : script;
        return result ?? {status: 0, stdout: 'Dry-run scheduled actions: 12', stderr: ''};
      }
      if (args.some(a => a.endsWith('package-candidate.mjs'))) {
        const out = args.find(a => a.startsWith('--out=')).slice(6), folder = args[2];
        assert.equal(options.env?.BLANC_CHECKOUT_LOCK_OWNER, lockOwner, 'packaging runs under the night\'s lock');
        files.set(`${folder}/package.json`, JSON.stringify({id: `${out}-id`, tarSha256: 't'.repeat(64), tar: `${folder}/x.tar.gz`}));
        return {status: 0, stdout: '', stderr: ''};
      }
      return {status: 1, stdout: '', stderr: `unexpected ${command} ${args.join(' ')}`};
    },
  };
  return {io, files, calls};
}
const night = (s, extra = {}) => runLinuxNightBuild({commit: COMMIT, build: 922, stamp: '20261202-0400', io: s.io, paths: P, token: 'tok', ...extra});
const outOf = call => call.find(a => typeof a === 'string' && a.startsWith('--out='))?.slice(6);

test('the outputs are both prototypes, then each beta', () => {
  assert.deepEqual(LINUX_OUTPUTS.map(o => o.name), ['BlancLinuxPrototype', 'BlancLinuxArm64Prototype', 'BlancLinuxBeta', 'BlancLinuxArm64Beta']);
  assert.equal(defaultLinuxPaths('20261202-0400', '/home/blanc').tree, '/home/blanc/blanc-desktop');
  assert.equal(defaultLinuxPaths('20261202-0400', '/home/blanc').evidence, '/home/blanc/blanc-evidence/linux/nightly-20261202-0400');
});

test('six packages: prototypes first, then x64 B-1, x64 B, arm64 B-1, arm64 B', () => {
  const s = server();
  const result = night(s);
  assert.equal(result.status, 'built', result.reason);
  const packaged = s.calls.filter(c => c.some(a => String(a).endsWith('package-candidate.mjs'))).map(c => [outOf(c), c[3]]);
  assert.deepEqual(packaged, [
    ['BlancLinuxPrototype', '/s/ev/prototype-x64'], ['BlancLinuxArm64Prototype', '/s/ev/prototype-arm64'],
    ['BlancLinuxBeta', '/s/ev/beta-921-x64'], ['BlancLinuxBeta', '/s/ev/beta-922-x64'],
    ['BlancLinuxArm64Beta', '/s/ev/beta-921-arm64'], ['BlancLinuxArm64Beta', '/s/ev/beta-922-arm64']]);
  assert.equal(result.prototype.x64.id, 'BlancLinuxPrototype-id');
  assert.equal(result.beta.proof.arm64.id, 'BlancLinuxArm64Beta-id');
  assert.equal(result.beta.release.x64.id, 'BlancLinuxBeta-id');
  assert.match(s.files.get('/s/src/out/BlancLinuxBeta/args.gn'), /^blanc_beta_build = 922$/m);
  // Every guard call carries the night flags, and the lane was applied before any build.
  const firstBuild = s.calls.findIndex(c => c.includes('--build'));
  assert.ok(s.calls.findIndex(c => c.includes('--apply')) < firstBuild);
  for (const c of s.calls.filter(c => c.includes('--build') || c.includes('--check'))) assert.ok(c.includes('--max-actions=3000'), c.join(' '));
  assert.ok(!s.calls.some(c => String(c[1] ?? '').includes('mount-toolchain')), 'no Windows toolchain mount');
});

test('a guard refusal other than the version edit stops the night and puts the beta args back', () => {
  const s = server({guard: {'BlancLinuxBeta --check': {status: 1, stdout: '', stderr: 'Build inputs changed: toolchain.'}}});
  const before = s.files.get('/s/src/out/BlancLinuxBeta/args.gn');
  const result = night(s);
  assert.equal(result.status, 'stopped');
  assert.equal(result.reason, 'BlancLinuxBeta: the build environment changed: toolchain');
  assert.equal(s.files.get('/s/src/out/BlancLinuxBeta/args.gn'), before);
});

test('only the version edit is re-recorded, then checked again', () => {
  const named = {status: 1, stdout: '', stderr: 'Build inputs changed: argsSha256.'};
  const ok = {status: 0, stdout: '', stderr: ''};
  const s = server({guard: {'BlancLinuxBeta --check': [named, ok, named, ok]}});
  const result = night(s);
  assert.equal(result.status, 'built', result.reason);
  assert.equal(s.calls.filter(c => c.includes('--record-environment') && outOf(c) === 'BlancLinuxBeta').length, 2);
});

test('prototype argument drift stops the night before any gn gen', () => {
  const s = server({protoArgs: committed('prototype-x64').replace('is_debug = false', 'is_debug = true')});
  const result = night(s);
  assert.equal(result.reason, 'BlancLinuxPrototype: args.gn differs from the committed arguments');
  assert.ok(!s.calls.some(c => c[0] === P.gn));
});

test('a missing arm64 sysroot stops before any build', () => {
  const s = server({stamp: ''});
  const result = night(s);
  assert.equal(result.reason, 'the arm64 sysroot is missing');
  assert.ok(!s.calls.some(c => c.includes('--build')));
});

test('nothing is touched unless the checkout lock holds this night\'s token', () => {
  const s = server({lockOwner: 'other'});
  const result = night(s);
  assert.equal(result.reason, 'the desktop checkout lock does not hold this night\'s token');
  assert.equal(s.calls.length, 0);
});

test('the bootstrap takes a platform and runs the Linux server phase for linux', () => {
  const boot = fs.readFileSync(file('windows/server/nightly-bootstrap.sh'), 'utf8');
  assert.match(boot, /platform="\$\{4:-windows\}"/);
  assert.match(boot, /\[\[ "\$\{platform\}" == windows \|\| "\$\{platform\}" == linux \]\]/);
  assert.match(boot, /chromium\/linux\/server\/nightly-build\.mjs/);
  const packager = fs.readFileSync(file('linux/package-candidate.mjs'), 'utf8');
  assert.match(packager, /acquireCheckoutLock\(src, fs\.mkdirSync, process\.env\.BLANC_CHECKOUT_LOCK_OWNER\)/);
});

test('the server phase leaves its result beside its evidence, so a night that lost the connection can read it', () => {
  const evidence = fs.mkdtempSync(`${fs.realpathSync(os.tmpdir())}/blanc-night-`) + '/nightly-20261208-0400';
  const result = {status: 'built', phase: 'build', prototype: {}, beta: {}};
  const line = reportNightBuild(result, evidence);
  assert.deepEqual(JSON.parse(line), result);
  assert.deepEqual(JSON.parse(fs.readFileSync(`${evidence}/server-result.json`, 'utf8')), result);
  assert.ok(!fs.existsSync(`${evidence}/server-result.json.tmp`));
  fs.rmSync(evidence.replace(/\/nightly-[^/]+$/, ''), {recursive: true});
});
