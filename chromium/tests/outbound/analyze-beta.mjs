// Outbound-isolation verdict for the packaged beta (S1.1, beta). Reads one
// beta run's results folder: the pf log of every packet the test user sent
// off the Mac (all blocked), nettop's process attribution, the negative
// controls, beta-scenarios.json and each launch's Chromium network log.
//
// Valid only if every negative control appears in the pf log, nettop saw
// connections, every network log names the probe host (so the logs were
// read), and the process watch ran (process-uids.txt beside the pf log). The
// pf rule matches the test user's sockets only, so the run also fails if a
// process of the tested apps ran as anyone else (2026-12-14: the run now uses
// the owner's window-server session, whose launchd would start an XPC service
// of the app as the owner). Passes only if no pf block during the run, outside a control, could
// have come from a Blanc process, and no network log names an outside host
// other than the probe and the destinations the beta is meant to contact.
// A local-qualification beta has none: its update feed is on loopback and a
// fresh profile has no Sync. The network log shows Chromium's own requests
// only; Sparkle and macOS frameworks are covered by the pf log alone.
//
// --feed URL names the beta's own update feed (its Info.plist SUFeedURL).
// Sparkle checks it at launch once its daily check is due, so a release
// build's run may show blocked HTTPS to the feed's addresses; those count as
// the update check (reported, not a failure) only when nettop names a Blanc
// process on that very address (owner, 2026-11-15, after beta.5's run: beta.3
// and beta.4 passed only because the test account's check wasn't due).
//
//   node analyze-beta.mjs RESULTS [--allow HOST ...] [--feed URL] [--waive-browser-controls REASON] > report.json
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parsePflog, parseNettop, ownersOf} from './analyze.mjs';
import {PROBE_HOST} from './beta-scenarios.mjs';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const LOCAL = /^(22[4-9]|23\d)\.|^169\.254\.|^ff0|^fe80:/i;
const BLANC = /^Blanc /;

