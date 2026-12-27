// The Android privacy gate (tests/android/outbound-gate.mjs) must fail closed:
// any denylisted Google host fails it, an allowlisted flow passes only after
// its trigger, and a session whose pages never loaded is not-run, never a pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {WALKTHROUGH_KEY, WELCOME_FINISHED} from '../tests/android/support/welcome.mjs';
import {hostFrom, hostPattern, judge, netLogHosts, readNetLog, SESSION_PAGES} from '../tests/android/outbound-gate.mjs';

const lists = name => JSON.parse(fs.readFileSync(new URL(`../tests/android/${name}`, import.meta.url)));
const denylist = lists('outbound-denylist.json').hosts;
const START = 2, RESOLVE = 7, CONNECT = 9;
const netlog = (...extra) => ({
  constants: {logEventTypes: {URL_REQUEST_START_JOB: START, HOST_RESOLVER_MANAGER_REQUEST: RESOLVE, SOCKET_POOL_CONNECT_JOB: CONNECT}},
  events: [...SESSION_PAGES.map(url => ({type: START, params: {url, method: 'GET'}})), ...extra],
});
const verdict = (log, {allowlist = [], actions = [], reader = true} = {}) =>
  judge({...netLogHosts(log), pages: SESSION_PAGES, denylist, allowlist, actions, reader});

test('a clean session passes', () => {
  const result = verdict(netlog({type: RESOLVE, params: {host: 'example.com:443'}}, {type: CONNECT, params: {group_id: 'ssl/duckduckgo.com:443'}}));
  assert.equal(result.verdict, 'pass');
  assert.deepEqual(result.problems, []);
});

// Chromium looked up google.com whenever a page's address couldn't be found (patch 0135 turns that off).
test('the session opens an address that does not exist, and a lookup of google.com fails the gate', () => {
  assert.ok(SESSION_PAGES.some(page => new URL(page).hostname === 'no-such-site.example'));
  const result = verdict(netlog({type: RESOLVE, params: {host: 'google.com:443'}}));
  assert.equal(result.verdict, 'fail');
  assert.match(result.problems[0], /google\.com/);
});

test('a denylisted host fails the gate', () => {
  for (const event of [
    {type: START, params: {url: 'https://clientservices.googleapis.com/chrome-variations/seed'}},
    {type: RESOLVE, params: {host: 'safebrowsing.googleapis.com:443'}},
    {type: CONNECT, params: {group_id: 'ssl/clients4.google.com:443 <https://example.com same_site>'}},
    {type: CONNECT, params: {group_name: 'pm/www.gstatic.com:443'}},
    {type: START, params: {url: 'https://google.com/'}},
  ]) {
    const result = verdict(netlog(event));
    assert.equal(result.verdict, 'fail', JSON.stringify(event));
    assert.equal(result.problems.length, 1);
  }
});

test('an allowlisted flow passes only with its trigger', () => {
  const allowlist = [{host: 'passkeys.google.com', trigger: 'create passkey', reason: 'Credential Manager'}];
  const log = netlog({type: START, params: {url: 'https://passkeys.google.com/v1/create'}});
  assert.equal(verdict(log, {allowlist, actions: ['create passkey']}).verdict, 'pass');
  const untriggered = verdict(log, {allowlist, actions: ['open https://example.com/']});
  assert.equal(untriggered.verdict, 'fail');
  assert.match(untriggered.problems[0], /without its trigger "create passkey"/);
});

test('an empty session fails as not-run', () => {
  const empty = verdict({constants: {logEventTypes: {URL_REQUEST_START_JOB: START}}, events: []});
  assert.equal(empty.verdict, 'not-run');
  const partial = netlog(); partial.events.pop();
  assert.equal(verdict(partial).verdict, 'not-run');
  assert.throws(() => netLogHosts({constants: {}}), /no events/);
});

test('a session that never opened Reader Mode is not-run', () => {
  assert.equal(verdict(netlog(), {reader: false}).verdict, 'not-run');
});

test('the A0 allowlist is empty', () => {
  assert.deepEqual(lists('outbound-allowlist.json').flows, []);
});

test('host patterns cover the domain and its subdomains, nothing that only ends alike', () => {
  // The denylist's own entries, so the test covers the shipped patterns.
  const entry = glob => { assert.ok(denylist.includes(glob), glob); return hostPattern(denylist[denylist.indexOf(glob)]); };
  const google = entry('*.google.com');
  for (const host of ['google.com', 'www.google.com', 'a.b.google.com']) assert.ok(google.test(host), host);
  for (const host of ['notgoogle.com', 'google.com.evil.example', 'googlexcom']) assert.ok(!google.test(host), host);
  const clients = entry('clients*.google.com');
  assert.ok(clients.test('clients2.google.com'));
  assert.ok(!clients.test('x.clients2.google.com'));
  assert.ok(!clients.test('clients2xgooglexcom'));
});

