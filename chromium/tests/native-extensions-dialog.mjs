// Mac Studio, logged-in session with Accessibility and Screen Recording.
// The profile, extension and local server are isolated by NativeFixture.
// Only the native uninstall prompt needs macOS input and window capture.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {pause} from './lib/cdp.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertNodeRuntime, assertRendering, EnvironmentStop} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {jsLiteral} from './lib/js-literal.mjs';

const [file, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(file));
assertNodeRuntime();
assert.equal(process.platform, 'darwin');
assert.equal(fs.existsSync(out), false, 'expected a new results folder');
fs.mkdirSync(out, {recursive: true});
const extension = fileURLToPath(new URL('./fixtures/extensions-dialog/', import.meta.url));
const artwork = new URL('../blanc/island/pages/icon-sunrise-gold.png', import.meta.url);
const attentionNotices = Object.values(JSON.parse(fs.readFileSync(
  new URL('../blanc/fork-strings.json', import.meta.url)))['extensions.buttonAttention']);
const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json')));
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-extensions-dialog-'));
const result = {candidate: config.candidate, checks: [], shots: []};
let f, w, id, row;
const wait = (read, label) => w.waitFor(read, Boolean, label, 12000);
const check = (expression, label) => wait(() => w.hostEval(expression), label);
const control = name => '#extensionContent [data-control="' + name + '"]';
const query = selector => 'document.querySelector(' + jsLiteral(selector) + ')';

// Chromium protects extensions.ui.developer_mode on disk. Use the same
// profile API as chrome://extensions' Developer mode switch in this fixture.
async function enableDeveloperMode() {
  const url = 'chrome://extensions/';
  const {targetId} = await f.browser.send('Target.createTarget', {url});
  const target = await wait(async () => (await f.targets()).find(t => t.id === targetId && t.url === url),
    'Chrome extension settings');
  const settings = await f.connectTarget(target);
  await wait(() => settings.eval('!!globalThis.chrome?.developerPrivate'), 'extension settings API');
  await settings.eval('chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode: true})');
  await wait(() => settings.eval('chrome.developerPrivate.getProfileConfiguration().then(p => p.inDeveloperMode)'),
    'Developer mode enabled in the disposable profile');
  await f.browser.send('Target.closeTarget', {targetId});
}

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
const translated = key => 'document.getElementById("strip").contentWindow.blancI18n.t(' +
  jsLiteral('extensions.' + key) + ')';
async function appearance(theme) {
  assert.equal(await w.call('setAppearance', theme), theme);
  await check(`(document.documentElement.dataset.theme ||
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === ${jsLiteral(theme)}`,
    'host appearance ' + theme);
}
async function closePanel() {
  await w.hostEval('window.BlancPrototypeHost.extensions()');
  await check('document.getElementById("extensionsPanel").hidden', 'close Extensions');
}
async function openFixture(on = true) {
  assert.equal(await w.call('focusWindow'), true);
  await w.hostEval('window.BlancPrototypeHost.extensions()');
  await check(panelOpen, 'open Extensions');
  await check(`!${query('#extensionsBack')}.getClientRects().length &&
    !${query('#extensionListBack')}.getClientRects().length`, 'direct open has no back button');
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
  await checked(enabled, on);
}

async function icons() {
  return check(`(() => {
    const images = [${query(row + ' img.extension-icon')}, ${query('.extension-hero img.extension-icon')}];
    return images.every(img => img?.naturalWidth > 0) && images.map(img => img.src);
  })()`, 'decoded row and hero icons');
}

async function expectPopup(name) {
  const popup = async () => (await f.targets()).find(t => t.url === 'chrome-extension://' + id + '/popup.html');
  const target = await wait(popup, 'fixture popup via ' + name);
  const page = await f.connectTarget(target);
  await wait(() => page.eval('document.readyState === "complete" && !!document.getElementById("fixture")'), 'popup content');
  assert.equal(await w.hostEval(panelOpen), false);
  const popupState = () => w.native('autoHideState');
  const opened = await popupState();
  assert.equal(opened.extensionPopup, true);
  assert.equal(opened.extensionPopupHasReturnTab, true, 'a newly opened dialog popup owns the focus return');
  await capture(name, page);
  await page.eval('window.close(), 1').catch(() => {});
  await wait(async () => !(await popup()), 'popup closed');
  await w.waitFor(popupState, state => !state.extensionPopup && state.extensionPopupHasReturnTab === false,
    'popup released its focus return', 12000);
  result.checks.push('Opened the fixture popup via ' + name);
}

