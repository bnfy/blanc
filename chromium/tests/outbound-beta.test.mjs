// The beta's outbound verdict is valid only when the pf controls and the
// network-log probe show up, and passes only when nothing a Blanc process
// could have sent was blocked and no network log names an outside host.
import test from 'node:test';
import assert from 'node:assert/strict';
import {netlogHosts, judgeBeta, dnsQuestion, readControls, parseProcessWatch} from './outbound/analyze-beta.mjs';
import {PROBE_HOST} from './outbound/beta-scenarios.mjs';

const T = iso => Date.parse(iso);
const run = {start: T('2026-11-14T10:00:00Z'), end: T('2026-11-14T10:10:00Z')};
const control = {name: 'tcp', address: '93.184.216.34', port: 443, started: '2026-11-14T10:00:10Z', finished: '2026-11-14T10:00:12Z', outcome: 'timed out'};
const controlHit = {at: T('2026-11-14T10:00:11Z'), address: control.address, port: 443};
const scenarios = [{name: 'startup-idle'}, {name: 'private-window'}];
const netlog = hosts => new Map(Object.entries(hosts));
const clean = () => ({controls: [control], pflog: [controlHit], run, scenarios, processWatch: {started: true, foreign: []},
  owners: new Map([['17.1.2.3', new Set(['apsd'])]]),
  netlogs: {'startup-idle': netlog({localhost: 9, [PROBE_HOST]: 3}), 'private-window': netlog({localhost: 4, [PROBE_HOST]: 2})}});

test('network logs give their hosts, even cut short', () => {
  const log = JSON.stringify({constants: {}, events: [{params: {url: 'https://clients2.google.com/x'}}, {params: {host: 'localhost:8080'}}, {params: {url: 'http://~NOTFOUND/'}}]});
  assert.deepEqual(Object.fromEntries(netlogHosts(log)), {'clients2.google.com': 1, localhost: 1});
  assert.deepEqual(Object.fromEntries(netlogHosts(log.slice(0, -2) + ',\n')), {'clients2.google.com': 1, localhost: 1});
  const lines = '{"constants": {},\n"events": [\n{"params":{"url":"https://a.example/"}},\n{"params":{"host":"b.example"}}]';
  assert.deepEqual(Object.fromEntries(netlogHosts(lines + '\n')), {'a.example': 1, 'b.example': 1}, 'only the closing brace missing');
  assert.deepEqual(Object.fromEntries(netlogHosts(lines.replace('{"params":{"host":"b.example"}}]', '{"params":{"host":"b.exa'))), {'a.example': 1}, 'cut inside an event');
  assert.throws(() => netlogHosts('not json'), /unreadable/);
});

test('a quiet beta passes; background services of the test account are only recorded', () => {
  const input = clean();
  input.pflog.push({at: T('2026-11-14T10:05:00Z'), address: '17.1.2.3', port: 443});
  const report = judgeBeta(input);
  assert.equal(report.verdict, 'pass', report.problems.join('; '));
  assert.deepEqual(Object.keys(report.backgroundDuringRun), ['17.1.2.3 (apsd)']);
});

test('the beta fails on its own outside traffic and the run is invalid without its proofs', () => {
  for (const [change, pattern] of [
    [i => i.pflog.push({at: T('2026-11-14T10:05:00Z'), address: '142.250.1.1', port: 443}), /a Blanc process could have made, to 142.250.1.1:443 \(no process seen\)/],
    [i => { i.owners.set('142.250.1.1', new Set(['Blanc Beta Helper'])); i.pflog.push({at: T('2026-11-14T10:05:00Z'), address: '142.250.1.1', port: 443}); }, /Blanc Beta Helper/],
    [i => i.netlogs['startup-idle'].set('clients2.google.com', 2), /startup-idle: the beta tried to reach clients2.google.com/],
    [i => i.netlogs['private-window'].delete(PROBE_HOST), /never names the probe host/],
    [i => delete i.netlogs['private-window'], /no network log/],
    [i => { i.pflog.length = 0; }, /control tcp .* was not seen in the pf log/],
    [i => { i.owners = new Map(); }, /nettop saw no connections/],
    [i => { i.run = null; }, /no start and end time/],
    [i => { i.processWatch = null; }, /the process watch did not run/],
    [i => { i.processWatch = {started: false, foreign: []}; }, /the process watch did not run/],
  ]) {
    const input = clean(); change(input);
    const report = judgeBeta(input);
    assert.equal(report.verdict, 'fail'); assert.match(report.problems.join('\n'), pattern);
  }
  const allowed = clean(); allowed.netlogs['startup-idle'].set('blanc.day', 1);
  assert.equal(judgeBeta({...allowed, allow: ['blanc.day']}).verdict, 'pass', 'an intended destination can be allowed by name');
});

