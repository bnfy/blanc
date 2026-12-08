// The Linux night in the desktop nightly (docs/superpowers/plans/2026-12-01-linux-nightly.md,
// Task 5; design docs/superpowers/specs/2026-12-01-linux-nightly-design.md).
// A generator: it starts (skip checks, numbers, the server's build of both
// prototypes and B-1 and B of both betas, the checks and uploads, six
// dispatches), yields so runNights can finish Windows, then finishes (wait,
// one rerun per architecture, judge, record, LAST-PASS, cleanup). It holds the
// Linux draft only while it writes to it. It never pushes, signs or publishes.
import path from 'node:path';
import {skipReason} from './desktop-nightly-rules.mjs';
import {ARCHES, nextLinuxBuilds, judgeLinuxNight, nightlyPrototypeAsset, rerunAsset} from './linux-nightly-rules.mjs';
import {acquireLinuxHold, readLinuxHold, releaseLinuxHold, uploadUnderLinuxHold, deleteUnderLinuxHold} from '../../linux/draft-hold.mjs';
import {ASSET_NAME} from '../../linux/candidate.mjs';
import {checkInstallEvidence} from '../linux-release.mjs';
import {claimedBuilds} from './desktop-nightly-rules.mjs';
import {REPO} from '../../windows/draft-hold.mjs';
import {CHROME_VERSION} from '../policy.mjs';

const WORKFLOW = 'chromium-linux-candidate.yml';
const SERVER_EVIDENCE = '~/blanc-evidence/linux';
const VERSION_PREFIX = `${CHROME_VERSION.split('.').slice(0, 3).join('.')}.`;
const BETA_NAME = /^blanc-linux-beta-(x64|arm64)-([1-9][0-9]{0,3})-candidate\.tar\.gz$/;
// A results download that fails (GitHub's API errs now and then) is tried
// again; a dropped connection to the build server is waited out, polling for
// the record the server phase leaves beside its evidence, for up to 4 hours.
const DOWNLOAD_TRIES = 5;
const SERVER_POLLS = 240;
const SERVER_LOCK = '~/chromium-desktop/.blanc-checkout.lock';

class Outcome extends Error { constructor(result) { super('outcome'); this.result = result; } }

