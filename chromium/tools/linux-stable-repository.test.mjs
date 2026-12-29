// The stable browser's own Linux repository: https://pkg.blanc.day/stable/.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {mkdir, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {channelBucket} from '../linux/repository/channels.mjs';
import {MemoryBucket} from '../linux/repository/fixtures/memory-bucket.mjs';
import {channelOf, planUpload} from '../linux/repository/plan-upload.mjs';
import worker from '../linux/repository/worker/index.mjs';
import {publishTree} from '../linux/repository/worker/upload.mjs';

const repository = fileURLToPath(new URL('../linux/repository/', import.meta.url));
const origin = 'https://pkg.blanc.day';
const hash = data => createHash('sha256').update(data).digest('hex');
const debs = (name, n) => ['amd64', 'arm64'].map(a => `deb/pool/main/b/${name}/${name}_161.0.8219.${n}-1_${a}.deb`);
const rpms = (name, n) => ['x86_64', 'aarch64'].map(a => `rpm/stable/${a}/${name}-161.0.8219.${n}-1.${a}.rpm`);
const player = ['deb/pool/main/b/blanc-player/blanc-player_1.57.0_amd64.deb', 'rpm/stable/x86_64/blanc-player-1.57.0.x86_64.rpm'];
const repomd = 'rpm/stable/x86_64/repodata/repomd.xml';
const mirrorlist = 'rpm/stable/x86_64/mirrorlist';
const inRelease = 'deb/dists/stable/InRelease';
const index = arch => `deb/dists/stable/main/binary-${arch}/Packages`;

async function release(t, {name = 'blanc', build, rollout, label = build, withPlayer = false}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'stable-repo-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const contents = new Map([...debs(name, build), ...rpms(name, build), ...(withPlayer ? player : [])].map(file => [file, file]));
  contents.set(repomd, 'repomd ' + label).set(inRelease, 'InRelease ' + label);
  for (const arch of ['amd64', 'arm64']) {
    contents.set(index(arch), `Package: ${name}\nVersion: 161.0.8219.${build}-1\n`
      + (rollout === undefined ? '' : `Phased-Update-Percentage: ${rollout}\n`) + '\n'
      + (withPlayer && arch === 'amd64' ? 'Package: blanc-player\nVersion: 1.57.0\n\n' : ''));
  }
  for (const [file, text] of contents) {
    await mkdir(path.dirname(path.join(dir, file)), {recursive: true});
    await writeFile(path.join(dir, file), text);
  }
  const files = [...contents.keys()].sort().map(file => ({path: file, sha256: hash(contents.get(file))}));
  return {dir, signed: {schema: 1, files, digest: hash(files.map(f => `${f.sha256}  ${f.path}\n`).join(''))}};
}

function repositoryOf(bucket) {
  const get = file => worker.fetch(new Request(origin + '/' + file), {PACKAGES: bucket});
  const text = async file => { const r = await get(file); return r.ok ? r.text() : r.status; };
  const publish = async ({dir, signed}, generation, before = null) => publishTree(bucket, dir, signed, {
    target: 'production', generation, provenDigest: signed.digest, expectedPredecessor: before, readBack: get,
  });
  // What a Fedora computer reads: the mirror list, then the index it names.
  const fedora = async (prefix = 'stable/') => {
    const mirror = (await text(prefix + mirrorlist)).trim();
    assert.ok(mirror.startsWith(origin + '/' + prefix + 'generations/'), mirror);
    return text(mirror.slice(origin.length + 1) + 'repodata/repomd.xml');
  };
  return {get, text, publish, fedora};
}

test('the stable and beta repositories never see each other’s files', async t => {
  const bucket = new MemoryBucket();
  const {text, publish, fedora} = repositoryOf(bucket);
  let beta = null;
  let stable = null;
  for (const n of [980, 983, 985, 987]) beta = await publish(await release(t, {name: 'blanc-beta', build: n}), n, beta);
  for (const n of [981, 984, 986, 988]) stable = await publish(await release(t, {build: n}), n, stable);
  assert.equal(await text(inRelease), 'InRelease 987');
  assert.equal(await text('stable/' + inRelease), 'InRelease 988');
  assert.equal(await fedora(''), 'repomd 987');
  assert.equal(await fedora(), 'repomd 988');
  // Each keeps its own three generations; pruning one leaves the other alone.
  assert.deepEqual([await text(debs('blanc-beta', 980)[0]), await text('stable/' + debs('blanc', 981)[0])], [404, 404]);
  for (const n of [983, 985, 987]) assert.equal(await text(debs('blanc-beta', n)[0]), debs('blanc-beta', n)[0]);
  for (const n of [984, 986, 988]) assert.equal(await text('stable/' + debs('blanc', n)[0]), debs('blanc', n)[0]);
  assert.equal(await text(debs('blanc', 988)[0]), 404);
  assert.equal(await text('stable/stable/' + inRelease), 404);
  assert.equal(await text('stable/publisher.lock'), 404);
});

