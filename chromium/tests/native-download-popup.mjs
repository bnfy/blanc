// Chromium's download popup opens under the Island's downloads button (patch
// 0145, IslandPinnedActions; owner, December 14, 2026), not at the page's top
// right where upstream puts it for a window without a toolbar. The anchor the
// popup hangs from sits over the button, so a real click on the button must
// still reach the Island and open Blanc's Downloads sheet. Real input on
// Windows and Linux only: on a Mac a person may be at the mouse.
//
//   node chromium/tests/native-download-popup.mjs CONFIG RESULTS_FOLDER
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering, assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';

const [configFile, out] = process.argv.slice(2), config = JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime(); assert.equal(fs.existsSync(out), false); fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, platform: process.platform, checks: []};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-download-popup-'));
const pause = ms => new Promise(r => setTimeout(r, ms));
const right = r => r.x + r.width, bottom = r => r.y + r.height;

async function realClick(x, y) {
  if (process.platform === 'win32') {
    const {realInput, clickSteps} = await import('./lib/windows-desktop.mjs');
    realInput(clickSteps(Math.round(x), Math.round(y)));
  } else if (process.platform === 'linux') {
    const {click} = await import('./lib/native-input-linux.mjs');
    click(x, y);
  } else {
    return false;
  }
  return true;
}

try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: process.env.DISK_ASSETS === '1'});
  await installDriver(f.host); await assertRendering(e => f.host.eval(e)); await w.reset();
  const bounds = () => w.native('downloadPopupBounds', []);
  result.before = await bounds();
  assert.equal(result.before.popups.length, 0, 'no popup before a download');

  // A download that finishes at once, as a small file does.
  assert.equal(await w.native('testStartDownload', [f.base + '/report.html', false]), true);
  const opened = await w.waitFor(bounds, b => b?.popups?.length > 0, 'Chromium\'s download popup', 10000);
  result.opened = opened;
  assert.ok(opened.anchor, `the Island reported its downloads button: ${JSON.stringify(opened)}`);
  const popup = opened.popups[0], anchor = opened.anchor;
  // Its window may carry a shadow margin, so allow a little either way; the
  // old place was the page's top right, hundreds of DIPs from the button.
  assert.ok(Math.abs(right(popup) - right(anchor)) <= 32,
    `the popup's right edge (${right(popup)}) is at the button's (${right(anchor)})`);
  assert.ok(popup.y >= bottom(anchor) - 24 && popup.y <= bottom(anchor) + 24,
    `the popup's top (${popup.y}) is at the button's bottom (${bottom(anchor)})`);
  result.checks.push('the download popup opens under the Island\'s downloads button');

  // The popup closes on its own; then a real click on the button opens
  // Blanc's Downloads sheet through the anchor over it.
  result.closed = await w.waitFor(bounds, b => b?.popups?.length === 0, 'the popup closing on its own', 20000);
  const sheet = () => w.hostEval('window.BlancPrototypeHost.sheetState()');
  assert.equal(!!(await sheet())?.visible, false, 'no sheet before the click');
  const at = await bounds();
  assert.ok(at.anchor, `the downloads button still shows: ${JSON.stringify(at)}`);
  const clicked = await realClick(at.anchor.x + at.anchor.width / 2, at.anchor.y + at.anchor.height / 2);
  if (clicked) {
    const state = await w.waitFor(sheet, s => s?.visible && s.url === 'blanc://downloads/', 'the Downloads sheet from a real click on the button', 10000);
    result.sheet = state;
    result.checks.push('a real click on the downloads button reaches the Island and opens Downloads');
  } else {
    result.skipped = 'real click (no real input on this platform)';
  }
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 1)); console.log(JSON.stringify(result));
} catch (e) {
  result.error = String(e.stack || e);
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 1)); console.log(JSON.stringify(result));
  process.exitCode = 1;
} finally {
  await pause(0); await f.close(); fs.rmSync(parent, {recursive: true, force: true});
}
