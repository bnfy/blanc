// Blanc 2.0 rebrand captures: the same window, scene by scene, for a before
// and after comparison in Light and Dark.
//   node chromium/tests/rebrand-captures.mjs <runtime-config.json> <assets-dir> <light|dark> <out> [scene ...]
// <assets-dir> is an Island folder from `chromium/tools/assets.mjs --out=…`
// (a published beta's for "before", chromium/next's for "after"), served to
// the same Prototype build, so only the Island's own files differ. Each scene
// is one window picture, 1440 × 900: composited from its layers on the Mac
// (window-snapshot.mjs), the screen itself on Windows and Linux
// (lib/screen-capture.mjs, which keeps the native frame). Hosted runners run
// all four sets through native-rebrand-captures.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor, pause} from './lib/cdp.mjs';
import {installDriver, nativeCall} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {snapshotWindow} from './window-snapshot.mjs';
import {screenCapture} from './lib/screen-capture.mjs';

const shoot = process.platform === 'darwin' ? snapshotWindow : screenCapture;

const [configFile, assets, appearance, out, ...asked] = process.argv.slice(2);
assert.ok(configFile && assets && /^(light|dark)$/.test(appearance ?? '') && out,
  'usage: rebrand-captures.mjs <runtime-config.json> <assets-dir> <light|dark> <out> [scene ...]');
const config = {...JSON.parse(fs.readFileSync(configFile)), assets: path.resolve(assets)};
const API = 'window.BlancPrototypeHost.api';
const WIDTH = 1440, HEIGHT = 900;

