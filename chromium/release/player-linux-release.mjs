#!/usr/bin/env node
// A Player publication changes only Player and the repository generation.
// The owner keeps the production tree and its private B-1 approval together.
// Blanc Beta and stable Blanc have separate repositories, so Player is
// published to each on its own: --stable for pkg.blanc.day/stable/.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {packageNames} from '../linux/candidate.mjs';
import {carriedRows, productionRecord, verifiedJson} from '../linux/repository/carry.mjs';
import {BROWSER} from '../linux/repository/channels.mjs';
import {fileInfo, readIfPresent} from '../linux/repository/files.mjs';
import {packageInfo} from '../linux/repository/paths.mjs';
import {planUpload} from '../linux/repository/plan-upload.mjs';
import {claimExact, nextRepositoryBuild} from './build-claims.mjs';
import {exactFile, fileHash, privateWork, realIO as linuxIO, save} from './linux-release.mjs';
import {check, equal, reason} from './policy.mjs';
import {ROOT} from './preflight.mjs';
import {realIO as ownerIO} from './release.mjs';

export const STAGES = ['preflight', 'claim', 'approve', 'metadata', 'sign', 'staging', 'proof', 'publish', 'verify-public'];
const read = file => JSON.parse(fs.readFileSync(file));
const scratch = (work, name) => fs.mkdtempSync(path.join(work, name + '-'));
const playerFiles = version => ['blanc-player-' + version + '.x86_64.rpm', 'blanc-player_' + version + '_amd64.deb'];
const LABEL = {beta: 'Blanc Beta', stable: 'Blanc'};
const browserFiles = (version, channel) => ['x64', 'arm64'].flatMap(arch => Object.values(packageNames(version, arch, channel)));
/** The hosted proof's name for one channel's repository on one host. */
export const proofRepository = (target, channel) => channel === 'stable' ? 'stable-' + target : target;
const ordered = rows => [...rows].sort((a, b) => a.file.localeCompare(b.file, 'en'));
const fileRow = (dir, file) => ({file, ...fileInfo(path.join(dir, file))});
const packages = inventory => inventory.files.filter(row => packageInfo(row.path))
  .map(row => ({file: path.basename(row.path), sha256: row.sha256}));
const digestRows = rows => ordered(rows.map(({file, sha256}) => ({file, sha256})));

function load(work, channel) {
  check(Object.hasOwn(BROWSER, channel), 'unknown repository channel');
  const version = path.basename(work);
  check(/^(0|[1-9]\d*)(?:\.(0|[1-9]\d*)){2}$/.test(version), 'expected a three-part Player version');
  const file = path.join(work, 'journal.json');
  const journal = readIfPresent(() => read(file), {schema: 1, version, channel, done: {}});
  check(journal.schema === 1 && journal.version === version && journal.channel === channel, 'wrong Player release journal');
  equal(Object.keys(journal.done), STAGES.slice(0, Object.keys(journal.done).length), 'incomplete Player release journal');
  return {work, version, channel, journal, done: journal.done, saveJournal: () => save(file, journal),
    approved: path.join(work, 'approved'), signed: path.join(work, 'signed-tree')};
}

export function status(work, channel = 'beta') {
  const {done} = load(privateWork(work), channel);
  return {done: Object.keys(done), next: STAGES[Object.keys(done).length] ?? null};
}

function productionBrowser(inventory, pointer, version, channel) {
  equal(inventory.digest, pointer.digest, 'production inventory differs from the pointer');
  planUpload(inventory, {...pointer, target: 'staging'});
  const entries = inventory.files.map(row => packageInfo(row.path)).filter(Boolean);
  const browser = entries.find(p => p.name === BROWSER[channel])?.version;
  check(browser, 'production is missing ' + LABEL[channel]);
  const old = entries.find(p => p.name === 'blanc-player')?.version;
  if (old) check(version.localeCompare(old, 'en', {numeric: true}) > 0, 'Player version must advance production');
  equal(packages(inventory).map(p => p.file).sort(), [...browserFiles(browser, channel), ...(old ? playerFiles(old) : [])].sort(),
    'unexpected production package set');
  return {version: browser, rows: packages(inventory).filter(p => browserFiles(browser, channel).includes(p.file))};
}