test('Fedora stays on the last full release until the next one reaches everyone', async t => {
  const bucket = new MemoryBucket();
  const {text, publish, fedora} = repositoryOf(bucket);
  let now = await publish(await release(t, {build: 981}), 981);
  assert.equal(now.rpmGeneration, undefined);
  const steps = [[983, 5], [984, 25], [985, 50], [986, 75]];
  for (const [generation, rollout] of steps) {
    now = await publish(await release(t, {build: 983, rollout, label: generation}), generation, now);
    assert.equal(now.rpmGeneration, 981);
    assert.equal(await text('stable/' + inRelease), 'InRelease ' + generation);
    assert.equal(await fedora(), 'repomd 981');
    assert.equal(await text('stable/' + repomd), 'repomd 981');
  }
  // 981 is older than the two generations every repository keeps, and still whole.
  assert.deepEqual(now.previous, [985, 984]);
  assert.equal(await text('stable/generations/981/' + rpms('blanc', 981)[0]), rpms('blanc', 981)[0]);
  assert.equal(await text('stable/generations/983/' + repomd), 404);

  now = await publish(await release(t, {build: 983, label: 987}), 987, now);
  assert.equal(now.rpmGeneration, undefined);
  assert.equal(await fedora(), 'repomd 987');
  assert.equal(await text('stable/generations/981/' + repomd), 404);
});

test('the stable repository carries Blanc Player through browser rollouts', async t => {
  const bucket = new MemoryBucket();
  const {text, publish, fedora} = repositoryOf(bucket);
  let now = await publish(await release(t, {build: 981}), 981);
  // Player is added on its own, under a number no browser build uses.
  now = await publish(await release(t, {build: 981, label: 982, withPlayer: true}), 982, now);
  assert.equal(now.rpmGeneration, undefined);
  assert.equal(await fedora(), 'repomd 982');
  for (const [generation, rollout] of [[984, 10], [985, 50], [986, 90]]) {
    now = await publish(await release(t, {build: 984, rollout, label: generation, withPlayer: true}), generation, now);
    // The rollout is the browser's, and Fedora stays on the tree that already has Player.
    assert.equal(now.rpmGeneration, 982);
    assert.equal(await fedora(), 'repomd 982');
  }
  now = await publish(await release(t, {build: 984, label: 987, withPlayer: true}), 987, now);
  assert.equal(await fedora(), 'repomd 987');
  for (const file of player) assert.equal(await text('stable/' + file), file);
  for (const file of player) assert.equal(await text(file), 404, 'the beta repository has its own copy');
});

test('withdrawing a release publishes the last good packages again', async t => {
  const {text, publish, fedora} = repositoryOf(new MemoryBucket());
  let now = await publish(await release(t, {build: 981}), 981);
  now = await publish(await release(t, {build: 983, rollout: 25}), 983, now);
  now = await publish(await release(t, {build: 981, label: 984}), 984, now);
  assert.match(await text('stable/' + index('amd64')), /Version: 161\.0\.8219\.981-1/);
  assert.equal(await fedora(), 'repomd 984');
});

test('an interrupted partial rollout resumes, and only its exact pointer does', async t => {
  const bucket = new MemoryBucket();
  const {get, publish} = repositoryOf(bucket);
  const first = await publish(await release(t, {build: 981}), 981);
  const next = await release(t, {build: 983, rollout: 25});
  const options = {target: 'production', generation: 983, provenDigest: next.signed.digest, expectedPredecessor: first};
  await assert.rejects(publishTree(bucket, next.dir, next.signed, {...options, readBack: () => new Response(null, {status: 503})}), /read-back/);
  assert.equal((await publishTree(bucket, next.dir, next.signed, {...options, readBack: get})).rpmGeneration, 981);
  const stable = channelBucket(bucket, 'stable');
  const pointer = await (await stable.get('current.json')).json();
  await stable.put('current.json', JSON.stringify({...pointer, rpmGeneration: 980}));
  await assert.rejects(publishTree(bucket, next.dir, next.signed, {...options, readBack: get}), /predecessor/);
});

