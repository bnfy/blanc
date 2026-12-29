// Mac only. Run with a prototype runtime config and a new output folder.
// Native prefs, including the application-wide ones, live in a fresh profile.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {connect, pause, waitFor} from './lib/cdp.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {jsLiteral} from './lib/js-literal.mjs';

const [configFile, output] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
assert.equal(process.platform, 'darwin');
fs.mkdirSync(output);
const f = new NativeFixture();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-modes-'));
const keys = ['performance_tuning.battery_saver_mode.state',
  'blanc.performance.limit_fps', 'blanc.prototype.quiet_delay',
  'net.network_prediction_options', 'blanc.performance.custom'];
let page;
const read = () => page.eval(`Promise.all(${jsLiteral(keys)}.map(async key =>
    (await chrome.settingsPrivate.getPref(key)).value))`);
const ui = expression => page.eval(`(() => {
  function find(selector, root = document) {
    const match = root.querySelector(selector);
    if (match) return match;
    for (const node of root.querySelectorAll('*')) {
      if (!node.shadowRoot) continue;
      const sub = find(selector, node.shadowRoot);
      if (sub) return sub;
    }
  }
  const parent = find('settings-performance-page-index')?.shadowRoot;
  const el = parent?.querySelector('blanc-performance');
  const root = el?.shadowRoot;
  const $ = selector => root?.querySelector(selector);
  return ${expression};
})()`);
const current = () => ui(`$('input')?.getAttribute('aria-valuetext')`);
const expectMode = name => waitFor(current, result => result === name, name);
async function click(selector) {
  await ui(`$(${jsLiteral(selector)}).click()`);
  await waitFor(() => ui(`!$('.stops button')?.disabled`), Boolean, 'settings write');
}
async function capture(name) {
  await pause(300);
  const {data} = await page.send('Page.captureScreenshot', {format: 'png'});
  fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(data, 'base64'));
}
// The header belongs to the Island host and the body to chrome://settings.
// Change the browser appearance so both WebContents receive the same update.
async function setAppearance(value, mode) {
  await ui(`find('a[href="/appearance"]').click()`);
  const group = "find('#colorSchemeModeSelect')";
  await waitFor(() => ui(`!!${group}?.offsetHeight`), Boolean, 'Appearance controls');
  await ui(`[...${group}.querySelectorAll('label')].find(label =>
      label.textContent.trim().toLowerCase() === '${value}').querySelector('input').click()`);
  await waitFor(() => ui('document.documentElement.dataset.blancAppearance'),
      appearance => appearance === value, 'Settings ' + value);
  await ui(`find('a[href="/performance"]').click()`);
  await expectMode(mode);
  const canvas = await ui('getComputedStyle(document.documentElement).backgroundColor');
  await waitFor(() => f.host.eval(`getComputedStyle(
      document.querySelector('.settings-sheet-card')).backgroundColor`),
      background => background === canvas, 'Settings header matching ' + value + ' content');
}
async function open() {
  await f.host.eval("window.BlancPrototypeHost.api.openPage('settings','appearance').then(()=>true)");
  const target = await waitFor(async () => (await f.targets()).find(
      t => t.url.startsWith('chrome://settings/')), Boolean, 'Settings');
  page = await connect(target);
  f.connections.push(page);
  await waitFor(() => ui(`!!find('a[href="/performance"]')`), Boolean, 'Performance link');
  const before = await read();
  await ui(`find('a[href="/performance"]').click()`);
  await waitFor(current, Boolean, 'Performance mode');
  // Chromium's existing speed_page.ts migrates WIFI_ONLY_DEPRECATED
  // to equivalent STANDARD on first view. No other setting may change.
  if (before[3] === 1) {
    before[3] = 0;
    await waitFor(read, state => state[3] === 0, 'preloading migration');
  }
  assert.deepEqual(await read(), before, 'opening Performance changed preferences');
  await waitFor(() => ui(`[...root.querySelectorAll('img')].filter(
      img => img.naturalWidth > 0).length`), count => count === 5, 'rider artwork');
  assert.ok(await ui(`$('.hero').getBoundingClientRect().top >= 16`),
      'Performance artwork should clear the Settings header fade');
  assert.equal(await ui(`parent.querySelector('cr-view-manager').getBoundingClientRect().height`), 0);
}
try {
  await f.launch(config, path.join(temp, 'fixture'), {testHooks: false, diskAssets: false});
  const nt = (await f.targets()).find(t => t.url.includes('pages/newtab.html'));
  if (nt) {
    const tab = await connect(nt);
    await tab.eval("document.querySelector('#obSkip')?.click()");
    tab.close();
  }
  await open();
  const modes = [
    ['Conserve', 2, true, '30m', 2],
    ['Chill', 2, false, '30m', 2],
    ['Comfortable', 1, false, '1h', 0],
    ['Cook', 0, false, '6h', 0],
  ];
  await expectMode('Comfortable');
  assert.deepEqual(await read(), [...modes[2].slice(1), ''], 'default tuning');
  assert.equal(await ui(`$('[data-stop="2"]').getAttribute('aria-pressed')`), 'true');
  await capture('comfortable');
  for (const [index, [name, ...values]] of modes.entries()) {
    const button = '[data-stop="' + index + '"]';
    await click(button);
    if (index === 2) {
      assert.equal((await read())[3], 2, 'did not preserve the preloading opt-out');
      await click('.confirm button:last-child');
      await expectMode('Chill');
      await click(button);
      await click('.confirm button');
    }
    await expectMode(name);
    assert.deepEqual(await read(), [...values, '']);
    assert.equal(await ui(`[...root.querySelectorAll('img')].findIndex(
        img => img.hasAttribute('active'))`), index);
    assert.equal(await ui('el.scrollWidth > el.clientWidth'), false);
    if (index === 1) {
      assert.match(await ui(`root.querySelectorAll('dd')[1].textContent`), /120 Hz/);
      for (const value of ['light', 'dark']) {
        await setAppearance(value, name);
        await capture(value);
      }
    }
  }
  await click('[data-stop="1"]');
  await click('#advanced');
  await waitFor(() => ui(`parent.querySelector('cr-view-manager').getBoundingClientRect().height`),
      height => height > 0, 'expanded native controls');
  await ui(`(() => {
    const delay = $('#delay');
    delay.value = '6h';
    delay.dispatchEvent(new Event('change', {bubbles: true}));
  })()`);
  const custom = 'Custom · Based on Chill';
  await expectMode(custom);
  const prefs = await read();
  assert.deepEqual(prefs.slice(0, 4), [2, false, '6h', 2]);
  assert.equal(JSON.parse(prefs[4]).base, 1);
  assert.ok(await ui(`!!$('#undo').closest('.actions')`));
  await ui(`$('#delay').scrollIntoView({block:'center'})`);
  await capture('advanced');
  await click('#recall');
  await expectMode('Chill');
  await click('#recall');
  await expectMode(custom);
  await click('#forget');
  assert.equal((await read())[4], '');
  await click('#undo');
  await expectMode(custom);
  await f.stop();
  await f.start(f.base + '/initial');
  await open();
  await expectMode(custom);
  assert.deepEqual(await read(), prefs);
  await ui(`$('input').focus()`);
  for (const type of ['keyDown', 'keyUp']) {
    await page.send('Input.dispatchKeyEvent',
        {type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37});
  }
  await expectMode('Conserve');
  assert.deepEqual((await read()).slice(0, 4), modes[0].slice(1));
  console.log('Mac Performance modes, opt-out, Custom, Undo, restart and keyboard passed');
} finally {
  await f.close();
  fs.rmSync(temp, {recursive: true, force: true});
}