// Every host a Chromium network log names, with a count. Tolerates a log cut
// short when the browser was stopped (its closing brackets missing).
export function netlogHosts(text) {
  let data;
  const trimmed = text.trim().replace(/,\s*$/, '');
  // Chromium writes one event per line and closes the file at exit; a
  // browser stopped mid-write leaves it unclosed, or cut inside an event.
  const lastWhole = trimmed.lastIndexOf('},\n');
  for (const candidate of [trimmed, trimmed + '}', trimmed + ']}', trimmed + '}]}', ...(lastWhole > 0 ? [trimmed.slice(0, lastWhole + 1) + ']}'] : [])]) {
    try { data = JSON.parse(candidate); break; } catch {}
  }
  if (!data) throw Error('unreadable network log');
  const hosts = new Map();
  const add = value => {
    const m = typeof value === 'string' && /^(?:[a-z][a-z0-9+.-]*:\/\/)?(\[[^\]]+\]|[^/:?#\s]+)/i.exec(value);
    // "~NOTFOUND" is a --host-resolver-rules target (dry runs), not a host.
    if (m && !m[1].startsWith('~')) hosts.set(m[1].toLowerCase(), (hosts.get(m[1].toLowerCase()) ?? 0) + 1);
  };
  for (const e of data.events ?? []) for (const key of ['url', 'original_url', 'host']) add(e.params?.[key]);
  return hosts;
}

// The name a DNS query packet asks for, from tcpdump's decode
// ("… > 192.168.1.1.53: 4242+ A? example.com. (29)").
export function dnsQuestion(line = '') {
  return /\.53: \d+\+?(?: \[[^\]]*\])? [A-Za-z0-9]+\? (\S+?)\.? \(/.exec(line)?.[1]?.toLowerCase() ?? null;
}

// beta-root-remote.sh's process watch: a "# started" line, then one line per
// sample of a tested app's process that wasn't the test user's
// ("TIME UID PID PATH").
export function parseProcessWatch(text) {
  const lines = text.split('\n').filter(line => line.trim());
  return {started: lines.some(line => line.startsWith('# started ')), foreign: lines.filter(line => !line.startsWith('#'))};
}

export function judgeBeta({controls, pflog, owners, run, scenarios, netlogs, processWatch, allow = [], feed = null}) {
  const problems = [], windows = [], missingRoute = [];
  if (!processWatch?.started) problems.push('the process watch did not run: the run is invalid');
  else {
    const seen = new Map();
    for (const line of processWatch.foreign) {
      const [, uid, , ...exe] = line.trim().split(/\s+/);
      const key = `${exe.join(' ')} as uid ${uid}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    for (const [key, count] of seen) problems.push(`a process of a tested app ran outside the test user, so outside the pf rule: ${key} (${count} sample(s))`);
  }
  for (const c of controls) {
    if (/ENETUNREACH|EHOSTUNREACH|EADDRNOTAVAIL/.test(c.outcome)) { missingRoute.push(c.name); continue; }
    const from = Date.parse(c.started) - 1000, to = Date.parse(c.finished) + 2000;
    windows.push([from, to]);
    if (!pflog.some(p => p.at >= from && p.at <= to && p.address === c.address && p.port === c.port))
      problems.push(`control ${c.name} (${c.address}:${c.port}) was not seen in the pf log: the run is invalid`);
  }
  if (!run || !(run.start < run.end)) problems.push('the run has no start and end time: the run is invalid');
  if (!owners?.size) problems.push('nettop saw no connections: the run is invalid');
  if (!scenarios?.length) problems.push('no beta scenarios ran: the run is invalid');
  const during = p => run && p.at >= run.start && p.at <= run.end;
  const background = new Map(), blanc = new Map();
  let probeLookups = 0, feedAttempts = 0;
  const feedAddresses = new Set(feed?.addresses ?? []);
  for (const p of pflog) {
    if (!during(p) || windows.some(([from, to]) => p.at >= from && p.at <= to)) continue;
    // Chromium resolves names itself, so the page's probe host shows up as
    // DNS queries the pf block drops; those are the probe, not the beta.
    if (p.port === 53 && dnsQuestion(p.line) === PROBE_HOST) { probeLookups++; continue; }
    const {names, near} = ownersOf(owners, p.address);
    if (p.port === 443 && feedAddresses.has(p.address) && !near && names.some(n => BLANC.test(n))) { feedAttempts++; continue; }
    if (LOCAL.test(p.address) || (names.length && !names.some(n => BLANC.test(n)))) {
      const key = `${p.address} (${names.length ? (near ? 'near ' : '') + names.join(', ') : 'multicast or link-local'})`;
      background.set(key, (background.get(key) ?? 0) + 1);
    } else {
      const key = `${p.address}:${p.port} (${names.join(', ') || 'no process seen'})`;
      blanc.set(key, (blanc.get(key) ?? 0) + 1);
    }
  }
  for (const [key, count] of blanc) problems.push(`${count} blocked attempt(s) during the run that a Blanc process could have made, to ${key}`);
  const allowed = new Set([...LOOPBACK, PROBE_HOST, ...allow]);
  const hosts = {};
  for (const s of scenarios ?? []) {
    const seen = netlogs[s.name];
    if (!seen) { problems.push(`${s.name}: no network log: the run is invalid`); continue; }
    if (!seen.has(PROBE_HOST)) problems.push(`${s.name}: the network log never names the probe host: the run is invalid`);
    hosts[s.name] = Object.fromEntries(seen);
    for (const [host, count] of seen) if (!allowed.has(host)) problems.push(`${s.name}: the beta tried to reach ${host} (${count} network log entries)`);
  }
  return {verdict: problems.length ? 'fail' : 'pass', problems, missingRoute, controls: controls.length, probeLookups,
    pflogLines: pflog.length, processWatch: processWatch ? {started: processWatch.started, foreignSamples: processWatch.foreign.length} : null,
    ...(feed ? {updateFeed: {url: feed.url, addresses: [...feedAddresses], blockedAttempts: feedAttempts}} : {}),
    backgroundDuringRun: Object.fromEntries(background), netlogHosts: hosts,
    allowed: [...allowed], coverage: 'Chromium network stack via its network log; everything else (Sparkle, macOS frameworks) via the pf log only'};
}

// The controls of both runs. A run whose browser controls didn't start fails
// the check, unless the owner waived those controls for this beta (standing.json
// partWaivers, passed as --waive-browser-controls REASON): then the node-level
// controls it did run still count, each still has to show up blocked, and the
// report names the waiver and what failed.
export function readControls(files, waiveReason = null) {
  const errors = [];
  const controls = files.flatMap(([name, data]) => {
    if (data.browserError) {
      if (!waiveReason) throw Error(`${name}: the browser controls did not run: ${data.browserError}`);
      if (!data.controls?.some(c => c.name.startsWith('node-'))) throw Error(`${name}: no controls ran`);
      errors.push(`${name}: ${String(data.browserError).split('\n')[0]}`);
    }
    return data.controls;
  });
  return {controls, waived: errors.length ? {browserControls: {reason: waiveReason, errors}} : null};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [results, ...rest] = process.argv.slice(2);
  if (!results) throw Error('Usage: analyze-beta.mjs RESULTS [--allow HOST ...]');
  const allow = rest.filter((v, i) => rest[i - 1] === '--allow');
  const feedUrl = rest.find((v, i) => rest[i - 1] === '--feed');
  let feed = null;
  if (feedUrl) {
    const url = new URL(feedUrl);
    if (url.protocol !== 'https:') throw Error(`--feed must be an https address: ${feedUrl}`);
    feed = {url: url.href, addresses: (await dns.lookup(url.hostname, {all: true})).map(a => a.address)};
  }
  const read = name => fs.readFileSync(path.join(results, name), 'utf8');
  const waiveBrowser = rest.find((v, i) => rest[i - 1] === '--waive-browser-controls') ?? null;
  const {controls, waived} = readControls(['controls-before.json', 'controls-after.json'].map(name => [name, JSON.parse(read(name))]), waiveBrowser);
  const steps = [...read('user.log').matchAll(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ) (.*)$/gm)];
  const run = steps.length > 1 ? {start: Date.parse(steps[0][1]), end: Date.parse(steps.at(-1)[1])} : null;
  const {scenarios} = JSON.parse(read('beta-scenarios.json'));
  const netlogs = Object.fromEntries(scenarios.map(s => [s.name, netlogHosts(read(s.netlog))]));
  // root.sh writes the pf log into results/, the beta run's parent folder.
  const pflogFile = [path.join(results, 'pflog.txt'), path.join(results, '..', 'pflog.txt')].find(f => fs.existsSync(f));
  if (!pflogFile) throw Error('no pf log (pflog.txt) beside the results');
  // beta-root-remote.sh writes the process watch beside the pf log.
  const watchFile = path.join(path.dirname(pflogFile), 'process-uids.txt');
  const processWatch = fs.existsSync(watchFile) ? parseProcessWatch(fs.readFileSync(watchFile, 'utf8')) : null;
  const report = judgeBeta({controls, pflog: parsePflog(fs.readFileSync(pflogFile, 'utf8')), owners: parseNettop(read('nettop.csv')), run, scenarios, netlogs, processWatch, allow, feed});
  if (waived) report.waived = waived;
  console.log(JSON.stringify(report, null, 2));
  if (report.verdict !== 'pass') process.exitCode = 1;
}
