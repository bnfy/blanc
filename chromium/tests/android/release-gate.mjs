// Emulator release gate. No approved exclusions until a real release APK discovers hook failures.
// NetLog covers Chromium traffic only; the separate server packet capture remains required.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
export function androidPackage(value = process.env.BLANC_ANDROID_PACKAGE ?? 'me.bnfy.blanc.dev') {
  if (!['me.bnfy.blanc.dev', 'me.bnfy.blanc'].includes(value)) throw Error('Unsupported Android package');
  return value;
}
// Conservative direct compile-guard proof. Indirect Java/GN or native guards need a reviewed
// proof added here when discovery first proposes an exclusion, never an unguarded switch match.
function guardedSwitch(source, need) {
  const active = [];
  let found = false, unsafe = false;
  for (const line of source.split('\n')) {
    if (/^\s*#\s*if(?:def|ndef)?\b/.test(line)) active.push(/^\s*#\s*if\s+BUILDFLAG\(ENABLE_BLANC_TEST_HOOKS\)\s*$/.test(line));
    else if (/^\s*#\s*(else|elif)\b/.test(line)) { if (active.length) active[active.length - 1] = false; }
    else if (/^\s*#\s*endif\b/.test(line)) active.pop();
    if (line.includes(`HasSwitch("${need.slice(2)}")`)) { found = true; if (!active.includes(true)) unsafe = true; }
  }
  return {found, unsafe};
}
export function validateExclusions(entries, scenarios, sources) {
  if (!Array.isArray(entries)) throw Error('Exclusions must be an array');
  const ids = new Set(scenarios.match(/@F\d+-\d+\b/g) ?? []), used = new Set();
  for (const entry of entries) {
    if (!entry || !ids.has(entry.scenario) || used.has(entry.scenario) || typeof entry.reason !== 'string' || !entry.reason.trim()
      || typeof entry.needs !== 'string' || !/^--blanc-[a-z0-9-]+$/.test(entry.needs)) throw Error('Invalid exclusion scenario, needs or reason');
    const proof = sources.map(source => guardedSwitch(source, entry.needs));
    if (!proof.some(p => p.found) || proof.some(p => p.unsafe)) throw Error(`Exclusion ${entry.scenario} lacks ENABLE_BLANC_TEST_HOOKS proof`);
    // split-install.sh runs F12-1 on the Play-style install regardless, so it can't be excluded.
    if (entry.scenario === '@F12-1') throw Error('@F12-1 runs on the split install and cannot be excluded');
    used.add(entry.scenario);
  }
  return entries;
}
function files(dir, pattern) {
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name), pattern)
    : pattern.test(e.name) ? [fs.readFileSync(path.join(dir, e.name), 'utf8')] : []);
}
function command(program, args, options = {}) {
  const r = spawnSync(program, args, {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options});
  if (r.error || r.status !== 0) throw Error(`${path.basename(program)} failed: ${r.error?.message ?? r.stderr ?? r.status}`);
  return r.stdout;
}
// Every scenario in a cucumber report ran and passed; an empty report is a failure.
function scenariosPassed(file) {
  const scenarios = JSON.parse(fs.readFileSync(file, 'utf8')).flatMap(f => f.elements ?? []).filter(e => e.type === 'scenario');
  return scenarios.length > 0 && scenarios.every(s => s.steps?.length && [...(s.before ?? []), ...s.steps, ...(s.after ?? [])].every(step => step.result?.status === 'passed'));
}
function main([apkArg, evidenceArg, flag, bundleArg, ...extra]) {
  if (!apkArg || !evidenceArg || flag !== '--bundle' || !bundleArg || extra.length) throw Error('Usage: release-gate.sh <apk> <evidence> --bundle <aab>');
  const apk = path.resolve(apkArg), evidence = path.resolve(evidenceArg), bundle = path.resolve(bundleArg);
  // Never reuse a previous gate report or child evidence as a current pass.
  fs.mkdirSync(evidence, {recursive: true});
  const fd = fs.openSync(path.join(evidence, 'release-gate.json'), 'wx');
  const report = {schema: 1, package: null, apkSHA256: null, bundleSHA256: null, sourceCommit: null, verdict: 'fail', exclusions: [], results: [],
    exclusionDiscovery: 'pending-real-release-apk', scope: 'Chromium NetLog only; OS/Play services packet capture is separate'};
  const fail = [];
  try {
    report.apkSHA256 = crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex');
    report.bundleSHA256 = crypto.createHash('sha256').update(fs.readFileSync(bundle)).digest('hex');
    report.sourceCommit = command('git', ['-C', repo, 'rev-parse', '--verify', 'HEAD^{commit}']).trim();
    if (!/^[a-f0-9]{40}$/.test(report.sourceCommit)) throw Error('Invalid source commit');
    // The commit only vouches for the gate if the runner's tree is that commit: no edited scripts or scenarios.
    if (command('git', ['-C', repo, 'status', '--porcelain', '--untracked-files=no']).trim()) throw Error('The gate runner\'s tree has uncommitted changes');
    report.package = /^package: name='([^']+)'/m.exec(command('aapt2', ['dump', 'badging', apk]))?.[1] ?? null;
    if (report.package !== 'me.bnfy.blanc') throw Error('APK package must be me.bnfy.blanc');
    report.exclusions = validateExclusions(JSON.parse(fs.readFileSync(path.join(here, 'release-gate-exclusions.json'), 'utf8')),
      files(path.join(repo, 'spec/acceptance'), /\.feature$/).join('\n'), files(path.join(repo, 'chromium/blanc'), /\.(?:cc|h|java)$/));
    // Exclusive child directories ensure no stale child report can satisfy this run.
    fs.mkdirSync(path.join(evidence, 'outbound'));
    fs.mkdirSync(path.join(evidence, 'acceptance'));
    fs.mkdirSync(path.join(evidence, 'split-install'));
    const env = {...process.env, BLANC_ANDROID_PACKAGE: report.package};
    delete env.BLANC_GATE_ONLY; delete env.BLANC_GATE_SKIP;
    const run = (name, program, args) => {
      const log = fs.openSync(path.join(evidence, `${name}.log`), 'wx');
      let r;
      try { r = spawnSync(program, args, {cwd: repo, env, stdio: ['ignore', log, log]}); }
      finally { fs.closeSync(log); }
      const pass = !r.error && r.status === 0;
      report.results.push({name, verdict: pass ? 'pass' : 'fail', exitCode: r.status, error: r.error?.message});
      if (!pass) fail.push(name);
      return pass;
    };
    if (run('outbound', process.execPath, [path.join(here, 'outbound-gate.mjs'), '--apk', apk, '--package', report.package,
      '--avd', process.env.BLANC_ANDROID_AVD ?? 'android_36_google_apis_x64', '--evidence', path.join(evidence, 'outbound')])) {
      const privacy = JSON.parse(fs.readFileSync(path.join(evidence, 'outbound/outbound-android.json'), 'utf8'));
      if (privacy.verdict !== 'pass') { fail.push('outbound-report'); report.results[0].verdict = 'fail'; }
    }
    const tags = report.exclusions.length ? ['--tags', `not (${report.exclusions.map(e => e.scenario).join(' or ')})`] : [];
    if (run('acceptance', 'bash', [path.join(here, 'acceptance/run.sh'), apk, path.join(evidence, 'acceptance'), ...tags])
      && !scenariosPassed(path.join(evidence, 'acceptance/acceptance.json'))) { fail.push('acceptance-report'); report.results.at(-1).verdict = 'fail'; }
    // Then the bundle, installed as Google Play's split APKs, must still block (F12-1).
    if (run('split-install', 'bash', [path.join(here, 'split-install.sh'), bundle, path.join(evidence, 'split-install')])
      && !scenariosPassed(path.join(evidence, 'split-install/acceptance/acceptance.json'))) { fail.push('split-install-report'); report.results.at(-1).verdict = 'fail'; }
    if (!fail.length) report.verdict = 'pass';
  } catch (error) { fail.push(error.message); report.error = error.message; }
  finally { fs.writeFileSync(fd, JSON.stringify(report, null, 2) + '\n'); fs.closeSync(fd); }
  console.log(report.verdict === 'pass' ? 'Release gate: pass' : `Release gate: FAIL (${fail.join(', ')})`);
  if (report.verdict !== 'pass') process.exitCode = 1;
}
// Real paths: on macOS a temp or symlinked path (/var → /private/var) would otherwise never match.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(`Release gate: FAIL (${error.message})`); process.exitCode = 1; }
}
