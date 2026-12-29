// Island text in Allo: is any of it cut off in another interface language?
// Blanc 2.0 rebrand, Phase 2 step 5 (docs/design-system/BLANC-2.0-REBRAND-SCOPING.md):
// Allo sets wider than Instrument Sans, so longer translations may no longer fit.
//   node chromium/tests/native-allo-truncation.mjs <runtime-config.json> <assets-dir> <out>
// <assets-dir> is an Island folder from `chromium/tools/assets.mjs --out=…`; it is
// copied into <out>/assets and given an en-XA pseudo-locale (the Electron app's
// pseudoLocalize: accented and about 40% longer), so it is never changed.
// The Prototype is launched once per language (en, de, fr, it, en-XA) with the
// Island served from that copy, and in each state (the closed Island, the panel,
// slash commands, Spaces, Site protection, the sheets, Favorites, the Start Page,
// vertical tabs) every element that clips its text is listed: wider or taller
// than its box while its overflow is hidden or ellipsized. Clipping English has
// too (screen-reader-only headings, say) is ignored; anything new fails the
// check. Captures and result.json go in <out>. STATES=panel,shield limits a run.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
import {pseudoLocalize} from '../../copy/lib/catalog.mjs';

const [configFile, sourceAssets, out] = process.argv.slice(2);
assert.ok(configFile && sourceAssets && out, 'usage: native-allo-truncation.mjs <runtime-config.json> <assets-dir> <out>');
assertNodeRuntime(); assert.equal(fs.existsSync(out), false, `${out} exists`);
fs.mkdirSync(out, {recursive: true});
const assets = path.join(out, 'assets');
fs.cpSync(sourceAssets, assets, {recursive: true});
for (const file of ['strings.js', 'pages/strings.js']) addPseudoLocale(path.join(assets, file));
const config = {...JSON.parse(fs.readFileSync(configFile)), assets};
const pause = ms => new Promise(r => setTimeout(r, ms));
const API = 'window.BlancPrototypeHost.api';
const ONLY = process.env.STATES ? new Set(process.env.STATES.split(',')) : null;

// strings.js ends with `})(…, {"en": {locale, dir, messages, fallback}, …});` and
// picks a catalog from its `codes` list; add en-XA to both.
function addPseudoLocale(file) {
  let s = fs.readFileSync(file, 'utf8');
  const head = "})(typeof self!=='undefined'?self:this,";
  const at = s.lastIndexOf(head);
  assert.ok(at >= 0, `${file}: no catalog`);
  const catalog = JSON.parse(s.slice(at + head.length).replace(/\);\s*$/, ''));
  const en = catalog.en;
  const messages = Object.fromEntries(Object.entries({...en.fallback, ...en.messages})
    .map(([k, v]) => [k, typeof v === 'string' ? pseudoLocalize(v) : v]));
  catalog['en-XA'] = {locale: 'en-XA', dir: 'ltr', messages, fallback: {}};
  const codes = /const codes=(\[[^\]]*\])/.exec(s);
  assert.ok(codes, `${file}: no language list`);
  s = s.replace(codes[0], 'const codes=' + JSON.stringify([...JSON.parse(codes[1]), 'en-XA']));
  fs.writeFileSync(file, s.slice(0, s.lastIndexOf(head) + head.length) + JSON.stringify(catalog) + ');\n');
}

// Runs in a page: walks the document, every same-origin frame and every open
// shadow root, and returns the innermost elements that clip their text.
const SCAN = `(() => {
  const out = [];
  const visit = (root, where) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot, where + '>' + (el.id || el.tagName.toLowerCase()));
      if (el.tagName === 'IFRAME') { try { if (el.contentDocument?.body) visit(el.contentDocument, where + '>' + (el.id || 'iframe')); } catch {} continue; }
      const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (!text || !/\\p{L}/u.test(text)) continue;
      if (el.checkVisibility && !el.checkVisibility({checkVisibilityCSS: true, opacityProperty: false})) continue;
      if (!el.getClientRects().length) continue;
      const view = el.ownerDocument.defaultView, cs = view.getComputedStyle(el);
      const clips = value => value !== 'visible' && value !== 'auto' && value !== 'scroll';
      const wide = el.scrollWidth > el.clientWidth + 1 && (clips(cs.overflowX) || cs.textOverflow === 'ellipsis');
      const tall = el.scrollHeight > el.clientHeight + 1 && clips(cs.overflowY) && el.clientHeight > 0;
      if (!wide && !tall) continue;
      if ([...el.querySelectorAll('*')].some(c => c.scrollWidth > c.clientWidth + 1 && view.getComputedStyle(c).overflowX !== 'visible' && (c.textContent || '').trim())) continue;
      out.push({where, id: el.id, cls: String(el.className?.baseVal ?? el.className ?? '').slice(0, 80), tag: el.tagName.toLowerCase(),
        text: text.slice(0, 90), wide, tall, sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight});
    }
  };
  visit(document, 'host');
  return out;
})()`;

const LANGUAGE_SEEN = `(() => [document.documentElement.lang, ...[...document.querySelectorAll('iframe')]
  .map(f => { try { return f.contentDocument?.documentElement.lang; } catch { return null; } })].filter(Boolean))()`;