function checkApproval(ctx, io) {
  const {approved, version, done: {preflight: p}} = ctx;
  const doc = io.approval(approved);
  const copy = {...doc, packages: ordered(doc.packages)};
  equal(copy, {schema: 2, releaseVersion: p.browser.version, packages: ordered(ctx.journal.browser),
    // Preflight and carry allow only a browser that has reached everyone.
    ...(ctx.channel === 'stable' ? {rollout: 100} : {}),
    player: {version, packages: p.player}}, 'approval differs from the production ' + LABEL[ctx.channel] + ' or verified Player packages');
  return doc;
}

function checkTree(ctx, io) {
  const inv = io.inventory(ctx.signed);
  const generation = ctx.done.claim.generation;
  planUpload(inv, {target: 'staging', generation});
  const {browser, player} = ctx.done.preflight;
  equal(ordered(packages(inv)), digestRows([...browser.rows, ...player]),
    'signed package set differs from production ' + LABEL[ctx.channel] + ' or verified Player');
  if (ctx.done.sign) equal(inv.digest, ctx.done.sign.digest, 'signed tree changed');
  return {generation, digest: inv.digest};
}

async function proof(ctx, io, target) {
  const expected = checkTree(ctx, io);
  const before = await io.pointer(target);
  equal({generation: before?.generation, digest: before?.digest}, expected, 'wrong ' + target + ' tree before proof');
  const {run, reports} = await io.prove(target, ctx, expected.digest);
  check(Number.isSafeInteger(run) && run > 0 && reports.length === 6, 'missing Player proof results');
  for (const system of ['ubuntu', 'debian', 'fedora']) for (const method of ['manual', 'packagekit']) {
    const result = reports.find(r => r.system === system && r.method === method);
    check(result?.pass === true && result.repository === proofRepository(target, ctx.channel) && result.version === ctx.version && result.digest === expected.digest,
      'wrong Player proof for ' + system + ' ' + method);
  }
  equal(await io.pointer(target), before, target + ' changed during proof');
  return {...expected, run};
}

const stages = {
  async preflight(ctx, io) {
    const {version, work} = ctx;
    const sourceCommit = io.source();
    const dir = scratch(work, 'downloads');
    await io.download(version, dir);
    await io.verifyChecksums(dir);
    const sums = new Map();
    for (const line of fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trimEnd().split('\n')) {
      const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
      check(match && !sums.has(match[2]), 'invalid or duplicate release checksum');
      sums.set(match[2], match[1]);
    }
    const player = playerFiles(version).map(file => fileRow(dir, file));
    for (const row of player) equal(row.sha256, sums.get(row.file), 'wrong release checksum for ' + row.file);
    await io.verifyRpm(path.join(dir, player[0].file), work);
    const before = await io.pointer('production');
    check(before, 'Player requires a published ' + LABEL[ctx.channel] + ' repository');
    // Fedora would keep the old Player until the browser reached everyone, and
    // the Fedora proof would fail.
    check(before.rpmGeneration === undefined, 'finish the browser rollout before publishing Player');
    const browser = productionBrowser(await io.production(before), before, version, ctx.channel);
    return {sourceCommit, dir, before, browser, player};
  },
  async claim(ctx, io) {
    const {before, sourceCommit} = ctx.done.preflight;
    equal(await io.pointer('production'), before, 'production changed before claim');
    if (!ctx.journal.claim) {
      const floor = Math.max(before.generation, (await io.pointer('staging'))?.generation ?? 0);
      const build = await io.next(floor);
      check(Number.isInteger(build) && build > floor && build <= 9999, 'invalid next repository generation');
      ctx.journal.claim = {build, sourceCommit, platforms: ['linux'], purpose: 'repository'};
      ctx.saveJournal();
    }
    const {commit} = await io.claim(ctx.journal.claim);
    return {generation: ctx.journal.claim.build, commit};
  },
  async approve(ctx, io) {
    const {before, dir, player, browser} = ctx.done.preflight;
    equal(await io.pointer('production'), before, 'production changed before approval');
    let doc = readIfPresent(() => checkApproval(ctx, io));
    if (!doc) {
      const inputs = scratch(ctx.work, 'packages');
      const rows = await io.carry(before, inputs);
      const files = version => browserFiles(version, ctx.channel);
      const parts = browser.version.split('.');
      const previous = [...parts.slice(0, 3), Number(parts[3]) - 1].join('.');
      equal(rows.map(p => p.file).sort(), [...files(previous), ...files(browser.version)].sort(), 'wrong carried ' + LABEL[ctx.channel] + ' versions');
      equal(digestRows(rows.filter(p => files(browser.version).includes(p.file))), ordered(browser.rows), 'wrong production ' + LABEL[ctx.channel] + ' bytes');
      for (const p of player) fs.copyFileSync(path.join(dir, p.file), path.join(inputs, p.file));
      const all = [...rows, ...player];
      for (const row of all) equal(fileRow(inputs, row.file), row, 'package changed before approval');
      ctx.journal.browser = rows;
      ctx.saveJournal();
      // Every RPM here is already signed, including the Player release asset.
      await io.approve(inputs, ctx.approved, all.map(p => p.sha256 + '  ' + p.file).join('\n'));
      fs.rmSync(inputs, {recursive: true, force: true});
      doc = checkApproval(ctx, io);
    }
    return {version: doc.releaseVersion, sha256: fileHash(path.join(ctx.approved, 'approved-packages.json'))};
  },
  async metadata(ctx, io) {
    const doc = checkApproval(ctx, io);
    equal(fileHash(path.join(ctx.approved, 'approved-packages.json')), ctx.done.approve.sha256, 'approved record changed');
    return io.metadata(ctx, doc);
  },
  async sign(ctx, io) {
    const existing = readIfPresent(() => checkTree(ctx, io));
    if (existing) return existing;
    await io.sign(ctx.approved, ctx.done.metadata.tree, ctx.signed);
    return checkTree(ctx, io);
  },
  async staging(ctx, io) {
    const target = checkTree(ctx, io);
    await io.upload('staging', ctx.signed, target.generation);
    const actual = await io.pointer('staging');
    equal({generation: actual?.generation, digest: actual?.digest}, target, 'staging differs from signed tree');
    return target;
  },
  proof: (ctx, io) => proof(ctx, io, 'staging'),
  async publish(ctx, io) {
    const target = checkTree(ctx, io);
    equal(target.digest, ctx.done.proof.digest, 'production needs the staging proof');
    const before = ctx.done.preflight.before;
    const expected = {...target, previous: [before.generation, ...before.previous].slice(0, 2)};
    const actual = await io.pointer('production');
    if (!ctx.journal.publish) {
      equal(actual, before, 'production changed since preflight');
      check(await io.confirm('PUBLISH ' + ctx.version), 'publication was not confirmed');
      ctx.journal.publish = expected;
      ctx.saveJournal();
    } else {
      equal(ctx.journal.publish, expected, 'publication intent differs from proof');
      if (actual?.generation === expected.generation) equal(actual, expected, 'production differs from journal');
      else equal(actual, before, 'production changed during publication');
    }
    await io.upload('production', ctx.signed, target.generation, target.digest, before);
    equal(await io.pointer('production'), expected, 'production read-back failed');
    return expected;
  },
  'verify-public': (ctx, io) => proof(ctx, io, 'production')
};

