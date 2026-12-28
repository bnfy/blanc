// The ⌘L panel's Other devices button: a click opens its drawer, both as soon
// as the panel shows and once it has settled. Night 20261228-0400 lost three of
// four first clicks on Windows (sync.feature:13). It records what each click hit.
//   node chromium/tests/native-devices-click.mjs CONFIG OUT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {seedRemoteDevices} from './lib/sync-fixture.mjs';
import {prepareSyncFixture} from './fork-steps/sync.mjs';

const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
assert.equal(fs.existsSync(out), false);
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, checks: [], rounds: []};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-devices-click-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const doc = `document.getElementById('overlay').contentDocument`;
const watch = `(() => {
  const d = ${doc}, win = d.defaultView, id = (n) => n ? (n.id || n.className?.baseVal || n.className || n.tagName).toString().slice(0, 40) : null;
  const box = () => { const b = d.getElementById('footerDevices').getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round); };
  win.__log = []; const t0 = win.performance.now();
  const add = (what, extra) => win.__log.push([Math.round(win.performance.now() - t0), what, ...extra]);
  if (!win.__watching) { win.__watching = true;
    for (const type of ['mousedown', 'mouseup', 'click']) d.addEventListener(type, (e) => win.__add(type, [id(e.target.closest('button') || e.target), Math.round(e.clientX), Math.round(e.clientY), ...box()]), true);
    new win.MutationObserver(() => win.__add('drawer', [d.getElementById('islandDrawer').hidden ? 'hidden' : 'shown'])).observe(d.getElementById('islandDrawer'), {attributes: true, attributeFilter: ['hidden']});
  }
  win.__add = add; add('start', box()); return 1; })()`;
const read = () => f.host.eval(`(() => { const d = ${doc}; return {log: d.defaultView.__log, open: !d.getElementById('islandDrawer').hidden,
  devices: d.querySelectorAll('#islandDrawer [data-device-id]').length, buttonHidden: d.getElementById('footerDevices').hidden,
  focus: d.activeElement?.id || d.activeElement?.tagName, mode: d.getElementById('panelAnchor').hidden ? 'none' : 'panel'}; })()`);
try {
  await prepareSyncFixture(w);
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host);
  await w.reset();
  await seedRemoteDevices(w, 1, 'MacBook Air', 3);
  for (const wait of [0, 1200]) for (let i = 0; i < 10; i++) {
    await w.call('openPanel');
    if (wait) await sleep(wait);
    await f.host.eval(watch);
    const round = {wait, i};
    try { await w.frame('overlay').locator('#footerDevices').click(); } catch (error) { round.clickError = error.message.slice(0, 160); }
    await sleep(1200);
    Object.assign(round, await read());
    result.rounds.push(round);
    await w.api('closeOverlay', ['test']).catch(() => 0);
    await sleep(500);
  }
  const opened = (wait) => result.rounds.filter((r) => r.wait === wait && r.open && r.devices === 1).length;
  result.opened = {immediately: opened(0), settled: opened(1200)};
  assert.equal(opened(1200), 10, 'every click on the settled panel opens the drawer');
  assert.equal(opened(0), 10, 'every click as the panel shows opens the drawer');
  result.checks.push('ten clicks as the panel shows and ten once it has settled each open Other devices');
  result.result = 'pass';
} catch (error) {
  result.result = 'fail';
  result.error = String(error.stack || error);
  process.exitCode = 1;
} finally {
  await f.close().catch(() => 0);
  try { await w.syncServer?.close?.(); } catch { /* the worker ends with the process */ }
  fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
  process.exit(process.exitCode ?? 0);
}