// Check the pixels from Views independently of the button's attention flag.
// The native hook clears to the Island surface, sampled at the corner.
function inspectButton({width, height, pixels}) {
  const luminance = (r, g, b) => {
    const linear = c => c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4;
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  };
  const surface = luminance(pixels[0], pixels[1], pixels[2]);
  let amber = 0, contrasting = 0, glyph = 0;
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      const i = 4 * (y * width + x);
      const [r, g, b, a] = pixels.slice(i, i + 4);
      const ink = luminance(r, g, b);
      const contrast = (Math.max(surface, ink) + 0.05) / (Math.min(surface, ink) + 0.05);
      if (x < width / 2 && contrast > 1.5) ++glyph;
      if (x >= width * 0.6 && y < height * 0.4 && a === 255 &&
          r >= 160 && r - g >= 35 && g - b >= 70 && b < 60) {
        ++amber;
        if (contrast >= 3) ++contrasting;
      }
    }
  }
  return {amber, contrasting, glyph, theme: surface > 0.5 ? 'light' : 'dark'};
}

function checkButtonLabels({accessibleName, accessibleDescription, tooltip}, attention, name) {
  assert.ok(accessibleName.trim(), name + ' nonempty accessible name');
  assert.ok(!attentionNotices.some(text => accessibleName.includes(text)), name + ' notice excluded from the name');
  let stateText = tooltip;
  if (attention) {
    assert.ok(attentionNotices.includes(accessibleDescription), name + ' localized description');
    const suffix = '\n' + accessibleDescription;
    assert.ok(tooltip.endsWith(suffix), name + ' notice on its own tooltip line');
    stateText = tooltip.slice(0, -suffix.length);
  } else {
    assert.equal(accessibleDescription, '', name + ' cleared description');
  }
  assert.ok(stateText.trim(), name + ' kept the tooltip state');
  assert.ok(!attentionNotices.some(text => stateText.includes(text)), name + ' no extra notice in tooltip');
}

async function captureButton(theme, attention) {
  const name = theme + '-button-' + (attention ? 'attention' : 'clear');
  const {state, paint} = await w.waitFor(async () => {
    const state = await w.native('extensionsButtonState');
    if (state?.attention !== attention) return null;
    assert.match(state.image, /^data:image\/png;base64,/);
    const bitmap = await w.hostEval(`(async () => {
      const image = new Image();
      image.src = ${jsLiteral(state.image)};
      await image.decode();
      const {width, height} = image;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      context.drawImage(image, 0, 0);
      return {width, height, pixels: Array.from(context.getImageData(0, 0, width, height).data)};
    })()`);
    return {state, paint: inspectButton(bitmap)};
  }, value => value?.paint.theme === theme, 'painted Extensions button ' + name, 12000);
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(state.image.split(',')[1], 'base64'));
  result.shots.push(name + '.png');
  assert.equal(state.attention, attention);
  assert.ok(paint.glyph >= 8, name + ' contains the puzzle glyph');
  if (attention) {
    assert.ok(paint.contrasting >= 8, name + ' has upper-right amber pixels with at least 3:1 contrast');
  } else {
    assert.equal(paint.amber, 0, name + ' has no upper-right amber pixels');
  }
  checkButtonLabels(state, attention, name);
  result.checks.push(name + ' verified the puzzle, dot, accessible name, description and tooltip');
}