export function* linuxNight({io, paths, token, night: shared = {}}) {
  const {records: lockRecords, linuxRecords: records, worktree} = paths;
  const draft = paths.linuxDraft ?? 'fork-linux-candidate';
  const reservationsRef = paths.reservationsRef ?? 'origin/chromium/next';
  const readJSON = file => JSON.parse(io.read(file));
  let lockOwner;
  try { lockOwner = readJSON(path.join(lockRecords, 'RUNNING/owner')); } catch { lockOwner = null; }
  if (!token || !lockOwner?.token || lockOwner.token !== token) throw new Error('This process does not hold the night lock; run through desktop-nightly.sh.');
  const stamp = lockOwner.stamp;
  if (!/^[0-9]{8}-[0-9]{4}$/.test(stamp ?? '')) throw new Error('The night lock has no stamp.');
  const nightDir = path.join(records, stamp);
  try { io.mkdir(records); } catch { /* exists */ }
  try { io.mkdir(nightDir); } catch { throw new Error(`A Linux night ${stamp} is already recorded; its record is kept.`); }

  const record = result => {
    const full = {stamp, platform: 'linux', ...result};
    io.write(path.join(nightDir, 'result.json'), JSON.stringify(full, null, 2) + '\n');
    return full;
  };
  const stopWith = result => { throw new Outcome(record(result)); };
  const exec = (command, args, options) => io.exec(command, args, options);
  const ssh = (remote, options) => exec('ssh', ['-i', paths.sshKey, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15',
    '-o', 'ServerAliveInterval=60', paths.server, remote], options);
  const completed = id => {
    for (let attempt = 0; attempt < 5; attempt++) {
      try { exec('gh', ['run', 'watch', id, '--repo', REPO, '--interval', '60']); } catch { /* the view decides */ }
      let view = {};
      try { view = JSON.parse(exec('gh', ['run', 'view', id, '--repo', REPO, '--json', 'status,conclusion']).stdout || '{}'); } catch { view = {}; }
      if (view.status === 'completed') return view.conclusion ?? '';
    }
    return null;
  };
  const readReservations = () => {
    if (exec('git', ['-C', worktree, 'cat-file', '-e', `${reservationsRef}:chromium/release/build-reservations.json`]).status !== 0) {
      if (exec('git', ['-C', worktree, 'rev-parse', '--verify', '--quiet', reservationsRef]).status !== 0) return undefined;
      return null;
    }
    const shown = exec('git', ['-C', worktree, 'show', `${reservationsRef}:chromium/release/build-reservations.json`]);
    try { return shown.status === 0 ? JSON.parse(shown.stdout) : undefined; } catch { return undefined; }
  };
  const lastPassOf = dir => {
    if (!dir || !io.exists(path.join(dir, 'LAST-PASS'))) return null;
    const passStamp = io.read(path.join(dir, 'LAST-PASS')).trim();
    try { return {stamp: passStamp, ...readJSON(path.join(dir, passStamp, 'result.json'))}; } catch { return null; }
  };
  // The night holds the draft only while it writes.
  const underHold = (note, write) => {
    const {owner} = acquireLinuxHold(io, 'nightly', `night ${stamp}: ${note}`, draft);
    try { return write(owner); } finally { releaseLinuxHold(io, owner, draft); }
  };

  const started = [], finished = new Set(), uploadedBetas = [];
  const localTars = [];
  let serverRan = false, result = null;
  // What the record names; filled in as the night learns it, so even an
  // unexpected failure says which commit and numbers it was.
  const base = {};
  try {
    const commit = exec('git', ['-C', worktree, 'rev-parse', 'HEAD']).stdout.trim();
    if (!/^[0-9a-f]{40}$/.test(commit)) stopWith({status: 'fail', reason: 'could not read the night\'s commit'});
    base.sourceCommit = commit;

    let hold;
    try { hold = readLinuxHold(io, draft); } catch { stopWith({...base, status: 'fail', reason: 'could not read the Linux candidate draft'}); }
    if (hold) stopWith({...base, status: 'skipped', reason: 'the Linux candidate draft is held; the night does not touch it'});
    const probe = ssh('test -e ~/chromium-desktop/.blanc-checkout.lock && echo locked; pgrep -f "[s]iso ninja" >/dev/null && echo siso; echo free');
    if (probe.status !== 0 || !/free/.test(probe.stdout)) stopWith({...base, status: 'fail', reason: 'could not reach the build server'});
    const lastPass = lastPassOf(records);
    const skip = skipReason({hold: null, macMarker: io.exists(paths.macMarker), serverLock: /locked/.test(probe.stdout),
      sisoRunning: /siso/.test(probe.stdout), unchangedSinceLastPass: lastPass?.sourceCommit === commit});
    if (skip) stopWith({...base, status: 'skipped', reason: skip});

    const reservations = readReservations();
    if (reservations === undefined) stopWith({...base, status: 'fail', reason: 'the build reservations could not be read'});
    let ledger;
    try { ledger = readJSON(path.join(worktree, 'chromium/release/linux-ledger.json')); } catch { stopWith({...base, status: 'fail', reason: 'the Linux ledger could not be read'}); }
    const windowsPass = lastPassOf(lockRecords);
    const {proofBuild, build} = nextLinuxBuilds({ledger, reservations, taken: Number.isInteger(shared.windowsBuild) ? [shared.windowsBuild] : [],
      lastPassBuilds: [windowsPass?.build, lastPass?.proofBuild, lastPass?.build]});
    const versionOf = n => `${VERSION_PREFIX}${n}`;
    Object.assign(base, {proofBuild, build, version: versionOf(build)});

    const fingerprint = /^Fingerprint: ([0-9A-F]{40})$/m.exec(exec('git', ['-C', worktree, 'show', `${commit}:chromium/linux/repository.md`]).stdout ?? '')?.[1];
    if (!fingerprint) stopWith({...base, status: 'fail', reason: 'the repository key fingerprint could not be read'});

    const lastJSON = text => { try { return JSON.parse(text.trim().split('\n').at(-1)); } catch { return null; } };
    const server = ssh(`bash -s -- ${commit} ${build} ${stamp} linux`, {input: io.read(paths.bootstrap)});
    let built = lastJSON(server.stdout);
    // The connection ended without the server's answer: the server may still
    // be building. Its lock is held until after it writes its record, so once
    // the lock is gone the record is there or never will be.
    for (let poll = 0; !built && server.status !== 0 && poll < SERVER_POLLS; poll++) {
      if (poll > 0) exec('sleep', ['60']);
      const seen = ssh(`test -e ${SERVER_LOCK} && echo running; cat ${SERVER_EVIDENCE}/nightly-${stamp}/server-result.json 2>/dev/null; true`);
      if (seen.status !== 0) continue;
      built = lastJSON(seen.stdout);
      if (!built && !/^running$/m.test(seen.stdout)) break;
    }
    if (!built) stopWith({...base, status: 'fail', reason: 'the build server gave no result', serverExit: server.status});
    serverRan = built.status === 'built' || built.phase === 'build';
    if (built.status === 'busy') stopWith({...base, status: 'skipped', reason: built.reason});
    if (built.status !== 'built') stopWith({...base, status: 'fail', reason: `server: ${built.reason ?? 'stopped'}`});

    // The six tarballs: copied, checked against the server's record and their own candidate.json.
    const wanted = [
      ...ARCHES.map(arch => ({kind: 'prototype', arch, rec: built.prototype?.[arch], asset: nightlyPrototypeAsset(arch)})),
      ...ARCHES.flatMap(arch => [['proof', proofBuild], ['release', build]].map(([kind, n]) =>
        ({kind, arch, build: n, rec: built.beta?.[kind]?.[arch], asset: ASSET_NAME(arch, 'beta', n)}))),
    ];
    const candidates = {prototype: {}, proof: {}, release: {}};
    for (const item of wanted) {
      if (!item.rec?.tar || !/^[0-9a-f]{64}$/.test(item.rec.tarSha256 ?? '')) stopWith({...base, status: 'fail', reason: 'the build server gave no result'});
      const local = path.join(nightDir, item.asset);
      localTars.push(local);
      const copied = exec('scp', ['-q', '-i', paths.sshKey, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', `${paths.server}:${item.rec.tar}`, local]);
      if (copied.status !== 0 || io.sha256(local) !== item.rec.tarSha256) stopWith({...base, status: 'fail', reason: 'a tarball did not arrive intact'});
      let candidate;
      try { candidate = JSON.parse(exec('tar', ['-xzOf', local, './candidate.json']).stdout); } catch { candidate = {}; }
      const beta = item.kind !== 'prototype';
      if (candidate.treeCommit !== commit || candidate.arch !== item.arch || candidate.id !== item.rec.id ||
          candidate.channel !== (beta ? 'beta' : 'preview') || (beta && (candidate.build !== item.build || candidate.version !== versionOf(item.build))))
        stopWith({...base, status: 'fail', reason: 'a tarball is not this night\'s build'});
      candidates[item.kind][item.arch] = {id: item.rec.id, tarSha256: item.rec.tarSha256, treeCommit: candidate.treeCommit, asset: item.asset,
        ...(beta ? {build: item.build, version: candidate.version,
          packages: (item.rec.packages ?? []).map(p => ({name: path.basename(p.file), sha256: p.sha256}))} : {})};
    }

    // A beta tarball another release may use is never replaced.
    const keep = new Set([...(ledger.builds ?? []).map(b => b.build), ...claimedBuilds(reservations), lastPass?.proofBuild, lastPass?.build]);
    let onDraft;
    try { onDraft = JSON.parse(exec('gh', ['release', 'view', draft, '--repo', REPO, '--json', 'assets']).stdout || '{}').assets ?? []; } catch { onDraft = null; }
    if (!onDraft) stopWith({...base, status: 'fail', reason: 'could not read the Linux candidate draft'});
    for (const asset of onDraft) {
      const match = BETA_NAME.exec(asset.name);
      if (match && [proofBuild, build].includes(Number(match[2])) && keep.has(Number(match[2])))
        stopWith({...base, status: 'fail', reason: 'a beta tarball with this build is already on the draft'});
    }
    try {
      underHold('uploads', owner => {
        for (const item of wanted) {
          uploadUnderLinuxHold(io, owner, path.join(nightDir, item.asset), item.asset, draft);
          if (item.kind !== 'prototype') uploadedBetas.push(item.asset);
        }
      });
    } catch { stopWith({...base, status: 'fail', reason: 'the tarballs could not be uploaded to the Linux draft'}); }
    for (const local of localTars) io.remove(local);
    localTars.length = 0;

    const dispatch = inputs => {
      const out = exec('gh', ['workflow', 'run', WORKFLOW, '--repo', REPO, '--ref', 'chromium/next',
        ...Object.entries({...inputs, sourceCommit: commit, draft_tag: draft}).flatMap(([key, value]) => ['-f', `${key}=${value}`])]);
      const id = /actions\/runs\/([0-9]+)/.exec(`${out.stdout}\n${out.stderr}`)?.[1];
      if (out.status !== 0 || !id) throw new Error('The dispatch printed no run id.');
      started.push(id);
      return id;
    };
    const runs = {suite: {}, install: []};
    for (const arch of ARCHES) runs.suite[arch] = dispatch({check: 'candidate', arch, sha256: candidates.prototype[arch].tarSha256, suite: 'f0',
      asset: 'nightly-prototype', nightly: 'true'});
    for (const kind of ['proof', 'release']) for (const arch of ARCHES) {
      const c = candidates[kind][arch];
      runs.install.push({kind, arch, id: dispatch({check: 'beta-install', arch, version: c.version, sha256: c.tarSha256})});
    }

    yield;

    const finish = id => {
      const conclusion = completed(id);
      if (conclusion === null) throw new Error(`Run ${id} did not complete.`);
      finished.add(id);
      const dir = path.join(nightDir, 'runs', id);
      for (let attempt = 1; ; attempt++) {
        io.remove(dir);
        if (exec('gh', ['run', 'download', id, '--repo', REPO, '--dir', dir]).status === 0) break;
        if (attempt === DOWNLOAD_TRIES) stopWith({...base, status: 'fail', reason: 'the results of a check run could not be downloaded', runs});
        exec('sleep', ['30']);
      }
      return {conclusion, dir, files: io.list(dir)};
    };
    const baselineIn = run => {
      const file = run.files.find(f => f.endsWith(`${path.sep}f0${path.sep}baseline.json`));
      try { return file ? readJSON(file) : null; } catch { return null; }
    };
    const suites = {}, checks = {};
    for (const arch of ARCHES) {
      const run = finish(runs.suite[arch]);
      suites[arch] = run.conclusion === 'success' ? baselineIn(run) : null;
      checks[arch === 'x64' ? 'suiteX64' : 'suiteArm64'] = suites[arch] !== null;
    }
    checks.install = true;
    for (const install of runs.install) {
      const run = finish(install.id);
      const c = candidates[install.kind][install.arch];
      try {
        if (run.conclusion !== 'success') throw new Error('failed');
        (paths.checkInstallEvidence ?? checkInstallEvidence)(run.files, {arch: install.arch, version: c.version, packages: c.packages, fingerprint});
      } catch { checks.install = false; }
    }

    const expect = {sourceCommit: commit, prototypeIds: {x64: candidates.prototype.x64.id, arm64: candidates.prototype.arm64.id},
      runIds: {x64: {suite: runs.suite.x64}, arm64: {suite: runs.suite.arm64}}, rerunCases: {}};
    const judge = reruns => judgeLinuxNight({checks, suites: {x64: suites.x64 ?? {}, arm64: suites.arm64 ?? {}}, reruns,
      known: paths.linuxKnownFailures, inventory: paths.inventory, expect});
    let verdict = judge({});
    const reruns = {};
    if (verdict.status === 'fail' && Object.values(checks).every(Boolean)) {
      runs.rerun = {};
      for (const arch of ARCHES) {
        const archVerdict = verdict.arches[arch];
        if (archVerdict.status !== 'fail' || !archVerdict.rerunCandidates?.length) continue;
        const list = path.join(nightDir, rerunAsset(arch));
        io.write(list, JSON.stringify(archVerdict.rerunCandidates) + '\n');
        try { underHold('rerun list', owner => uploadUnderLinuxHold(io, owner, list, rerunAsset(arch), draft)); } catch { continue; }
        runs.rerun[arch] = dispatch({check: 'candidate', arch, sha256: candidates.prototype[arch].tarSha256, suite: 'f0',
          asset: 'nightly-prototype', nightly: 'true', case_list_asset: rerunAsset(arch)});
        const run = finish(runs.rerun[arch]);
        if (run.conclusion === 'success') reruns[arch] = baselineIn(run);
        expect.runIds[arch].rerun = runs.rerun[arch];
        expect.rerunCases[arch] = archVerdict.rerunCandidates;
      }
      verdict = judge(Object.fromEntries(Object.entries(reruns).filter(([, report]) => report)));
    }
    const {arches: judgedArches, ...summary} = verdict;
    result = record({...base, status: verdict.status, reason: verdict.reason, runs, checks,
      judged: {...summary, arches: Object.fromEntries(ARCHES.map(arch => [arch, {status: judgedArches[arch].status, pass: judgedArches[arch].pass,
        known: judgedArches[arch].known, passedOnRerun: judgedArches[arch].passedOnRerun, unknown: judgedArches[arch].unknown}]))},
      candidates: {proof: candidates.proof, release: candidates.release}, prototypes: candidates.prototype});

    if (result.status === 'pass') {
      io.write(path.join(records, 'LAST-PASS.tmp'), stamp + '\n');
      io.rename(path.join(records, 'LAST-PASS.tmp'), path.join(records, 'LAST-PASS'));
    }
    // Best effort: a cleanup that can't finish (a person's command holds the
    // draft, GitHub errs) never undoes the night's verdict.
    try { cleanUp(result.status === 'pass' ? {previous: lastPass, keepBuilds: [proofBuild, build]} : {previous: null, keepBuilds: []}); } catch { /* the next night's cleanup tries again */ }
    return result;
  } catch (error) {
    if (error instanceof Outcome) { result = error.result; return result; }
    result = record({...base, status: 'fail', reason: 'the night failed unexpectedly'});
    throw error;
  } finally {
    for (const local of localTars) { try { io.remove(local); } catch { /* best effort */ } }
    // Every run this night started ends before cleanup can change the draft.
    let unfinished = false;
    for (const id of started.filter(id => !finished.has(id))) {
      try { exec('gh', ['run', 'cancel', id, '--repo', REPO]); } catch { /* the status decides */ }
      if (completed(id) === null) unfinished = true;
    }
    if (result?.status !== 'pass' && !unfinished && (uploadedBetas.length || started.length)) {
      try { cleanUp({previous: null, keepBuilds: []}); } catch { /* best effort; the next night's existing-asset rule covers it */ }
    }
    if (result?.status !== 'pass' && serverRan) { try { ssh(`rm -rf ${SERVER_EVIDENCE}/nightly-${stamp}`); } catch { /* kept on the server */ } }
  }

  // Under a short hold: the rerun lists always; a failed night's own betas; on
  // a pass, the previous pass's betas. Never a build the ledger or a claim
  // names (re-read now, since a release may have been prepared meanwhile), nor
  // this night's when it passed.
  function cleanUp({previous, keepBuilds}) {
    if (cleanUp.done) return;
    cleanUp.done = true;
    // Only claims fetched now count: a stale copy could miss a release
    // prepared during the night. Without them, only the rerun lists go.
    const fetched = !reservationsRef.startsWith('origin/') ||
      exec('git', ['-C', worktree, 'fetch', '-q', 'origin', reservationsRef.slice('origin/'.length)]).status === 0;
    const claims = fetched ? readReservations() : undefined;
    let ledgerBuilds = null;
    try { ledgerBuilds = (readJSON(path.join(worktree, 'chromium/release/linux-ledger.json')).builds ?? []).map(b => b.build); } catch { ledgerBuilds = null; }
    const names = [...ARCHES.map(rerunAsset)];
    const protectedBuilds = new Set([...(ledgerBuilds ?? []), ...(claims ? claimedBuilds(claims) : []), ...keepBuilds]);
    if (claims !== undefined && ledgerBuilds !== null) {
      if (result?.status !== 'pass') names.push(...uploadedBetas);
      // A release claims B-1, then B: once either is claimed, both stay.
      const previousBuilds = previous ? [previous.proofBuild, previous.build].filter(Number.isInteger) : [];
      if (previousBuilds.some(n => protectedBuilds.has(n))) previousBuilds.forEach(n => protectedBuilds.add(n));
      for (const n of previousBuilds) for (const arch of ARCHES) names.push(ASSET_NAME(arch, 'beta', n));
    }
    const removable = names.filter(name => { const m = BETA_NAME.exec(name); return !m || !protectedBuilds.has(Number(m[2])); });
    underHold('cleanup', owner => { for (const name of removable) deleteUnderLinuxHold(io, owner, name, draft); });
    if (previous?.stamp && previous.stamp !== stamp) { try { ssh(`rm -rf ${SERVER_EVIDENCE}/nightly-${previous.stamp}`); } catch { /* kept */ } }
  }
}