test("the beta's own update feed is the update check, and only from a Blanc process", () => {
  const feed = {url: 'https://blanc.day/updates/chromium-beta/arm64.xml', addresses: ['104.21.32.108', '172.67.185.164']};
  const hit = address => ({at: T('2026-11-14T10:00:30Z'), address, port: 443});
  const checked = clean(); checked.owners.set('104.21.32.108', new Set(['Blanc Beta'])); checked.owners.set('172.67.185.164', new Set(['Blanc Beta']));
  checked.pflog.push(hit('104.21.32.108'), hit('172.67.185.164'), hit('104.21.32.108'));
  const report = judgeBeta({...checked, feed});
  assert.equal(report.verdict, 'pass', report.problems.join('; '));
  assert.deepEqual(report.updateFeed, {...feed, blockedAttempts: 3});
  assert.equal(judgeBeta(checked).verdict, 'fail', 'without --feed the same packets fail');
  const unnamed = clean(); unnamed.pflog.push(hit('104.21.32.108'));
  assert.equal(judgeBeta({...unnamed, feed}).verdict, 'fail', 'no process seen on the address');
  const other = clean(); other.owners.set('104.21.32.108', new Set(['Blanc Beta'])); other.pflog.push({...hit('104.21.32.108'), port: 80});
  assert.equal(judgeBeta({...other, feed}).verdict, 'fail', 'only HTTPS');
  const chromium = clean(); chromium.netlogs['startup-idle'].set('blanc.day', 1);
  assert.equal(judgeBeta({...chromium, feed}).verdict, 'fail', "the feed doesn't allow Chromium's own requests to its host");
});

test('DNS lookups of the probe host are the probe; any other name is the beta', () => {
  const line = name => `2026-11-14 10:05:00.000000 rule 0/0(match): block out on en0: 192.168.1.20.50000 > 192.168.1.1.53: 4242+ A? ${name}. (40)`;
  assert.equal(dnsQuestion(line(PROBE_HOST)), PROBE_HOST);
  assert.equal(dnsQuestion(line('Clients2.Google.com')), 'clients2.google.com');
  const probe = clean(); probe.pflog.push({at: T('2026-11-14T10:05:00Z'), address: '192.168.1.1', port: 53, line: line(PROBE_HOST)});
  const report = judgeBeta(probe);
  assert.equal(report.verdict, 'pass', report.problems.join('; ')); assert.equal(report.probeLookups, 1);
  const other = clean(); other.pflog.push({at: T('2026-11-14T10:05:00Z'), address: '192.168.1.1', port: 53, line: line('clients2.google.com')});
  assert.equal(judgeBeta(other).verdict, 'fail');
});

test('the active-session check fails on any outside host and needs the probe in every log', async () => {
  const {judgeActiveSession} = await import('./outbound/active-session.mjs');
  const names = ['startup-idle', 'relaunch', 'private-window'];
  const quiet = {localhost: 9, [PROBE_HOST]: 3};
  const logs = extra => Object.fromEntries(names.map(n => [n, netlog(n === 'private-window' ? {...quiet, ...extra} : quiet)]));
  assert.equal(judgeActiveSession(names, logs({})).verdict, 'pass');
  const google = judgeActiveSession(names, logs({'www.google.com': 20}));
  assert.equal(google.verdict, 'fail');
  assert.deepEqual(google.problems, ['private-window: the beta tried to reach www.google.com (20 network log entries)']);
  const noProbe = judgeActiveSession(names, {...logs({}), relaunch: netlog({localhost: 2})});
  assert.match(noProbe.problems[0], /relaunch: the network log never names the probe host/);
  assert.match(judgeActiveSession(names, {}).problems[0], /no network log/);
});