async function cancelReload() {
  // CDP can dispatch clicks behind a native sheet. Wait for Chromium's
  // identified reload prompt and use its own Cancel action through Views.
  const prompt = () => w.native('extensionReloadPrompt');
  await w.waitFor(prompt, state => state?.visible && state.active, 'site access reload prompt', 12000);
  assert.equal(await w.native('extensionReloadPrompt', ['watching']), false);
  assert.equal(await w.hostEval(panelOpen), true, 'native focus kept the Island open');
  assert.equal(await w.native('extensionReloadPrompt', ['cancel']), true);
  await w.waitFor(prompt, state => !state, 'reload prompt destroyed', 12000);
  await check(`${panelOpen} && document.hasFocus() && ${query(site)}?.value === 'click'`,
    'focus back in Extensions with On click preserved');
  result.checks.push('Cancelled the site access reload prompt and kept On click');
}

// The uninstall prompt lives outside the host renderer. Identify its new
// on-screen window by owner PID and capture just that window. Post Escape
// directly to the fixture process, even if another app has taken focus.
function uninstallAccess(operation, run) {
  try { return run(); }
  catch {
    throw new EnvironmentStop(`Cannot ${operation} for the native uninstall check. ` +
      'Run in a logged-in macOS desktop session with Screen Recording and Accessibility ' +
      'allowed for the runner. An SSH session may lack this access.');
  }
}
function quartz(code) {
  return execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e',
    'ObjC.import("CoreGraphics");' + code], {encoding: 'utf8', timeout: 5000, stdio: 'pipe'}).trim();
}
function windows() {
  return uninstallAccess('list the fixture windows with CGWindowList', () => {
    const ids = JSON.parse(quartz(`JSON.stringify(ObjC.deepUnwrap($.CGWindowListCopyWindowInfo(
      $.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID)).filter(function(w) {
        return w.kCGWindowOwnerPID === ${f.process.pid} && w.kCGWindowBounds.Width > 160 &&
          w.kCGWindowBounds.Height > 80;
      }).map(function(w) { return w.kCGWindowNumber; }))`));
    if (!Array.isArray(ids) || !ids.length) throw Error('No visible fixture window');
    return ids;
  });
}
// The shared CDP poll retries thrown errors. A desktop permission failure
// should stop this run immediately and retain its environment classification.
async function waitForRemovalWindow(read, label) {
  const deadline = Date.now() + 12000;
  do {
    const value = read(windows());
    if (value) return value;
    await pause(100);
  } while (Date.now() < deadline);
  assert.fail('Timeout waiting for ' + label);
}

async function cancelRemoval() {
  const before = new Set(windows());
  await click(control('remove'));
  const prompt = await waitForRemovalWindow(ids => ids.find(number => !before.has(number)), 'native removal prompt');
  assert.equal(await w.hostEval(panelOpen), true, 'native focus kept the Island open');
  uninstallAccess('capture the uninstall prompt', () => execFileSync('/usr/sbin/screencapture',
    ['-x', '-o', '-l' + prompt, path.join(out, '07-remove.png')], {stdio: 'pipe', timeout: 5000}));
  result.shots.push('07-remove.png');
  uninstallAccess('send Escape to the uninstall prompt', () => quartz(`
    if (!$.CGPreflightPostEventAccess()) throw Error('Accessibility required');
    [true, false].forEach(function(down) {
      $.CGEventPostToPid(${f.process.pid}, $.CGEventCreateKeyboardEvent(null, 53, down));
    })`));
  await waitForRemovalWindow(ids => !ids.includes(prompt), 'uninstall prompt dismissed');
  await check(`${panelOpen} && document.hasFocus() && document.activeElement === ${query(control('remove'))}
    && !!${query(row + ' .extension-row-open')}`, 'focus back on Remove and the action still available');
  assert.equal((await w.native('extensionInstalled', [id]))?.enabled, true);
  await capture('08-cancelled');
  result.checks.push('Cancelling uninstall preserved the extension and returned focus to Remove');
}