test('the uploader reads the rollout from the signed index and refuses one it can’t trust', async t => {
  const {publish} = repositoryOf(new MemoryBucket());
  for (const rollout of ['101', '-1', '', '05', '5%']) {
    await assert.rejects(publish(await release(t, {build: 983, rollout}), 983), /Invalid rollout/, rollout);
  }
  const changed = await release(t, {build: 983, rollout: 25});
  await writeFile(path.join(changed.dir, index('arm64')), 'Package: blanc\n\n');
  await assert.rejects(publish(changed, 983), /Local tree differs/);
});

test('a tree belongs to one channel, and only stable may run ahead of its build', () => {
  const tree = paths => {
    const files = [...paths].sort().map(file => ({path: file, sha256: hash(file)}));
    return {schema: 1, files, digest: hash(files.map(f => `${f.sha256}  ${f.path}\n`).join(''))};
  };
  const options = {target: 'staging', generation: 985};
  assert.equal(channelOf(tree(debs('blanc', 983))), 'stable');
  assert.equal(channelOf(tree(debs('blanc-beta', 983))), 'beta');
  assert.throws(() => planUpload(tree([...debs('blanc', 985), ...debs('blanc-beta', 985)]), options), /mixes/);
  assert.ok(planUpload(tree(debs('blanc', 983)), options));
  assert.throws(() => planUpload(tree(debs('blanc', 986)), options), /generation/i);
  assert.throws(() => planUpload(tree(debs('blanc-beta', 983)), options), /generation/i);
  assert.throws(() => planUpload(tree(debs('blanc-beta', 985)), {...options, rpmGeneration: 983}), /Only the stable/);
  assert.throws(() => planUpload(tree(debs('blanc', 983)), {...options, rpmGeneration: 985}), /earlier/);
});