test('a failed browser control fails the check unless the owner waived it, and the waiver is reported', () => {
  const node = {name: 'node-tcp', outcome: 'timed out'}, browser = {name: 'browser-tcp', outcome: 'refused: Failed to fetch'};
  const ok = ['controls-before.json', {controls: [node, browser], browserError: null}];
  const failed = ['controls-after.json', {controls: [node], browserError: 'Error: Timeout waiting for debug port\n    at waitFor'}];
  assert.deepEqual(readControls([ok, ok]), {controls: [node, browser, node, browser], waived: null});
  assert.throws(() => readControls([ok, failed]), /controls-after\.json: the browser controls did not run/);
  assert.deepEqual(readControls([ok, failed], 'Owner, 2026-12-06'), {controls: [node, browser, node],
    waived: {browserControls: {reason: 'Owner, 2026-12-06', errors: ['controls-after.json: Error: Timeout waiting for debug port']}}});
  // The waiver never covers a run whose node-level controls are missing too.
  assert.throws(() => readControls([['controls-before.json', {controls: [], browserError: 'Error'}]], 'Owner'), /no controls ran/);
});

test('a process of a tested app running as another user fails the run', () => {
  const exe = '/Users/Shared/blanc-outbound/beta/Blanc Beta.app/Contents/Frameworks/Sparkle.framework/Versions/B/XPCServices/Downloader.xpc/Contents/MacOS/Downloader';
  const text = '# started 2026-11-14T10:00:00Z: processes of /Users/Shared/blanc-outbound/beta and /Users/Shared/blanc-outbound/prototype not running as uid 504\n' +
    `2026-11-14T10:05:00Z   502 4242 ${exe}\n2026-11-14T10:05:01Z   502 4242 ${exe}\n`;
  const watch = parseProcessWatch(text);
  assert.equal(watch.started, true); assert.equal(watch.foreign.length, 2);
  const report = judgeBeta({...clean(), processWatch: watch});
  assert.equal(report.verdict, 'fail');
  assert.deepEqual(report.problems, [`a process of a tested app ran outside the test user, so outside the pf rule: ${exe} as uid 502 (2 sample(s))`]);
  assert.deepEqual(parseProcessWatch('# started 2026-11-14T10:00:00Z: …\n'), {started: true, foreign: []});
  assert.equal(parseProcessWatch('').started, false, 'an empty file proves nothing');
  assert.equal(judgeBeta(clean()).processWatch.foreignSamples, 0);
});

test('the session check passes a quick start and refuses a slow or missing one', async () => {
  const {verdict, SLOW_MS} = await import('./outbound/session-check.mjs');
  assert.equal(verdict(1800).ok, true);
  assert.equal(verdict(SLOW_MS - 1).ok, true);
  assert.equal(verdict(SLOW_MS).ok, false);
  assert.match(verdict(31000).message, /took 31\.0 s.*Log blanc-test out and back in/);
  assert.match(verdict(null).message, /didn't start within 45 s/);
  assert.match(verdict(900, 'anthonyjloria').message, /starts in 900 ms as blanc-test in anthonyjloria's session/);
  const slow = verdict(31000, 'anthonyjloria').message;
  assert.match(slow, /took 31\.0 s to start as blanc-test in anthonyjloria's session/);
  assert.doesNotMatch(slow, /Log blanc-test out/, 'blanc-test needs no login of its own');
});

test("the release browser reads DevTools' port as a range-checked number and finds the app's executable", async () => {
  const {debugPort, executableOf} = await import('./outbound/release-browser.mjs');
  assert.equal(debugPort('54321\n/devtools/browser/abc\n'), 54321);
  for (const bad of ['', '0\n', '65536\n', '12a\n', 'http://x\n', '-1\n']) assert.equal(debugPort(bad), null, JSON.stringify(bad));
  assert.equal(executableOf('/Users/Shared/blanc-outbound/beta/Blanc Beta.app'), '/Users/Shared/blanc-outbound/beta/Blanc Beta.app/Contents/MacOS/Blanc Beta');
});
