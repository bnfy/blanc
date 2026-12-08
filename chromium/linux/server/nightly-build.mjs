#!/usr/bin/env node
// The Linux night's server phase (docs/superpowers/plans/2026-12-01-linux-nightly.md,
// Task 3). chromium/windows/server/nightly-bootstrap.sh (platform linux) holds
// the desktop checkout lock, checks the night's commit out in ~/blanc-desktop
// and runs this with BLANC_CHECKOUT_LOCK_OWNER:
//
//   node chromium/linux/server/nightly-build.mjs COMMIT BUILD STAMP
//
// BUILD is the public build B; the proof build is B-1. It applies the lane as
// the Windows night does, builds and packages both prototypes, then each beta
// at B-1 and at B, all through the guard with the night's flags. It prints one
// JSON line: {status: "built"|"stopped", phase, reason?, prototype?, beta?}.
// A stop is never forced past, and it puts back a beta args.gn it wrote but
// could not record.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {applyDesktopLane, Stop, stop, guardReason, GUARD_FLAGS, realIO} from '../../windows/server/nightly-build.mjs';
import {guardNamesOnlyArgs} from '../../release/daily/desktop-nightly-rules.mjs';
import {betaArgsFor, argsDrift} from '../../release/beta-args.mjs';

export const LINUX_OUTPUTS = Object.freeze([
  {name: 'BlancLinuxPrototype', arch: 'x64', beta: false},
  {name: 'BlancLinuxArm64Prototype', arch: 'arm64', beta: false},
  {name: 'BlancLinuxBeta', arch: 'x64', beta: true},
  {name: 'BlancLinuxArm64Beta', arch: 'arm64', beta: true},
]);
const ARM64_STAMP = 'build/linux/debian_bullseye_arm64-sysroot/.stamp';
const hashOf = data => crypto.createHash('sha256').update(data).digest('hex');

export function defaultLinuxPaths(stamp, home = os.homedir()) {
  const src = path.join(home, 'chromium-desktop/src');
  return {src, tree: path.join(home, 'blanc-desktop'), applied: path.join(home, 'chromium-desktop/.blanc-applied-source-map.json'),
    lock: path.join(home, 'chromium-desktop/.blanc-checkout.lock'),
    evidence: path.join(home, 'blanc-evidence/linux', `nightly-${stamp}`), gn: path.join(src, 'buildtools/linux64/gn'), node: process.execPath};
}

