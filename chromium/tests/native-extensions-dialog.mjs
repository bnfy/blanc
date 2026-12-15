// Mac Studio, logged-in session with Accessibility and Screen Recording.
// The profile, extension and local server are isolated by NativeFixture.
// Only the native uninstall prompt needs macOS input and window capture.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertNodeRuntime, assertRendering} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {jsLiteral} from './lib/js-literal.mjs';

const [file, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(file));
assertNodeRuntime();
assert.equal(process.platform, 'darwin');
assert.equal(fs.existsSync(out), false, 'expected a new results folder');
fs.mkdirSync(out, {recursive: true});
const extension = fileURLToPath(new URL('./fixtures/extensions-dialog/', import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json')));
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-extensions-dialog-'));
const f = new NativeFixture();
const w = createWorld(f);
const result = {candidate: config.candidate, checks: [], shots: []};
f.extraArgs = ['--load-extension=' + extension, '--disable-features=DisableLoadExtensionCommandLineSwitch'];
const wait = (read, label) => w.waitFor(read, Boolean, label, 12000);
const check = (expression, label) => wait(() => w.hostEval(expression), label);
const control = name => '#extensionContent [data-control="' + name + '"]';
const query = selector => 'document.querySelector(' + jsLiteral(selector) + ')';

async function capture(name, page = f.host) {
  await assertRendering(expression => page.eval(expression));
  const {data} = await page.send('Page.captureScreenshot', {format: 'png'});
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64'));
  result.shots.push(name + '.png');
}

async function click(selector) {
  const point = await wait(() => w.hostEval(`(() => {
    const node = ${query(selector)};
    if (!node || node.disabled) return null;
    node.scrollIntoView({block:'nearest'});
    const r = node.getBoundingClientRect();
    const x = r.x + r.width/2, y = r.y + r.height/2;
    return node.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
  })()`), 'clickable ' + selector);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await f.host.send('Input.dispatchMouseEvent', {type, ...point, button: 'left',
      buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1});
  }
}

const enabled = control('setExtensionEnabled');
const privateSwitch = control('setExtensionPrivate');
const site = control('setExtensionSiteAccess');
const checked = (selector, value) => check(query(selector) + '?.getAttribute("aria-checked") === "' + value + '"',
  selector + ' checked ' + value);
const panelOpen = '!document.getElementById("extensionsPanel").hidden';
let id, row;
async function openFixture() {
  assert.equal(await w.call('focusWindow'), true);
  await w.hostEval('window.BlancPrototypeHost.extensions()');
  await check(panelOpen, 'open Extensions');
  const found = await check(`[...document.querySelectorAll('#extensionList [data-extension-id]')]
    .find(el => el.querySelector('.extension-name').textContent === ${jsLiteral(manifest.name)})?.dataset.extensionId`,
    'fixture in the installed list');
  assert.match(found, /^[a-p]{32}$/);
  if (id) assert.equal(found, id);
  id = found;
  row = '#extension-' + id;
  await click(row + ' .extension-name');
  await check(`${query(row)}.getAttribute('aria-selected') === 'true' &&
    document.getElementById('extensionContent').textContent.includes(${jsLiteral(manifest.description)})`,
    'the local extension selected with its description');
  await checked(enabled, true);
}

async function expectPopup(name) {
  const popup = async () => (await f.targets()).find(t => t.url === 'chrome-extension://' + id + '/popup.html');
  const target = await wait(popup, 'fixture popup via ' + name);
  const page = await f.connectTarget(target);
  await wait(() => page.eval('document.readyState === "complete" && !!document.getElementById("fixture")'), 'popup content');
  assert.equal(await w.hostEval(panelOpen), false);
  await capture(name, page);
  await page.eval('window.close(), 1').catch(() => {});
  await wait(async () => !(await popup()), 'popup closed');
  result.checks.push('Opened the fixture popup via ' + name);
}

// A Chromium Views prompt lives outside the host renderer. Identify its new
// on-screen window by owner PID and capture just that window. Post Escape
// directly to the fixture process, even if another app has taken focus.
function quartz(code) {
  return execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e',
    'ObjC.import("CoreGraphics");' + code], {encoding: 'utf8', timeout: 5000}).trim();
}
function windows() {
  return JSON.parse(quartz(`JSON.stringify(ObjC.deepUnwrap($.CGWindowListCopyWindowInfo(
    $.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID)).filter(function(w) {
      return w.kCGWindowOwnerPID === ${f.process.pid} && w.kCGWindowBounds.Width > 160 &&
        w.kCGWindowBounds.Height > 80;
    }).map(function(w) { return w.kCGWindowNumber; }))`));
}

