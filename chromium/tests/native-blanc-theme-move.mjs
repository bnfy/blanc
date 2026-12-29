// The Blanc theme's one-time move (blanc/common/visual_theme.h): a profile from
// before it that uses Champagne opens with Blanc, one that uses another theme
// keeps it, and Champagne chosen afterward stays through a restart.
//   node chromium/tests/native-blanc-theme-move.mjs CONFIG OUT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {inSettings} from './adapters/commands.mjs';

const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
assert.equal(fs.existsSync(out), false);
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, checks: []};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-theme-move-'));
const theme = async () => (await f.snapshot()).visualTheme;
const preferences = () => path.join(f.profile, 'Default', 'Preferences');
// What a browser from before the move left behind: the theme, and no mark.
const older = (id) => () => {
  const prefs = JSON.parse(fs.readFileSync(preferences(), 'utf8'));
  prefs.blanc.appearance.visual_theme = id;
  delete prefs.blanc.appearance.blanc_theme_migrated;
  fs.writeFileSync(preferences(), JSON.stringify(prefs));
};
const choose = (id) => inSettings(w, 'appearance', async (value) => {
  await new Promise((resolve, reject) => chrome.settingsPrivate.setPref('blanc.appearance.visual_theme', value, '', (ok) => ok ? resolve() : reject(Error('Preference rejected'))));
  return {value: true};
}, id);
const expectTheme = async (id, what) => {
  await waitFor(theme, (t) => t === id, what, 10000);
  result.checks.push(what);
};
try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host);
  await w.reset();
  await expectTheme('golden', 'a new profile opens with Blanc');
  await choose('midnight');
  await waitFor(theme, (t) => t === 'midnight', 'Midnight is chosen', 10000);
  await w.relaunch({afterStop: older('sage')});
  await expectTheme('sage', 'a profile from before the move keeps a theme that is not Champagne');
  await w.relaunch({afterStop: older('champagne')});
  await expectTheme('golden', 'a profile from before the move that used Champagne opens with Blanc');
  await choose('champagne');
  await waitFor(theme, (t) => t === 'champagne', 'Champagne is chosen again', 10000);
  await w.relaunch();
  await expectTheme('champagne', 'Champagne chosen after the move stays through a restart');
  result.result = 'pass';
} catch (error) {
  result.result = 'fail';
  result.error = String(error.stack || error);
  process.exitCode = 1;
} finally {
  await f.close().catch(() => 0);
  fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