function python(script, ...args) {
  const result = spawnSync('python3', ['-c', script, ...args], {cwd: repository, encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test('a stable approval carries its rollout and a beta approval can’t', () => {
  python(String.raw`
from pathlib import Path
import json, metadata, tempfile
def refused(call, *args):
    try:
        call(*args)
    except ValueError:
        return
    raise AssertionError(args)
def packages(root, name):
    for n in (982, 983):
        for arch in ('amd64', 'arm64'):
            (root / f'{name}_161.0.8219.{n}-1_{arch}.deb').write_bytes(b'deb')
        for arch in ('x86_64', 'aarch64'):
            (root / f'{name}-161.0.8219.{n}-1.{arch}.rpm').write_bytes(b'rpm')
with tempfile.TemporaryDirectory() as tmp:
    stable, beta = Path(tmp, 'stable'), Path(tmp, 'beta')
    for root, name in ((stable, 'blanc'), (beta, 'blanc-beta')):
        root.mkdir()
        packages(root, name)
    for rollout in (None, -1, 101, True, '25'):
        refused(metadata.write_approval, stable, rollout)
    for rollout in (0, 25, 100):
        metadata.write_approval(stable, rollout)
        assert metadata.approved_rollout(stable) == rollout
        version, rows = metadata.approved(stable)
        assert version == '161.0.8219.983' and len(metadata.selected_packages(version, rows)) == 4
    # Player joins either approval; the rollout stays a separate, stable-only field.
    for root in (stable, beta):
        (root / 'blanc-player_1.57.0_amd64.deb').write_bytes(b'deb')
        (root / 'blanc-player-1.57.0.x86_64.rpm').write_bytes(b'rpm')
    metadata.write_approval(stable, 25)
    doc = json.loads((stable / 'approved-packages.json').read_text())
    assert doc['schema'] == 2 and doc['rollout'] == 25 and doc['player']['version'] == '1.57.0'
    version, rows = metadata.approved(stable)
    assert len(rows) == 10 and len(metadata.selected_packages(version, rows)) == 6
    for name in ('blanc-player_1.57.0_amd64.deb', 'blanc-player-1.57.0.x86_64.rpm'):
        (beta / name).unlink()
    refused(metadata.write_approval, beta, 100)
    metadata.write_approval(beta)
    assert metadata.approved_rollout(beta) is None
    doc = json.loads((beta / 'approved-packages.json').read_text())
    assert 'rollout' not in doc and doc['schema'] == 1
    doc['rollout'] = 25
    (beta / 'approved-packages.json').write_text(json.dumps(doc))
    refused(metadata.approved, beta)
    packages(beta, 'blanc')
    refused(metadata.write_approval, beta)
`);
});

test('the owner’s index check requires exactly the approved rollout', () => {
  python(String.raw`
from pathlib import Path
from unittest.mock import patch
import metadata, tempfile
with tempfile.TemporaryDirectory() as tmp:
    tree, name = Path(tmp), 'blanc_161.0.8219.983-1_amd64.deb'
    file = tree / metadata.package_path(name)
    file.parent.mkdir(parents=True)
    file.write_bytes(b'deb')
    rows = {name: dict(size=3, sha256=metadata.sha(file))}
    header = 'Package: blanc\nArchitecture: amd64\nVersion: 161.0.8219.983-1'
    plain = header + f'\nSize: 3\nSHA256: {metadata.sha(file)}\nFilename: {file.relative_to(tree / "deb")}'
    assert metadata.phase(plain, 100) == metadata.phase(plain, None) == plain
    with patch('subprocess.check_output', side_effect=lambda *a, **k: header):
        for approved, written in ((25, 25), (0, 0), (100, 100)):
            metadata.check_debs(tree, metadata.phase(plain, written), 'amd64', rows, approved)
        for approved, written in ((25, 26), (25, 100), (100, 25), (None, 25)):
            try:
                metadata.check_debs(tree, metadata.phase(plain, written), 'amd64', rows, approved)
            except ValueError:
                continue
            raise AssertionError((approved, written))
`);
});

test('the store catalog accepts the stable store text', () => {
  const template = readFileSync(new URL('../blanc/branding/linux/stable/metainfo.xml.template', import.meta.url), 'utf8');
  const filled = template.replaceAll('@@PACKAGE', 'blanc').replace('@@MAINTMAIL', 'support@blanc.day').replace('@@PROJECT_LICENSE', 'MIT');
  const out = python('import metadata, sys; sys.stdout.write(metadata.dep11(sys.argv[1].encode(), "blanc").decode())', filled);
  for (const line of ['ID: blanc.desktop', 'Package: blanc', '  C: "Bananify Creative"', '  C: "Web browser that blocks ads and trackers"',
    '  vcs-browser: "https://github.com/bnfy/blanc"', '  stock: blanc']) assert.ok(out.includes(line + '\n'), line);
});

test('real apt offers our stable index to the phased share, and to everyone at 100%', {timeout: 120000}, t => {
  const missing = ['apt-ftparchive', 'apt-get', 'dpkg-deb'].filter(cmd => spawnSync('which', [cmd]).status !== 0);
  if (missing.length) {
    assert.ok(!process.env.BLANC_REQUIRE_REPO_TOOLS, 'missing: ' + missing.join(', '));
    return t.skip('missing: ' + missing.join(', '));
  }
  python(String.raw`
from pathlib import Path
import getpass, metadata, os, subprocess, sys, tempfile
APPDATA = Path(sys.argv[1]).read_text().replace('@@PACKAGE', 'blanc').replace('@@MAINTMAIL', 'support@blanc.day').replace('@@PROJECT_LICENSE', 'MIT')
PLAYERDATA = APPDATA.replace('blanc.desktop', 'blanc-player.desktop')
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    # apt is under test here, so dnf's index builder is a stand-in.
    (root / 'bin').mkdir()
    (root / 'bin/createrepo_c').write_text('#!/bin/sh\nexit 0\n')
    (root / 'bin/createrepo_c').chmod(0o755)
    os.environ['PATH'] = f"{root / 'bin'}:{os.environ['PATH']}"
    packages = root / 'packages'
    packages.mkdir()
    for n in (982, 983):
        for arch in ('amd64', 'arm64'):
            tree = root / f'deb{n}{arch}'
            (tree / 'DEBIAN').mkdir(parents=True)
            (tree / 'usr/share/metainfo').mkdir(parents=True)
            (tree / 'usr/share/metainfo/blanc.metainfo.xml').write_text(APPDATA)
            (tree / 'DEBIAN/control').write_text(f'Package: blanc\nVersion: 161.0.8219.{n}-1\nArchitecture: {arch}\n'
                'Maintainer: Bananify Creative <support@blanc.day>\nDescription: Web browser\n A longer line.\n')
            subprocess.run(['dpkg-deb', '--root-owner-group', '-b', tree, packages / f'blanc_161.0.8219.{n}-1_{arch}.deb'],
                           check=True, stdout=subprocess.DEVNULL)
        for arch in ('x86_64', 'aarch64'):
            (packages / f'blanc-161.0.8219.{n}-1.{arch}.rpm').write_bytes(b'rpm')
    # Player in the same signed index. Only the browser is phased.
    tree = root / 'player'
    (tree / 'DEBIAN').mkdir(parents=True)
    (tree / 'usr/share/metainfo').mkdir(parents=True)
    (tree / 'usr/share/metainfo/blanc-player.metainfo.xml').write_text(PLAYERDATA)
    (tree / 'DEBIAN/control').write_text('Package: blanc-player\nVersion: 1.57.0\nArchitecture: amd64\n'
        'Maintainer: Bananify Creative <support@blanc.day>\nDescription: Protected video\n A longer line.\n')
    subprocess.run(['dpkg-deb', '--root-owner-group', '-b', tree, packages / 'blanc-player_1.57.0_amd64.deb'],
                   check=True, stdout=subprocess.DEVNULL)
    (packages / 'blanc-player-1.57.0.x86_64.rpm').write_bytes(b'rpm')
    key = root / 'key.asc'
    key.write_text('key')
    apt = root / 'apt'
    for folder in ('etc/sources.list.d', 'etc/apt.conf.d', 'etc/preferences.d', 'etc/trusted.gpg.d', 'state/lists/partial', 'cache/archives/partial'):
        (apt / folder).mkdir(parents=True)
    (apt / 'etc/machine-id').write_text('0123456789abcdef0123456789abcdef\n')
    status = apt / 'status'
    def run(*args):
        return subprocess.run(['apt-get', '-o', f'Dir::Etc={apt}/etc', '-o', f'Dir::State={apt}/state', '-o', f'Dir::State::status={status}',
            '-o', f'Dir::Cache={apt}/cache', '-o', 'APT::Architecture=amd64', '-o', 'APT::Architectures=amd64', '-o', 'Debug::NoLocking=1',
            '-o', f'APT::Sandbox::User={getpass.getuser()}', *args], check=True, capture_output=True, text=True, env={**os.environ, 'LC_ALL': 'C'}).stdout
    for rollout in (0, 25, 100):
        metadata.write_approval(packages, rollout)
        tree = root / f'tree{rollout}'
        metadata.build(packages, tree, key, packages)
        plain = (tree / metadata.APT / 'main/binary-amd64/Packages').read_text()
        assert ('Phased-Update-Percentage: %d\n' % rollout in plain) == (rollout < 100), plain
        (apt / 'etc/sources.list.d/blanc.list').write_text(f'deb [trusted=yes arch=amd64] file:{tree}/deb stable main\n')
        status.write_text('Package: blanc\nStatus: install ok installed\nVersion: 161.0.8219.970-1\nArchitecture: amd64\nMaintainer: x <x@x>\nDescription: x\n\n'
            'Package: blanc-player\nStatus: install ok installed\nVersion: 1.56.0\nArchitecture: amd64\nMaintainer: x <x@x>\nDescription: x\n\n')
        run('update')
        # Set both: GitHub's Ubuntu image turns Always on, and Always beats Never.
        offered = lambda option, name='blanc': f'Inst {name} ' in run('-s', *(arg for o in ('Always', 'Never')
            for arg in ('-o', f'APT::Get::{o}-Include-Phased-Updates={str(o == option).lower()}')), 'upgrade')
        assert offered('Always')
        assert offered('Never') == (rollout == 100), rollout
        assert offered('Never', 'blanc-player'), rollout
        assert 'Package: blanc-player\n' in (tree / metadata.APT / 'main/dep11/Components-amd64.yml').read_text()
        assert 'blanc-player' not in (tree / metadata.APT / 'main/binary-arm64/Packages').read_text()
`, fileURLToPath(new URL('../blanc/branding/linux/stable/metainfo.xml.template', import.meta.url)));
});

test('stable Linux args are the beta\u2019s with the release channel, version and build', () => {
  const args = file => readFileSync(new URL('../linux/args/' + file, import.meta.url), 'utf8').split('\n')
    .filter(line => line.trim() && !line.startsWith('#')).sort();
  for (const arch of ['x64', 'arm64']) {
    const beta = args(`beta-${arch}.gn`).map(line => line.replace('"beta"', '"release"')
      .replace(/^blanc_beta_version = .*/, 'blanc_release_version = "2.0.0"').replace(/^blanc_beta_build = .*/, 'blanc_release_build = 1'));
    assert.deepEqual(args(`release-${arch}.gn`), beta.sort());
  }
});