export function runLinuxNightBuild({commit, build, stamp, io, paths, token}) {
  const undo = [];
  try {
    if (!/^[0-9a-f]{40}$/.test(commit) || !Number.isInteger(build) || build < 2 || build > 9999 || !/^[0-9]{8}-[0-9]{4}$/.test(stamp)) stop('bad arguments');
    const {src, tree, evidence, gn, node, lock} = paths;
    let held = null;
    try { held = io.read(path.join(lock, 'owner')).trim(); } catch { held = null; }
    if (!token || held !== token) stop('the desktop checkout lock does not hold this night\'s token');

    const readJSON = file => JSON.parse(io.read(file));
    const must = (result, reason) => { if (result.status !== 0) stop(reason); return result; };
    const guard = (output, mode) => io.exec(node, [path.join(tree, 'chromium/tools/build.mjs'), src, mode, `--out=${output}`,
      ...(mode === '--record-environment' ? [] : GUARD_FLAGS)]);
    const check = output => {
      const checked = guard(output, '--check');
      if (checked.status !== 0) stop(guardReason(output, `${checked.stdout}${checked.stderr}`));
    };
    const buildOutput = output => {
      const built = guard(output, '--build');
      if (built.status !== 0) stop(guardReason(output, `${built.stdout}${built.stderr}`).replace('the build guard refused it', 'it did not build'));
    };
    const packageInto = (output, folder) => {
      must(io.exec(node, [path.join(tree, 'chromium/linux/package-candidate.mjs'), src, folder, `--out=${output}`],
        {env: {...process.env, BLANC_CHECKOUT_LOCK_OWNER: token}}), `${output}: did not package`);
      return readJSON(path.join(folder, 'package.json'));
    };

    applyDesktopLane({io, paths, undo});
    let sysroot = '';
    try { sysroot = io.read(path.join(src, ARM64_STAMP)).trim(); } catch { sysroot = ''; }
    if (!sysroot) stop('the arm64 sysroot is missing');

    // Each output's args.gn must be what its environment recorded and match
    // the committed file (a beta apart from its two version lines).
    for (const output of LINUX_OUTPUTS) {
      const out = path.join(src, 'out', output.name);
      const current = io.read(path.join(out, 'args.gn'));
      const committed = io.read(path.join(tree, 'chromium/linux/args', `${output.beta ? 'beta' : 'prototype'}-${output.arch}.gn`));
      if (readJSON(path.join(out, '.blanc-build-environment.json')).argsSha256 !== hashOf(current)) stop(`${output.name}: args.gn is not the one its environment recorded`);
      const drift = output.beta ? argsDrift(committed, current) : (current === committed ? [] : ['differs']);
      if (drift.length) stop(`${output.name}: args.gn differs from the committed arguments`);
    }

    const prototype = {};
    for (const output of LINUX_OUTPUTS.filter(o => !o.beta)) {
      must(io.exec(gn, ['gen', `out/${output.name}`], {cwd: src}), `${output.name}: gn gen failed`);
      check(output.name);
      buildOutput(output.name);
      prototype[output.arch] = packageInto(output.name, path.join(evidence, `prototype-${output.arch}`));
    }

    const beta = {proof: {}, release: {}};
    for (const output of LINUX_OUTPUTS.filter(o => o.beta)) {
      const argsFile = path.join(src, 'out', output.name, 'args.gn');
      const committed = io.read(path.join(tree, 'chromium/linux/args', `beta-${output.arch}.gn`));
      for (const [kind, number] of [['proof', build - 1], ['release', build]]) {
        const before = io.read(argsFile), intended = betaArgsFor(committed, {build: number});
        io.write(argsFile, intended);
        let recorded = false;
        undo.push(() => { if (!recorded) io.write(argsFile, before); });
        must(io.exec(gn, ['gen', `out/${output.name}`], {cwd: src}), `${output.name}: gn gen failed`);
        const checked = guard(output.name, '--check');
        if (checked.status !== 0) {
          const text = `${checked.stdout}${checked.stderr}`;
          if (!guardNamesOnlyArgs(text)) stop(guardReason(output.name, text));
          // Only this night's version edit may be recorded.
          if (io.read(argsFile) !== intended) stop(`${output.name}: args.gn is not the one this night wrote`);
          must(guard(output.name, '--record-environment'), `${output.name}: could not record its environment`);
          check(output.name);
        }
        recorded = true;
        buildOutput(output.name);
        beta[kind][output.arch] = packageInto(output.name, path.join(evidence, `beta-${number}-${output.arch}`));
      }
    }
    return {status: 'built', phase: 'build', prototype, beta};
  } catch (error) {
    for (const put of undo.reverse()) { try { put(); } catch { /* best effort; the next night's checks catch what remains */ } }
    if (error instanceof Stop) return {status: 'stopped', phase: 'build', reason: error.message};
    return {status: 'stopped', phase: 'build', reason: 'the server phase failed unexpectedly'};
  }
}

// The result also goes beside the night's evidence, written before the
// bootstrap lets go of the checkout lock, so a night whose SSH connection
// dropped can read it once the lock is gone (linux-nightly.mjs).
export function reportNightBuild(result, evidence) {
  const line = JSON.stringify(result);
  try {
    fs.mkdirSync(evidence, {recursive: true});
    fs.writeFileSync(path.join(evidence, 'server-result.json.tmp'), line + '\n');
    fs.renameSync(path.join(evidence, 'server-result.json.tmp'), path.join(evidence, 'server-result.json'));
  } catch { /* the printed line still answers a night that is connected */ }
  return line;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [commit, build, stamp] = process.argv.slice(2);
  const paths = defaultLinuxPaths(stamp);
  const result = runLinuxNightBuild({commit, build: Number(build), stamp, io: realIO(), paths, token: process.env.BLANC_CHECKOUT_LOCK_OWNER});
  console.log(/^[0-9]{8}-[0-9]{4}$/.test(stamp ?? '') ? reportNightBuild(result, paths.evidence) : JSON.stringify(result));
}