async function cancelRemoval() {
  const before = new Set(windows());
  await click(control('remove'));
  const prompt = await wait(() => windows().find(number => !before.has(number)), 'native removal prompt');
  assert.equal(await w.hostEval(panelOpen), true, 'native focus kept the Island open');
  execFileSync('/usr/sbin/screencapture', ['-x', '-o', '-l' + prompt, path.join(out, '07-remove.png')]);
  result.shots.push('07-remove.png');
  quartz(`[true, false].forEach(function(down) {
    $.CGEventPostToPid(${f.process.pid}, $.CGEventCreateKeyboardEvent(null, 53, down));
  })`);
  await wait(() => !windows().includes(prompt), 'uninstall prompt dismissed');
  await check(`${panelOpen} && document.hasFocus() && document.activeElement === ${query(control('remove'))}
    && !!${query(row + ' .extension-row-open')}`, 'focus back on Remove and the action still available');
  assert.equal((await w.native('extensionInstalled', [id]))?.enabled, true);
  await capture('08-cancelled');
  result.checks.push('Cancelling uninstall preserved the extension and returned focus to Remove');
}

try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: process.env.DISK_ASSETS === '1'});
  await installDriver(f.host);
  await assertRendering(expression => f.host.eval(expression));
  await w.reset();
  assert.equal(new URL(f.base).hostname, '127.0.0.1');
  await w.call('openTab', f.base + '/extensions-dialog');
  await openFixture();
  await capture('01-installed');
  for (const value of [false, true]) {
    await click(enabled);
    await checked(enabled, value);
    await check(`!!${query(row + ' .extension-row-open')} === ${value} &&
      ${query(control('open'))}?.disabled === ${!value}`, 'Island action availability ' + value);
    assert.equal((await w.native('extensionInstalled', [id]))?.enabled, value);
    await capture(value ? '03-enabled' : '02-disabled');
  }
  result.checks.push('Off removed the Island action, On restored it');
  await check(`${query(site)}?.value === 'site' && !${query(site)}.disabled`, 'initial loopback site access');
  // CDP eval supplies the gesture. The select's normal change handler sends
  // the original tab id and committed origin to the production bridge.
  await w.hostEval(`(() => {
    const select = ${query(site)};
    select.focus();
    select.value = 'click';
    if (select.value !== 'click') throw Error('On click is missing');
    select.dispatchEvent(new Event('change', {bubbles:true}));
  })()`);
  await check(query(site) + '?.value === "click"', 'refetched site access');
  await capture('04-on-click');
  await checked(privateSwitch, false);
  await click(privateSwitch);
  await checked(privateSwitch, true);
  await capture('05-private');
  result.checks.push('Changed access on the fixture origin and allowed private windows');
  await click(row + ' .extension-row-open');
  await expectPopup('06-row-open');
  await openFixture();
  await click('#extensionSearch');
  for (const type of ['keyDown', 'keyUp'])
    await f.host.send('Input.dispatchKeyEvent', {type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
  await expectPopup('06-enter');
  await openFixture();
  await cancelRemoval();
  result.result = 'pass';
} catch (error) {
  result.result = error.code === 'BLANC_ENVIRONMENT_STOP' ? 'blocked-environment' : 'fail';
  result.error = String(error.stack);
  process.exitCode = 1;
} finally {
  const exit = await f.close();
  if (exit?.code !== 0) { result.exit = exit; result.result = 'fail'; process.exitCode = 1; }
  const log = path.join(parent, 'fixture', 'browser.log');
  if (fs.existsSync(log)) fs.copyFileSync(log, path.join(out, 'browser.log'));
  fs.rmSync(parent, {recursive: true, force: true});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