const result = {candidate: config.candidate, sourceAssets, languages: {}};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-allo-'));
try {
  for (const code of ['en', 'de', 'fr', 'it', 'en-XA']) {
    const f = new NativeFixture(), w = createWorld(f), dir = path.join(out, code), states = {};
    fs.mkdirSync(dir);
    f.extraArgs = ['-AppleLanguages', `(${code})`];
    try {
      await f.launch(config, path.join(parent, code), {testHooks: true, diskAssets: true});
      await installDriver(f.host); await w.reset();
      // Every test page is named after its own path, so tabs carry real titles.
      f.server.removeAllListeners('request');
      f.server.on('request', (q, r) => { r.writeHead(200, {'content-type': 'text/html'}); r.end(`<title>${decodeURIComponent(q.url.slice(1)).replace(/[<&]/g, '')}</title><body>page</body>`); });
      states.languageSeen = await w.hostEval(LANGUAGE_SEEN);
      const ids = [];
      for (const t of ['Museum%20day%20at%20The%20Met', 'Quarterly%20planning%20notes', 'Weather', 'Recipes', 'Train%20times', 'Reading%20list']) ids.push(await w.call('openTab', f.base + '/' + t));
      await w.call('pinTab', ids[3]);
      await w.call('groupTabByName', ids[0], 'Research');
      await w.call('groupTabByName', ids[1], 'Research');
      await pause(800);
      const shoot = async name => {
        const shot = await f.host.send('Page.captureScreenshot', {format: 'png'});
        fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(shot.data, 'base64'));
      };
      const wanted = name => !ONLY || ONLY.has(name);
      // A state of the Island: open it, scan the host document, close it.
      const step = async (name, open, close = `${API}.closeOverlay('test')`) => {
        if (!wanted(name)) return;
        try { if (open) await w.hostEval(open); await pause(700); states[name] = await w.hostEval(SCAN); await shoot(name); }
        catch (e) { states[name] = {error: String(e.message).slice(0, 300)}; }
        if (open) { try { await w.hostEval(close); } catch {} await pause(400); }
      };
      // A page in its own tab: open it and scan the tab's document.
      const pageStep = async (name, open) => {
        if (!wanted(name)) return;
        try {
          await w.hostEval(open); await pause(1500);
          const page = await tabPage(w, (await w.snapshot()).activeTabId);
          await pause(500);
          states[name] = await page.evaluate(SCAN); await shoot(name);
        } catch (e) { states[name] = {error: String(e.message).slice(0, 300)}; }
      };
      await step('resting', null);
      await step('panel', `${API}.openIsland()`);
      await step('commands', `${API}.openIslandCommands()`);
      await step('spaces', `${API}.openSpacesMenu({})`);
      await step('shield', `${API}.openShieldPopover({trigger: 'shield'})`);
      for (const sheet of ['history', 'downloads', 'shortcuts']) await step('sheet-' + sheet, `${API}.openPage('${sheet}')`);
      await pageStep('favorites-page', `${API}.openPage('bookmarks')`);
      await pageStep('start-page', `${API}.createTab()`);
      await step('vertical-rail', `${API}.setTabLayout('vertical')`, `${API}.setTabLayout('island')`);
      await step('vertical-panel', `(async () => { await ${API}.setTabLayout('vertical'); await ${API}.openIsland(); })()`,
        `(async () => { await ${API}.closeOverlay('test'); await ${API}.setTabLayout('island'); })()`);
      states.result = 'ran';
    } catch (error) { states.result = 'fail'; states.error = String(error.stack).slice(0, 2000); }
    finally {
      await f.close().catch(() => {});
      if (f.directory && fs.existsSync(path.join(f.directory, 'browser.log'))) fs.copyFileSync(path.join(f.directory, 'browser.log'), path.join(dir, 'browser.log'));
    }
    result.languages[code] = states;
  }
} finally {
  fs.rmSync(parent, {recursive: true, force: true});
}

// Compare each language with English, state by state.
const key = c => `${c.where}|${c.id}|${c.cls}|${c.tag}`;
const en = result.languages.en ?? {};
const failures = [];
for (const [code, states] of Object.entries(result.languages)) {
  if (states.result !== 'ran') { failures.push(`${code}: did not run: ${String(states.error).split('\n')[0]}`); continue; }
  if (!states.languageSeen.slice(1).every(lang => lang === code)) failures.push(`${code}: the Island showed ${JSON.stringify(states.languageSeen)}`);
  for (const [name, found] of Object.entries(states)) {
    if (name === 'languageSeen' || name === 'result') continue;
    if (!Array.isArray(found)) { failures.push(`${code} ${name}: ${found.error}`); continue; }
    const english = new Set((Array.isArray(en[name]) ? en[name] : []).map(key));
    for (const c of found.filter(c => !english.has(key(c))))
      failures.push(`${code} ${name}: ${c.where} ${c.tag}.${c.cls.split(' ')[0]} clips "${c.text.slice(0, 60)}"${c.wide ? ` (${c.sw} > ${c.cw} wide)` : ''}${c.tall ? ` (${c.sh} > ${c.ch} tall)` : ''}`);
  }
}
result.failures = failures;
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
for (const [code, states] of Object.entries(result.languages))
  console.log(code, states.result, Object.entries(states).filter(([k, v]) => Array.isArray(v) && k !== 'languageSeen').map(([k, v]) => `${k}:${v.length}`).join(' '));
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log('No text is cut off beyond what English cuts off.');
