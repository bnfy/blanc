// Captures for the closed Island's tab icons setting (patch 0144): each
// count in each Island size, Light or Dark, with Vertical Tabs off and on.
//   node chromium/tests/tab-indicators-captures.mjs <runtime-config.json> <assets-dir> <light|dark> <out>
// The setting is picked in Settings → Appearance, as a person would, and the
// Island is read and captured without a reload, so each picture shows a live
// change. The Island is captured from its own page (the strip and the rail),
// Settings as the window shows it, with the new row scrolled into view. Writes
// <out>/states.json beside the pictures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {pause} from './lib/cdp.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {snapshotWindow} from './window-snapshot.mjs';

const [configFile, assets, appearance, out] = process.argv.slice(2);
assert.ok(configFile && assets && /^(light|dark)$/.test(appearance ?? '') && out,
  'usage: tab-indicators-captures.mjs <runtime-config.json> <assets-dir> <light|dark> <out>');
const config = {...JSON.parse(fs.readFileSync(configFile)), assets: path.resolve(assets)};
const API = 'window.BlancPrototypeHost.api';
const COLORS = ['#c2410c', '#1d4ed8', '#0f766e', '#b91c1c', '#7c3aed', '#a16207', '#15803d'];
const icon = title => {
  const color = COLORS[[...title].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${color}"/><text x="16" y="22.5" font-family="Helvetica,Arial" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">${title[0]}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
};
const PAGE = title => `<!doctype html><meta charset="utf-8"><title>${title}</title><link rel="icon" href="${icon(title)}">
<style>body{margin:0;font:17px/1.6 -apple-system,system-ui,sans-serif;color:#222;background:#fbfaf7}
header{height:220px;background:linear-gradient(135deg,#3d5a73,#8aa6b8 60%,#d9c7a3)}main{max-width:720px;margin:40px auto;padding:0 24px}</style>
<header></header><main><h1>${title}</h1></main>`;
const TABS = ['Mail', 'Calendar', 'Notes', 'Docs', 'Music', 'Photos', 'Recipes', 'Train times', 'Reading list', 'Weather', 'Field notes', 'Atlas'];

const save = async (session, file) => {
  const {data} = await session.send('Page.captureScreenshot', {format: 'png'});
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
};
// The Settings row, found through Settings' shadow roots.
const ROW = `(() => {
  const find = (root, id) => { const hit = root.getElementById?.(id) ?? root.querySelector?.('#' + id); if (hit) return hit;
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { const deep = find(el.shadowRoot, id); if (deep) return deep; } return null; };
  const row = find(document, 'blancIslandTabIndicatorsRow');
  if (!row) return null;
  row.scrollIntoView({block: 'center'});
  const select = row.querySelector('settings-dropdown-menu')?.shadowRoot?.querySelector('select');
  return {options: [...(select?.options ?? [])].map(o => o.textContent.trim()), value: select?.value,
    label: row.innerText.split('\\n').slice(0, 2)};
})()`;
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f);
f.extraArgs = ['-AppleLanguages', '(en)'];
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-indicators-'));
const states = [];
try {
  await f.launch(config, path.join(parent, 'case'), {testHooks: true, diskAssets: true});
  await installDriver(f.host); await w.reset();
  f.server.removeAllListeners('request');
  f.server.on('request', (q, r) => {
    const title = decodeURIComponent(q.url.slice(1).split('?')[0]).replace(/[<&]/g, '') || 'Page';
    r.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); r.end(PAGE(title));
  });
  await w.call('setAppearance', appearance);
  await pause(1500);
  const ids = [];
  for (const title of TABS) ids.push(await w.call('openTab', f.base + '/' + encodeURIComponent(title)));
  await w.call('pinTab', ids[0]);
  await w.call('pinTab', ids[1]);
  await w.call('activateTab', ids[11]);
  const page = (await f.targets()).find(t => t.type === 'page' && t.url.includes('Atlas'));
  const {windowId} = await f.browser.send('Browser.getWindowForTarget', {targetId: page.id});
  await f.browser.send('Browser.setWindowBounds', {windowId, bounds: {left: 40, top: 40, width: 1440, height: 900, windowState: 'normal'}});
  await pause(1500);
  // The Settings row itself, with the default chosen.
  await f.host.eval(`${API}.openPage('settings', 'appearance')`);
  await pause(2500);
  const settings = await f.connectTarget((await f.targets()).find(t => t.type === 'page' && /^chrome:\/\/settings/.test(t.url)));
  const row = await settings.eval(ROW);
  assert.ok(row, 'Settings shows the Tab icons on the Island row');
  console.log(JSON.stringify(row));
  fs.writeFileSync(path.join(out, 'settings-row.json'), JSON.stringify(row, null, 2));
  await pause(600);
  await snapshotWindow(f, path.join(out, 'settings.png'));
  settings.close();
  await f.host.eval('window.BlancPrototypeHost.closeSheet()');
  await pause(800);
  for (const size of ['default', 'large', 'extra-large']) {
    await w.call('setIslandSize', size);
    for (const layout of ['island', 'vertical']) {
      await f.host.eval(`${API}.setTabLayout('${layout}')`);
      await pause(900);
      for (const count of layout === 'island' ? [8, 3, 1, 0] : [3, 0]) {
        await w.call('setIslandTabIndicators', count);
        await pause(900);
        const state = await w.call('islandDotsState');
        const snap = await w.snapshot();
        const name = `${size}-${layout}-${count}`;
        await save(f.host, path.join(out, name + '.png'));
        states.push({name, setting: snap.islandTabIndicators, icons: state.directCount, pins: state.pinIds.length,
          open: state.openCount, overflow: state.overflowText, active: state.activeId === String(ids[11])});
        console.log(JSON.stringify(states.at(-1)));
      }
    }
  }
  await f.host.eval(`${API}.setTabLayout('island')`);
  await w.call('setIslandSize', 'default');
  await w.call('setIslandTabIndicators', 8);
} finally {
  fs.writeFileSync(path.join(out, 'states.json'), JSON.stringify(states, null, 2));
  await f.close().catch(() => {});
  fs.rmSync(parent, {recursive: true, force: true});
}
