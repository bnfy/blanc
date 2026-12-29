import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {sha256} from './policy.mjs';
import {STAGES, proofRepository, runStage, status, realIO} from './player-linux-release.mjs';
import {packageNames} from '../linux/candidate.mjs';

const version = '1.56.0', sourceCommit = 'c'.repeat(40);
const player = ['blanc-player-1.56.0.x86_64.rpm', 'blanc-player_1.56.0_amd64.deb'];
const named = channel => build => ['arm64', 'x64'].flatMap(arch => Object.values(packageNames('158.0.8127.' + build, arch, channel)));
const beta = named('beta');
const row = file => ({file, size: file.length, sha256: sha256(file)});
function inventory(names) {
  const files = names.map(file => {
    const base = file.endsWith('.rpm') ? 'rpm/stable/' + file.split('.').at(-2) : 'deb/pool/main/b/' + file.split('_')[0];
    return {path: base + '/' + file, sha256: sha256(file)};
  }).sort((a, b) => a.path < b.path ? -1 : 1);
  return {schema: 1, files, digest: sha256(files.map(f => f.sha256 + '  ' + f.path + '\n').join(''))};
}
function fixture(t, channel = 'beta') {
  const beta = named(channel);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'player-publication-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const work = path.join(root, version);
  fs.mkdirSync(work, {mode: 0o700});
  const current = inventory(beta(905));
  const approved = path.join(root, 'linux-release', '158.0.8127.905', 'approval-fixture', 'packages');
  fs.mkdirSync(approved, {recursive: true});
  const builds = [...beta(904), ...beta(905)];
  for (const file of builds) fs.writeFileSync(path.join(approved, file), file);
  const before = {generation: 905, previous: [904], digest: current.digest};
  const pointers = {production: before, staging: null};
  const io = {
    source: () => sourceCommit, pointer: target => pointers[target], production: () => current,
    download(v, dir) {
      assert.equal(v, version);
      for (const file of player) fs.writeFileSync(path.join(dir, file), file);
      fs.writeFileSync(path.join(dir, 'SHA256SUMS'), player.map(f => sha256(f) + '  ' + f + '\n').join(''));
    },
    verifyChecksums() {}, verifyRpm() {}, next: () => 908,
    claim(request) {
      assert.deepEqual(request, {build: 908, sourceCommit, platforms: ['linux'], purpose: 'repository'});
      return {created: true, commit: 'b'.repeat(40)};
    },
    carry(pointer, dir) {
      assert.deepEqual(pointer, before);
      for (const file of builds) fs.copyFileSync(path.join(approved, file), path.join(dir, file), fs.constants.COPYFILE_EXCL);
      return builds.map(row);
    },
    approve(dir, output) {
      fs.cpSync(dir, output, {recursive: true});
      fs.writeFileSync(path.join(output, 'approved-packages.json'), JSON.stringify({
        schema: 2, releaseVersion: '158.0.8127.905', ...(channel === 'stable' ? {rollout: 100} : {}), packages: [...beta(904), ...beta(905)].map(row),
        player: {version, packages: player.map(row)}
      }));
    },
    approval: dir => JSON.parse(fs.readFileSync(path.join(dir, 'approved-packages.json'))),
    metadata: () => ({run: 7, tree: 'unsigned'}),
    sign(approved, tree, output) {
      fs.mkdirSync(output);
      fs.writeFileSync(path.join(output, 'signed-tree.json'), JSON.stringify(inventory([...beta(905), ...player])));
    },
    inventory: dir => JSON.parse(fs.readFileSync(path.join(dir, 'signed-tree.json'))),
    confirm: () => true,
    upload(target, dir, generation, digest, predecessor) {
      assert.equal(generation, 908);
      if (target === 'production') {
        assert.deepEqual(predecessor, before);
        assert.equal(digest, io.inventory(dir).digest);
      }
      pointers[target] = {generation, digest: io.inventory(dir).digest, previous: target === 'production' ? [905, 904] : []};
    },
    prove(target) {
      return {run: 8, reports: ['ubuntu', 'debian', 'fedora'].flatMap(system =>
        ['manual', 'packagekit'].map(method => ({system, method, version, repository: proofRepository(target, channel), pass: true, digest: pointers[target].digest})))};
    }
  };
  const run = stage => runStage(stage, work, io, channel);
  const until = async stage => { for (const s of STAGES.slice(0, STAGES.indexOf(stage))) await run(s); };
  return {work, run, until, io, pointers, approved};
}

test('each stage requires its predecessor and the journal binds the release and carried Beta rows', async t => {
  const f = fixture(t);
  assert.deepEqual(STAGES, ['preflight', 'claim', 'approve', 'metadata', 'sign', 'staging', 'proof', 'publish', 'verify-public']);
  await assert.rejects(f.run('claim'), /preflight/);
  for (const stage of STAGES) {
    assert.equal(status(f.work).next, stage);
    await f.run(stage);
  }
  assert.equal(status(f.work).next, null);
  const journal = JSON.parse(fs.readFileSync(path.join(f.work, 'journal.json')));
  assert.equal(journal.done.claim.generation, 908);
  assert.equal(journal.done.publish.digest, f.pointers.production.digest);
  const record = f.io.approval(path.join(f.work, 'approved'));
  assert.deepEqual(record.packages, [...beta(904), ...beta(905)].map(row));
  assert.deepEqual(record.player.packages, player.map(row));
  await assert.rejects(f.run('publish'), /next stage/);
});