export async function runStage(stage, work, io, channel = 'beta') {
  io ??= realIO(undefined, channel);
  work = privateWork(work);
  const fd = fs.openSync(path.join(work, 'release.lock'), 'a', 0o600);
  try {
    const lock = spawnSync('python3', ['-c', 'import fcntl; fcntl.flock(3, fcntl.LOCK_EX | fcntl.LOCK_NB)'],
      {stdio: ['ignore', 'ignore', 'pipe', fd]});
    check(lock.status === 0, 'could not lock the Player release folder');
    const ctx = load(work, channel);
    const next = STAGES[Object.keys(ctx.done).length];
    check(next && stage === next, 'next stage is ' + (next ?? 'none'));
    if (ctx.done.preflight) equal(io.source(), ctx.done.preflight.sourceCommit, 'release checkout changed');
    const result = await stages[stage](ctx, io);
    ctx.done[stage] = {...result, at: new Date().toISOString()};
    ctx.saveJournal();
    return {stage, next: STAGES[STAGES.indexOf(stage) + 1] ?? null};
  } finally { fs.closeSync(fd); }
}

export function realIO(commands = ownerIO(), channel = 'beta') {
  const beta = linuxIO(commands);
  const run = (cmd, args, message) => {
    const result = commands.exec(cmd, args);
    check(result.status === 0, message);
    return result.stdout;
  };
  const key = path.join(ROOT, 'chromium/linux/keys/blanc-repository.asc');
  const approval = dir => verifiedJson(path.join(dir, 'approved-packages.json'));
  return {
    pointer: target => beta.pointer(target, channel), verifyChecksums: beta.verifyChecksums, confirm: beta.confirm,
    source() {
      const git = args => run('git', ['-C', ROOT, ...args], 'use a clean Player release checkout on the fork branch');
      git(['diff', '--quiet', 'HEAD', '--', 'chromium', '.github/workflows/chromium-linux-candidate.yml']);
      return git(['rev-parse', 'HEAD']).trim();
    },
    download(version, dir) {
      for (const file of ['SHA256SUMS', 'SHA256SUMS.sigstore.json', ...playerFiles(version)]) {
        run('curl', ['-q', '--fail', '--silent', '--show-error', '--location', '--proto', '=https', '--proto-redir', '=https',
          '--output', path.join(dir, file), 'https://github.com/bnfy/blanc-player/releases/download/v' + version + '/' + file],
        'cannot download the public Player release asset ' + file);
      }
    },
    verifyRpm(file, work) {
      const db = scratch(work, 'rpmdb');
      run('rpmkeys', ['--dbpath', db, '--import', key], 'cannot import the committed repository key');
      run('python3', [path.join(ROOT, 'chromium/linux/repository/metadata.py'), 'verify-rpm', file, db],
        'Player RPM signature did not verify');
    },
    production: pointer => verifiedJson(productionRecord(pointer).signedTree),
    next: floor => nextRepositoryBuild(floor),
    claim: request => claimExact(request),
    async carry(pointer, dest) {
      const {signedTree, approved} = productionRecord(pointer);
      const published = await carriedRows({signedTree, approved, pointer, dest, packageName: BROWSER[channel]});
      // Only B is public. B-1 stays in the original private, signed approval.
      const {packages: rows, rollout} = approval(approved);
      check(channel !== 'stable' || rollout === 100, 'finish the browser rollout before publishing Player');
      for (const {file, size, sha256} of published) {
        equal(rows.find(p => p.file === file), {file, size, sha256}, 'production differs from its private browser approval');
      }
      for (const row of rows) {
        check(path.basename(row.file) === row.file && /^(blanc|blanc-beta)[-_]\d[\d._a-z-]*\.(rpm|deb)$/.exec(row.file)?.[1] === BROWSER[channel],
          'invalid private browser package name');
        if (!published.some(p => p.file === row.file)) {
          fs.copyFileSync(path.join(approved, row.file), path.join(dest, row.file), fs.constants.COPYFILE_EXCL);
        }
      }
      return rows;
    },
    approve: (input, output, sums) => beta.ownerCommand('repository-approve',
      [...(channel === 'stable' ? ['--rollout=100'] : []), input, output, sums, input]),
    approval,
    metadata(ctx, doc) {
      beta.transferApproval(ctx.approved, doc);
      const {files, run} = beta.workflow(ctx, {check: 'repo-metadata', sha256: ctx.done.approve.sha256});
      return {run, tree: path.dirname(exactFile(files, 'tree.json'))};
    },
    sign: (...args) => beta.ownerCommand('repository-sign', args),
    inventory: dir => verifiedJson(path.join(dir, 'signed-tree.json')),
    upload(target, dir, generation, digest, before) {
      const args = [target, dir, String(generation)];
      if (target === 'production') args.push(digest, JSON.stringify(before));
      beta.ownerCommand('repository-upload', args);
    },
    prove(target, ctx, sha256) {
      const repository = proofRepository(target, channel);
      const {run, files} = beta.workflow(ctx, {check: 'player-proof', repository, version: ctx.version, sha256});
      return {run, reports: ['ubuntu', 'debian', 'fedora'].flatMap(system => ['manual', 'packagekit'].map(method =>
        read(exactFile(files, 'player-proof-' + system + '-' + method + '.json'))))};
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const channel = argv[0] === '--stable' ? (argv.shift(), 'stable') : 'beta';
  const [stage, work, ...extra] = argv;
  try {
    check(work && !extra.length, 'usage: player-linux-release.mjs [--stable] status|STAGE WORK');
    if (stage === 'status') console.log(JSON.stringify(status(work, channel)));
    else {
      check(process.platform === 'darwin' && process.stdin.isTTY, 'run Player stages in a foreground macOS Terminal');
      const configured = spawnSync('git', ['config', '--global', '--get', 'blanc.linuxRepositoryOwnerUUID'], {encoding: 'utf8'});
      const machine = spawnSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], {encoding: 'utf8'});
      const uuid = /"IOPlatformUUID" = "([a-f0-9-]{36})"/i.exec(machine.stdout)?.[1];
      check(uuid && uuid === configured.stdout.trim(), 'run on the registered owner Mac');
      console.log(JSON.stringify(await runStage(stage, work, undefined, channel)));
    }
  } catch (error) { console.error('Player repository release stopped: ' + reason(error)); process.exitCode = 1; }
}