test('hosts are read from every NetLog form', () => {
  assert.equal(hostFrom('https://User@Example.com:8443/path'), 'example.com');
  assert.equal(hostFrom('ssl/www.gstatic.com:443'), 'www.gstatic.com');
  assert.equal(hostFrom('[2001:db8::1]:443'), '2001:db8::1');
  assert.equal(hostFrom('https://[2001:db8::1]/'), '2001:db8::1');
  assert.equal(hostFrom(42), null);
});

test('a NetLog cut short when the app stops is still read', () => {
  const whole = JSON.stringify(netlog());
  assert.equal(readNetLog(whole.slice(0, -2) + ',\n').events.length, SESSION_PAGES.length);
  assert.throws(() => readNetLog('{"constants": {'), /not readable/);
});

// Runs the whole gate against a stand-in for adb. As on a phone, the welcome card covers the Island
// unless the preference was there when Blanc first started, and `pm clear` takes the preference away.
function session({covered = false} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outbound-session-'));
  try {
    fs.writeFileSync(`${dir}/adb`, `#!/bin/sh
echo "$*" >> "$DIR/trace"
case "$*" in
  devices) printf 'emulator-5554\tdevice\n';;
  *'emu avd name') echo fixture;;
  *'pm clear'*) rm -f "$DIR/prefs" "$DIR/started" "$DIR/island";;
  *shared_prefs*) echo "$*" > "$DIR/prefs";;
  *'am start'*) if [ ! -f "$DIR/started" ]; then touch "$DIR/started"; if [ -z "$COVERED" ] && grep -q ${WALKTHROUGH_KEY} "$DIR/prefs" 2>/dev/null; then touch "$DIR/island"; fi; fi;;
  *'cat /sdcard/blanc-ui.xml') if [ -f "$DIR/island" ]; then echo '<node resource-id="me.bnfy.blanc:id/blanc_island_domain" bounds="[0,0][10,10]" />'; else echo '<node text="Browse without pairing" bounds="[0,0][10,10]" />'; fi;;
  *blanc-netlog.json) cat "$DIR/netlog";;
esac
`, {mode: 0o755});
    fs.writeFileSync(`${dir}/sleep`, '#!/bin/sh\nexit 0\n', {mode: 0o755});
    fs.writeFileSync(`${dir}/netlog`, JSON.stringify(netlog()));
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('../tests/android/outbound-gate.mjs', import.meta.url)),
      '--apk', `${dir}/fixture.apk`, '--avd', 'fixture', '--package', 'me.bnfy.blanc', '--evidence', `${dir}/evidence`],
    {encoding: 'utf8', env: {...process.env, ANDROID_SERIAL: 'emulator-5554', PATH: `${dir}:${process.env.PATH}`, DIR: dir, COVERED: covered ? '1' : ''}});
    return {status: run.status, stderr: run.stderr, trace: fs.readFileSync(`${dir}/trace`, 'utf8'),
      report: JSON.parse(fs.readFileSync(`${dir}/evidence/outbound-android.json`, 'utf8'))};
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const steps = report => report.session.map(step => step.name);

test('a release build\'s welcome card is finished before Blanc first starts, so the session reaches Reader Mode', () => {
  const {report, trace, stderr} = session();
  assert.ok(steps(report).includes('open Reader Mode'), stderr);
  assert.match(trace, /input text \/reader/);
  // One launch from the reset to the end: a second would write its NetLog over the first one's.
  const visited = trace.slice(trace.indexOf('pm clear'), trace.indexOf('KEYCODE_HOME'));
  assert.doesNotMatch(visited, /force-stop|monkey/);
  assert.ok(visited.indexOf(WALKTHROUGH_KEY) < visited.indexOf('am start'));
});

test('a command to open Reader Mode is not enough: without its page the session is still not-run', () => {
  const {status, report} = session();
  assert.ok(steps(report).includes('open Reader Mode'));
  assert.ok(!steps(report).includes('try its fonts'));
  assert.equal(report.verdict, 'not-run');
  assert.equal(status, 1);
});

test('a session whose Island stays covered is not-run', () => {
  const {status, report} = session({covered: true});
  assert.ok(!steps(report).includes('open Reader Mode'));
  assert.equal(report.verdict, 'not-run');
  assert.equal(status, 1);
});

test('the welcome is finished under the name and type Blanc reads', () => {
  const store = fs.readFileSync(new URL('../blanc/android/java/src/org/chromium/blanc/settings/SettingsStore.java', import.meta.url), 'utf8');
  assert.ok(store.includes(`WALKTHROUGH_KEY = "${WALKTHROUGH_KEY}"`));
  assert.ok(store.includes('getInt(WALKTHROUGH_KEY, 0)'));
  const flow = fs.readFileSync(new URL('../blanc/android/java/src/org/chromium/blanc/firstrun/WalkthroughFlow.java', import.meta.url), 'utf8');
  const [, value] = new RegExp(`^<int name="${WALKTHROUGH_KEY}" value="(\\d+)" />$`).exec(WELCOME_FINISHED);
  assert.ok(Number(value) >= Number(/int VERSION = (\d+);/.exec(flow)[1]));
});