// Each page gets its own icon (a colored tile with its initial), so the
// Island's site icons are told apart as real sites would be.
const COLORS = ['#c2410c', '#1d4ed8', '#0f766e', '#b91c1c', '#7c3aed', '#a16207', '#15803d'];
const icon = title => {
  const color = COLORS[[...title].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${color}"/><text x="16" y="22.5" font-family="Helvetica,Arial" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">${title[0]}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
};
const ARTICLE = title => `<!doctype html><meta charset="utf-8"><title>${title}</title><link rel="icon" href="${icon(title)}">
<style>body{margin:0;font:17px/1.6 -apple-system,system-ui,sans-serif;color:#222;background:#fbfaf7}
header{height:260px;background:linear-gradient(135deg,#3d5a73,#8aa6b8 60%,#d9c7a3)}
main{max-width:720px;margin:48px auto;padding:0 24px}h1{font:600 40px/1.15 Georgia,serif;margin:0 0 16px}
p{color:#444}</style><header></header><main><h1>${title}</h1>
<p>A quiet morning in the galleries, before the crowds. The light comes in low through the skylights and settles on the marble.</p>
<p>Start with the Temple of Dendur, then take the stairs to the European paintings. The rooftop opens at ten.</p>
<p>Bring a sketchbook. The benches in the courtyard are the best place to sit for an hour.</p></main>`;

const TABS = ['Museum day at The Met', 'Quarterly planning notes', 'Weather this week', 'Recipes to try', 'Train times', 'Reading list', 'Field notes'];

// Each scene leaves the window as it should be captured; `after` puts it back.
const SCENES = {
  island: {},
  panel: {open: `${API}.openIsland()`},
  commands: {open: `${API}.openIslandCommands()`},
  spaces: {open: `${API}.openSpacesMenu({})`},
  shield: {open: `${API}.openShieldPopover({trigger: 'shield'})`},
  vertical: {open: `${API}.setTabLayout('vertical')`, close: `${API}.setTabLayout('island')`},
  'vertical-panel': {open: `(async () => { await ${API}.setTabLayout('vertical'); await ${API}.openIsland(); })()`,
    close: `(async () => { await ${API}.closeOverlay('test'); await ${API}.setTabLayout('island'); })()`},
  history: {open: `${API}.openPage('history')`},
  downloads: {open: `${API}.openPage('downloads')`},
  shortcuts: {open: `${API}.openPage('shortcuts')`},
  favorites: {tab: `${API}.openPage('bookmarks')`},
  'start-page': {tab: `${API}.createTab()`},
  'settings-appearance': {open: `${API}.openPage('settings', 'appearance')`, wait: 2500, close: 'window.BlancPrototypeHost.closeSheet()'},
  // About (Settings' help section) shows the wordmark; Blanc Canvas opens in a tab.
  'settings-about': {open: `${API}.openPage('settings', 'help')`, wait: 2500, close: 'window.BlancPrototypeHost.closeSheet()'},
  canvas: {tab: `${API}.openPage('paint')`, wait: 2500},
};
// Scenes named on the command line, all by default; -name leaves one out.
const named = asked.filter(a => !a.startsWith('-')), skipped = asked.filter(a => a.startsWith('-')).map(a => a.slice(1));
const scenes = (named.length ? named : [...Object.keys(SCENES), 'onboarding']).filter(name => !skipped.includes(name));
for (const name of skipped) assert.ok(SCENES[name] || name === 'onboarding', `unknown scene ${name}`);
for (const name of scenes) assert.ok(SCENES[name] || name === 'onboarding', `unknown scene ${name}`);

fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f);
if (process.platform === 'darwin') f.extraArgs = ['-AppleLanguages', '(en)'];
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-captures-'));
try {
  await f.launch(config, path.join(parent, 'case'), {testHooks: true, diskAssets: true});
  await installDriver(f.host); await w.reset();
  f.server.removeAllListeners('request');
  f.server.on('request', (q, r) => {
    const title = decodeURIComponent(q.url.slice(1).split('?')[0]).replace(/[<&]/g, '') || 'Page';
    r.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); r.end(ARTICLE(title));
  });
  // Light or Dark through Chromium's own setting (Settings → Appearance),
  // whatever the system's appearance is.
  await w.call('setAppearance', appearance);
  await pause(1500);
  const dark = await f.host.eval(`matchMedia('(prefers-color-scheme: dark)').matches`);
  assert.equal(dark, appearance === 'dark', `the window is ${dark ? 'dark' : 'light'}`);
  const ids = [];
  for (const title of TABS) ids.push(await w.call('openTab', f.base + '/' + encodeURIComponent(title)));
  await w.call('pinTab', ids[5]);
  await w.call('pinTab', ids[6]);
  await w.call('groupTabByName', ids[1], 'Planning');
  await w.call('groupTabByName', ids[2], 'Planning');
  await w.call('activateTab', ids[0]);
  // One window size for every scene and both variants.
  const page = (await f.targets()).find(t => t.type === 'page' && t.url.includes('Museum'));
  const {windowId} = await f.browser.send('Browser.getWindowForTarget', {targetId: page.id});
  await f.browser.send('Browser.setWindowBounds', {windowId, bounds: {left: 40, top: 40, width: WIDTH, height: HEIGHT, windowState: 'normal'}});
  await pause(1500);
  const home = ids[0];
  for (const name of scenes) {
    const file = path.join(out, `${name}.png`);
    try {
      if (name === 'onboarding') {
        await nativeCall(f.host, 'createTab', ['chrome://newtab/']);
        await pause(1500);
        await nativeCall(f.host, 'setFirstRunPending', [true]);
        const start = await f.connectTarget(await waitFor(async () => (await f.targets()).find(t => t.type === 'page' && /newtab/.test(t.url)), Boolean, 'Start Page'));
        await start.eval('location.reload()').catch(() => {});
        start.close();
        await pause(3000);
        await shoot(f, file);
        continue;
      }
      const s = SCENES[name];
      if (s.tab) { await f.host.eval(s.tab); await pause(s.wait ?? 2500); }
      if (s.open) { await f.host.eval(s.open); await pause(s.wait ?? 900); }
      await shoot(f, file);
      if (s.open) { await f.host.eval(s.close ?? `${API}.closeOverlay('test')`).catch(() => {}); await pause(500); }
      if (s.tab) { await w.call('activateTab', home).catch(() => {}); await pause(800); }
      console.log(file);
    } catch (error) {
      console.error(`${name}: ${String(error.message).split('\n')[0]}`);
      console.error('  pages:', (await f.targets()).filter(t => t.type === 'page').map(t => t.url).join(' '));
      process.exitCode = 1;
    }
  }
} finally {
  await f.close().catch(() => {});
  if (f.directory && fs.existsSync(path.join(f.directory, 'browser.log'))) fs.copyFileSync(path.join(f.directory, 'browser.log'), path.join(out, 'browser.log'));
  fs.rmSync(parent, {recursive: true, force: true});
}