test('preflight refuses a checksum mismatch and verifies the pinned Sigstore identity', async t => {
  const f = fixture(t);
  const download = f.io.download;
  f.io.download = (v, dir) => { download(v, dir); fs.appendFileSync(path.join(dir, player[0]), 'changed'); };
  await assert.rejects(f.run('preflight'), /checksum/);
  f.io.download = download;
  f.io.verifyChecksums = realIO({exec(cmd, args) {
    assert.equal(cmd, 'cosign');
    assert.equal(args[args.indexOf('--certificate-identity') + 1], 'anthony@bnfy.me');
    assert.equal(args[args.indexOf('--certificate-oidc-issuer') + 1], 'https://github.com/login/oauth');
    return {status: 1};
  }}).verifyChecksums;
  await assert.rejects(f.run('preflight'), /Sigstore/);
});

test('claim journals its number before a race and retries only that number', async t => {
  const f = fixture(t);
  await f.run('preflight');
  const claim = f.io.claim;
  f.io.claim = request => { claim(request); throw Error('Beta claimed it'); };
  await assert.rejects(f.run('claim'), /Beta claimed/);
  f.io.next = () => 909;
  await assert.rejects(f.run('claim'), /Beta claimed/);
});

test('approve requires both local Beta builds and detects altered copies before signing', async t => {
  const f = fixture(t);
  await f.until('approve');
  f.io.download = () => assert.fail('unexpected download during approval');
  f.io.approve = () => assert.fail('unexpected signing of changed packages');
  const previous = path.join(f.approved, beta(904)[0]);
  fs.unlinkSync(previous);
  await assert.rejects(f.run('approve'), {code: 'ENOENT'});
  fs.writeFileSync(previous, beta(904)[0]);
  fs.appendFileSync(path.join(f.approved, beta(905)[0]), 'changed');
  await assert.rejects(f.run('approve'), /package changed/);
});

test('approve and sign reject Beta rows older than production', async t => {
  const f = fixture(t);
  await f.until('approve');
  const carry = f.io.carry;
  f.io.carry = () => [...beta(903), ...beta(904)].map(row);
  await assert.rejects(f.run('approve'), /Beta/);
  f.io.carry = carry;
  await f.run('approve');
  await f.run('metadata');
  f.io.inventory = () => inventory([...beta(904), ...player]);
  await assert.rejects(f.run('sign'), /Beta|package/);
});

test('approve and sign resume completed outputs and propagate read failures', async t => {
  const f = fixture(t);
  await f.until('approve');
  for (const [stage, read] of [['approve', 'approval'], ['sign', 'inventory']]) {
    const create = f.io[stage], load = f.io[read];
    f.io[read] = () => { throw Object.assign(Error('denied'), {code: 'EACCES'}); };
    f.io[stage] = () => assert.fail('unexpected creation');
    await assert.rejects(f.run(stage), {code: 'EACCES'});
    f.io[read] = load;
    f.io[stage] = (...args) => { create(...args); throw Error('interrupted'); };
    await assert.rejects(f.run(stage), /interrupted/);
    f.io[stage] = () => assert.fail('unexpected repeat');
    await f.run(stage);
    if (stage === 'approve') await f.run('metadata');
  }
});

test('publish refuses a changed production pointer and resumes its own interrupted read-back', async t => {
  const f = fixture(t);
  await f.until('publish');
  const before = f.pointers.production;
  f.pointers.production = {...before, previous: []};
  await assert.rejects(f.run('publish'), /production/);
  f.pointers.production = before;
  const upload = f.io.upload;
  f.io.upload = (...args) => { upload(...args); throw Error('interrupted'); };
  await assert.rejects(f.run('publish'), /interrupted/);
  f.io.upload = upload;
  await f.run('publish');
  assert.equal(status(f.work).next, 'verify-public');
});

test('a missing proof leg prevents publication', async t => {
  const f = fixture(t);
  await f.until('proof');
  f.io.prove = () => ({run: 9, reports: []});
  await assert.rejects(f.run('proof'), /proof/);
  assert.equal(status(f.work).next, 'proof');
});

test('Player goes to the stable repository through the same stages', async t => {
  const f = fixture(t, 'stable');
  for (const stage of STAGES) await f.run(stage);
  assert.equal(status(f.work, 'stable').next, null);
  // One work folder belongs to one repository.
  assert.throws(() => status(f.work), /journal/);
  const record = f.io.approval(path.join(f.work, 'approved'));
  assert.equal(record.rollout, 100);
  assert.ok(record.packages.every(p => /^blanc[-_]158/.test(p.file)));
});

test('Player waits for a stable rollout to finish', async t => {
  const f = fixture(t, 'stable');
  f.pointers.production = {...f.pointers.production, rpmGeneration: 903};
  await assert.rejects(f.run('preflight'), /finish the browser rollout/);
});

test('a stable publication refuses an approval that isn\u2019t at 100%', async t => {
  const f = fixture(t, 'stable');
  await f.until('approve');
  const approval = f.io.approval;
  f.io.approval = dir => ({...approval(dir), rollout: 25});
  await assert.rejects(f.run('approve'), /approval differs/);
});