async function captureLayouts(theme) {
  await capture(theme + '-installed');
  await click('#extensionsDiscover');
  await check(`${query('#extensionSearch')}.placeholder === ${translated('store.search')} &&
    ${query('#extensionEmpty h2')}?.textContent === ${translated('store.welcome')} &&
    ${query('#extensionEmpty .extension-link')}?.textContent === ${translated('store.browse')} &&
    !${query('#extensionSearch')}.value`, 'Discover without a query');
  await capture(theme + '-discover-empty');
  await click('#extensionSearch');
  await f.host.send('Input.insertText', {text: 'reader'});
  await check(`${query('#extensionSearch')}.value === 'reader' && (
    !!${query('#extensionList [data-extension-id]')} ||
    (${query('#extensionEmpty .extension-link')}?.textContent === ${translated('store.more')} &&
      (${query('#extensionEmpty')}.textContent.startsWith(${translated('store.error')}) ||
       ${query('#extensionEmpty')}.textContent.startsWith(${translated('store.empty')}))))`, 'Store search settled');
  await capture(theme + '-discover-query');
  await closePanel();
  const {width, height} = await w.call('windowContentBounds');
  await w.call('setWindowContentSize', 700, height);
  await check('innerWidth < 760', 'narrow host');
  await openFixture();
  await check(`${query('#extensionListBack img')}.getBoundingClientRect().width > 0 &&
    !!${query('.extensions-heading #extensionListBack')} &&
    ${query('#extensionListBack')}.getAttribute('aria-label') === ${translated('listBack')} &&
    !${query('#extensionsBack')}.getClientRects().length &&
    ${query('#extensionDetail')}.getBoundingClientRect().width > 0 &&
    !${query('.extension-catalog')}.getClientRects().length`, 'one column with only Back to list in the header');
  await capture(theme + '-narrow-detail');
  await closePanel();
  await w.call('setWindowContentSize', width, height);
  await check('innerWidth >= 760', 'restored host');
  result.checks.push('Captured Installed, Discover, search and narrow detail in ' + theme);
}

const themes = ['light', 'dark'];
const placeholderIcons = {};
async function exerciseDialog() {
  await appearance('light');
  await openFixture();
  assert.equal(await w.hostEval(query(privateSwitch) + '.hasAttribute("aria-describedby")'), false,
    'Developer mode is on in the main profile');
  const [, hero] = await icons();
  await capture('01-installed');
  for (const value of [false, true]) {
    await click(enabled);
    await checked(enabled, value);
    await check(`!!${query(row + ' .extension-row-open')} === ${value} &&
      ${query(control('open'))}?.disabled === ${!value}`, 'Island action availability ' + value);
    assert.equal((await w.native('extensionInstalled', [id]))?.enabled, value);
    if (!value) {
      // A menu request can race an external disable after the row rendered.
      const tabId = Number((await w.snapshot()).activeTabId);
      await assert.rejects(w.native('extensionContextMenu', [id, tabId]), /Turn the extension on first\./);
      const disabledIcons = await icons();
      assert.ok(disabledIcons[1] === hero, 'turning off preserved the action icon in the hero');
      for (const theme of themes) {
        assert.ok(disabledIcons.every((image, i) => image !== placeholderIcons[theme][i]),
          'disabled row and hero loaded action.default_icon instead of the ' + theme + ' placeholder');
      }
      assert.equal(await w.hostEval(`getComputedStyle(${query(enabled)}).backgroundColor ===
        getComputedStyle(${query(privateSwitch)}).backgroundColor`), true, 'matching unchecked tracks under the pointer and at rest');
    }
    await capture(value ? '03-enabled' : '02-disabled');
  }
  result.checks.push('Off removed the Island action, On restored it');
  await check(`${query(site)}?.value === 'site' && !${query(site)}.disabled`, 'initial loopback site access');
  const tabId = Number((await w.snapshot()).activeTabId);
  const watching = () => w.native('extensionReloadPrompt', ['watching']);
  await assert.rejects(w.native('setExtensionSiteAccess', [id, 'click', tabId, 'https://wrong.invalid']),
    /Choose site access again on the active page\./);
  assert.equal(await watching(), false, 'a rejected origin left no reload watcher');
  // Reapplying the current choice succeeds without creating a reload prompt.
  assert.equal((await w.native('setExtensionSiteAccess', [id, 'site', tabId, new URL(f.base).origin])).done, true);
  await w.waitFor(watching, armed => armed === false, 'unused reload watcher expired', 5000);
  result.checks.push('Rejected and unchanged site access left no reload watcher');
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
  await cancelReload();
  await capture('04-on-click');
  // Change the permission through Chromium without invoking the panel's
  // mutation handler. Only its normal poll can update the selected detail,
  // and only the row fingerprint can tell it to: the page must not reload
  // (a navigation also refreshes the detail) and the rows must not redraw.
  const fixturePage = async () => {
    const target = await wait(async () => (await f.targets()).find(t =>
      t.type === 'page' && t.url.startsWith(f.base + '/extensions-dialog')), 'fixture page target');
    return f.connectTarget(target);
  };
  const tab = await fixturePage();
  await tab.eval('window.__blancNoReload = true, 1');
  await w.hostEval(`(${query(row)}.__blancResting = true, 1)`);
  assert.equal(await w.hostEval(query(site) + '?.value'), 'click', 'the detail starts at On click');
  assert.equal((await w.native('setExtensionSiteAccess', [id, 'site', tabId, new URL(f.base).origin])).done, true);
  await check(query(site) + '?.value === "site"', 'external site access change reached the open detail');
  assert.equal(await tab.eval('window.__blancNoReload === true'), true, 'the page did not reload');
  assert.equal(await w.hostEval(`${query(row)}?.__blancResting === true`), true, 'the rows were not redrawn');
  await checked(privateSwitch, false);
  await click(privateSwitch);
  await checked(privateSwitch, true);
  await check(`!!${query(row + ' .extension-row-open')}`, 'action restored after the private reload');
  assert.equal((await w.native('extensionInstalled', [id]))?.enabled, true);
  await capture('05-private');
  result.checks.push('Changed access on the fixture origin and allowed private windows');
  await click(row + ' .extension-row-open');
  await expectPopup('06-row-open');
  await openFixture();
  await click('#extensionSearch');
  for (const type of ['keyDown', 'keyUp'])
    await f.host.send('Input.dispatchKeyEvent', {type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
  await expectPopup('06-enter');
  for (const theme of themes) {
    if (theme === 'dark') await appearance(theme);
    await openFixture();
    await checked(privateSwitch, true);
    await captureLayouts(theme);
  }
  await appearance('light');
  await openFixture();
  for (const value of [false, true]) {
    assert.equal((await w.native('setExtensionPrivate', [id, value])).done, true);
    await checked(privateSwitch, value);
    await check(`!!${query(row + ' .extension-row-open')}`, 'action available after external private change');
  }
  result.checks.push('The open detail followed external site access and private window changes');
  for (const action of [control('reload'), enabled]) {
    assert.equal(await w.native('terminateTestExtension', [id]), true);
    await check(`${query(row + ' .extension-status')}?.textContent === ${translated('status.crashed')} &&
      ${query('.extension-banner span')}?.textContent === ${translated('banner.crashed')} &&
      ${query(control('reload'))}?.textContent === ${translated('reload')} &&
      !${query(row + ' .extension-row-open')}`, 'terminated fixture offers Reload');
    if (action === control('reload')) {
      await capture('07-crashed');
      // The panel covers the native slot. Check the actual visible button,
      // including a live change of appearance while attention is showing.
      await closePanel();
      await captureButton('light', true);
      await appearance('dark');
      await captureButton('dark', true);
      await openFixture(false);
    }
    await checked(enabled, false);
    await click(action);
    await checked(enabled, true);
    await check(`!${query('.extension-banner')} && !!${query(row + ' .extension-row-open')}`,
      'the action returned after reloading the terminated fixture');
    assert.equal((await w.native('extensionInstalled', [id]))?.enabled, true);
    if (action === control('reload')) {
      await closePanel();
      await captureButton('dark', false);
      await appearance('light');
      await captureButton('light', false);
      await openFixture();
    }
  }
  result.checks.push('Recovered a terminated extension with Reload and the On switch');
  // Only uninstall needs macOS window access. Keep it last.
  await cancelRemoval();
  await closePanel();
}

async function exerciseDeveloperOff() {
  await appearance('light');
  await openFixture();
  await check(`document.getElementById(${query(privateSwitch)}.getAttribute('aria-describedby'))?.textContent ===
    ${translated('privateReload')}`, 'private reload warning while Developer mode is off');
  await capture('light-private-warning');
  await checked(privateSwitch, false);
  await click(privateSwitch);
  for (const theme of themes) {
    if (theme === 'dark') {
      await closePanel();
      await appearance(theme);
      await openFixture(false);
    }
    await check(`${query('.extension-banner span')}?.textContent === ${translated('banner.developer')} &&
      ${query('.extension-banner [data-control="repair"]')}?.textContent === ${translated('chrome')} &&
      ${query(enabled)}?.disabled && !${query(row + ' .extension-row-open')}`, 'Developer mode banner with See in Chrome');
    await checked(enabled, false);
    assert.equal((await w.native('extensionInstalled', [id]))?.enabled, false);
    // Same name, no artwork. Save both placeholders for the main profile.
    placeholderIcons[theme] = await icons();
    await capture(theme + '-developer');
    // Keep the banner in the capture, then verify the last action is reachable
    // by scrolling just the detail pane, without opening the uninstall prompt.
    await check(`(() => {
      const remove = ${query(control('remove'))};
      const detail = ${query('#extensionDetail')};
      const heading = ${query('.extensions-heading')};
      if (!remove || remove.disabled) return false;
      const top = heading.getBoundingClientRect().top;
      remove.scrollIntoView({block: 'end', container: 'nearest'});
      const r = remove.getBoundingClientRect();
      const pane = detail.getBoundingClientRect();
      return heading.getBoundingClientRect().top === top &&
        pane.bottom <= ${query('#extensionsPanel')}.getBoundingClientRect().bottom &&
        r.top >= pane.top && r.bottom <= pane.bottom &&
        remove.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })()`, 'Remove is reachable below the developer banner in ' + theme);
  }
  result.checks.push('Developer mode off warned before reload and showed See in Chrome after Chromium disabled the fixture');
}

async function run(developerMode, directory, scenario) {
  const name = developerMode ? 'fixture' : 'developer-off';
  f = new NativeFixture();
  f.extraArgs = ['--load-extension=' + directory,
    '--disable-features=DisableLoadExtensionCommandLineSwitch,BlancMacLiquidGlass'];
  w = createWorld(f);
  id = row = undefined;
  try {
    await f.launch(config, path.join(parent, name), {testHooks: true, diskAssets: process.env.DISK_ASSETS === '1'});
    await installDriver(f.host);
    await assertRendering(expression => f.host.eval(expression));
    if (developerMode) await enableDeveloperMode();
    await w.reset();
    assert.equal(new URL(f.base).hostname, '127.0.0.1');
    await w.call('openTab', f.base + '/extensions-dialog');
    await scenario();
  } finally {
    const exit = await f.close();
    const log = path.join(parent, name, 'browser.log');
    if (fs.existsSync(log)) fs.copyFileSync(log, path.join(out, developerMode ? 'browser.log' : 'developer-off.log'));
    if (exit?.code !== 0) result.exit = exit;
  }
  assert.equal(result.exit, undefined, name + ' exited cleanly');
}

try {
  // Collect the iconless reference in its own profile before the main run.
  await run(false, extension, exerciseDeveloperOff);
  // Only the action declares artwork in this copy.
  const withIcon = path.join(parent, 'with-icon');
  fs.cpSync(extension, withIcon, {recursive: true});
  fs.copyFileSync(artwork, path.join(withIcon, 'icon.png'));
  fs.writeFileSync(path.join(withIcon, 'manifest.json'), JSON.stringify({
    ...manifest, action: {...manifest.action, default_icon: 'icon.png'},
  }));
  await run(true, withIcon, exerciseDialog);
  result.result = 'pass';
} catch (error) {
  result.result = error.code === 'BLANC_ENVIRONMENT_STOP' ? 'blocked-environment' : 'fail';
  result.error = result.result === 'blocked-environment' ? error.message : String(error.stack);
  process.exitCode = 1;
} finally {
  fs.rmSync(parent, {recursive: true, force: true});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
