// The Start Page's Blancmail card (shipping #1870, F35-20/21) in the fork:
// the page's copy of shipping's card, its served assets, the adapter's status
// and request, native's device-local pref, the six languages, and the phones
// that never show it. A guarded build checks the C++; these keep it joined.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const chromium = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const island = path.join(chromium, 'blanc/island');
const read = file => fs.readFileSync(path.join(island, file), 'utf8');
const PREF = 'blanc.start.blancmail_promo_minimized';
const KEYS = ['name', 'title', 'body', 'reserve', 'minimize', 'expand'].map(k => `newtab.blancmail.${k}`);

test('the Start Page carries the card, its pill and their served assets', () => {
  const html = read('pages/newtab.html');
  assert.match(html, /<aside id="blancmailPromo" class="blancmail-promo"[^>]*hidden>/);
  assert.match(html, /<button id="blancmailPromoPill" class="blancmail-promo blancmail-promo-pill"[^>]*hidden>/);
  assert.match(html, /href="https:\/\/blanc\.day\/mail\/reserve"/);
  // It can be minimized, never closed.
  const card = /<aside id="blancmailPromo"[\s\S]*?<\/aside>/.exec(html)[0];
  assert.doesNotMatch(card, /aria-label="(Hide|Close)/);
  // Everything it draws comes from the page's own origin.
  assert.match(html, /font-src 'self'; img-src 'self'/);
  const served = fs.readFileSync(path.join(chromium, 'blanc/island_resources/served.txt'), 'utf8').split('\n');
  for (const file of ['allo-variable-latin.woff2', 'blancmail-wordmark-light.svg', 'blancmail-wordmark-dark.svg', 'blancmail-lettering-light.svg', 'blancmail-lettering-dark.svg', 'blancmail-ping-dark.png', 'blancmail-ping-light.png']) {
    assert.ok(served.includes(`pages/${file}`), `${file} is served`);
    assert.ok(html.includes(file) || read('pages/pages.css').includes(file) || read('pages/typography.css').includes(file), `${file} is used`);
  }
  assert.match(read('pages/pages.css'), /@import "typography.css"/);
  assert.match(read('pages/typography.css'), /@font-face \{\n  font-family: "Allo";\n  src: url\("allo-variable-latin\.woff2"\)/);
  // The left widget column ends above the card on a wide window.
  assert.match(read('pages/newtab-prototype.css'), /\.bb-rail\[data-side="left"\] \{\n\s*max-height: calc\([^;]*var\(--start-promo-h, 0px\)/);
});

test('the page shows it only once Blanc has answered, never in private or before setup, and beside What\'s new', () => {
  const page = read('pages/newtab.js');
  const due = /function blancmailPromoDue\(\) \{([\s\S]*?)\n\}/.exec(page)?.[1] ?? '';
  assert.match(due, /isPrivate \|\| !blancmailPromo\.known \|\| blancmailPromo\.setupPending/);
  assert.match(due, /return startupCard\.hidden;/);
  assert.doesNotMatch(due, /whatsNewEl/, 'What\'s new no longer holds the card back');
  assert.match(page, /if \('blancmailPromoMinimized' in status\) \{\s*blancmailPromo\.known = true;/);
  assert.match(page, /blancmailPromo\.setupPending = status\.privacy\.required === true;/);
  assert.match(page, /window\.bowserPages\?\.start\.setBlancmailPromoMinimized\(minimized\)/);
});

test('the adapter reports the card only for a real answer and writes a boolean', () => {
  const adapter = read('pages/newtab-adapter.js');
  const state = /const blancmailPromoState = (answer => [\s\S]*?: \{\});/.exec(adapter)?.[1];
  assert.ok(state, 'blancmailPromoState is defined');
  const fn = vm.runInNewContext(state);
  assert.equal(JSON.stringify(fn({minimized: true})), '{"blancmailPromoMinimized":true}');
  assert.equal(JSON.stringify(fn({minimized: false})), '{"blancmailPromoMinimized":false}');
  // A phone (null), an error or a malformed answer leaves the key out.
  for (const answer of [null, undefined, {}, {minimized: 'yes'}, 1]) assert.equal(JSON.stringify(fn(answer)), '{}');
  assert.match(adapter, /if \(!isPrivatePage\) blancmailPromoStatus = blancmailPromoState\(await request\('blancmailPromo'\)/);
  assert.match(adapter, /setBlancmailPromoMinimized: minimized => isPrivatePage \? Promise\.resolve\(false\)\s*: request\('blancmailPromoMinimize', \[minimized === true\]\)/);
  assert.match(adapter, /blancmailPromo: async \(\) => \{\s*if \(isPrivatePage\) return;/);
  // First run finishing lets the card in without a reload.
  assert.match(adapter, /if \(result\?\.completed === true\) \{[\s\S]*?fn\(\{ privacy: \{ required: false \} \}\)/);
});

test('native keeps one device-local boolean, registered beside the Start Page prefs', () => {
  const cc = fs.readFileSync(path.join(chromium, 'blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  assert.ok(cc.includes(`constexpr char kBlancmailPromoMinimizedPref[] = "${PREF}";`));
  assert.match(cc, /if \(method == "blancmailPromo" && args\.empty\(\)\)/);
  assert.match(cc, /if \(method == "blancmailPromoMinimize" && args\.size\(\) == 1 && args\[0\]\.is_bool\(\)\)/);
  assert.match(cc, /base::BindRepeating\(&NewTabHandler::Notify, base::Unretained\(this\), "blancmailPromo"\)/);
  // Both requests sit with the other non-private Start Page requests.
  const privateGate = cc.indexOf('if (!profile->IsOffTheRecord()) {\n      if (method == "firstRun"');
  assert.ok(privateGate > 0 && privateGate < cc.indexOf('method == "blancmailPromo"'));
  // The suite's switch is a test hook only.
  const off = cc.indexOf('bool& BlancmailPromoTestOff()');
  assert.equal(cc.lastIndexOf('#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)', off) > cc.lastIndexOf('#endif', off), true);
  const patch = fs.readFileSync(path.join(chromium, 'patches/0078-blanc-start-widgets.patch'), 'utf8');
  assert.ok(patch.includes(`+  registry->RegisterBooleanPref("${PREF}", true);`));
});

test('its words are shipping\'s, in every language the pages offer', () => {
  const sandbox = {};
  const titles = new Set();
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    sandbox.__blancUiLanguage = language;
    vm.runInNewContext(read('pages/strings.js'), sandbox);
    titles.add(sandbox.blancStrings.messages['newtab.blancmail.title']);
    for (const key of KEYS) assert.ok(sandbox.blancStrings.messages[key]?.trim(), `${language} ${key}`);
    assert.match(sandbox.blancStrings.messages['newtab.blancmail.body'], /\{ending\}/);
    assert.equal(sandbox.blancStrings.messages['newtab.blancmail.name'], 'Blancmail');
  }
  assert.equal(titles.size, 6, 'each language has its own headline');
  assert.ok(titles.has('Private email from Blanc is coming.'));
});

test('the iPhone answers null, so its Start Page never shows the card', () => {
  const swift = fs.readFileSync(path.join(chromium, '../ios/Blanc/Blanc/StartPageBridge.swift'), 'utf8');
  assert.match(swift, /"blancmailPromo", "blancmailPromoMinimize":\s*return \.value\(\.null\)/);
});

// Shipping v1.55.0 and this page measured the Start Page to choose the form, so
// a crowded page first showed the pill, or nothing, and the pill wouldn't open.
test('the card is an overlay: it opens unless minimized, whatever the page holds', () => {
  const page = read('pages/newtab.js');
  const form = /function blancmailPromoForm\(\) \{([\s\S]*?)\n\}/.exec(page)?.[1] ?? '';
  assert.match(form, /if \(!blancmailPromoDue\(\) \|\| migrationChecklistOpen\(\)\) return 'none';\s*return blancmailPromo\.minimized \? 'pill' : 'card';\s*$/);
  assert.doesNotMatch(page, /blancmailPromoHasRoom|blancmailPromoFits/, 'nothing on the page decides the form');
  assert.match(page, /blancmailPromoTimer = setTimeout\(\(\) => \{\s*blancmailPromoTimer = 0;\s*blancmailPromoSettled = true;\s*renderBlancmailPromo\(\);/);
  // Android serves the same page.
  assert.equal(fs.readFileSync(path.join(chromium, 'blanc/android/pages/start/newtab.js'), 'utf8'), page);
});

// Minimized, the card is a capsule in the footer's left group, right after
// the Mahjong pill, Ping before the Blancmail lettering (shipping #1876).
test('the minimized card is a footer capsule after Mahjong: Ping, then the lettering', () => {
  const html = read('pages/newtab.html');
  assert.match(html, /<span id="mahjongPill"[\s\S]*?<\/span>\s*<button id="blancmailPromoPill"[\s\S]*?<\/button>\s*<span id="whatsNew"/);
  const pill = /<button id="blancmailPromoPill"[\s\S]*?<\/button>/.exec(html)[0];
  assert.deepEqual([...pill.matchAll(/<img [^>]*src="([^"]+)"/g)].map(m => m[1]), ['blancmail-ping-light.png', 'blancmail-lettering-light.svg']);
  assert.match(pill, /srcset="blancmail-ping-dark\.png"/);
  for (const tone of ['light', 'dark']) {
    const wordmark = read(`pages/blancmail-wordmark-${tone}.svg`);
    // Use Ping directly. The browser's resource path must not need a fragment.
    const ping = fs.readFileSync(path.join(island, `pages/blancmail-ping-${tone}.png`));
    assert.deepEqual([ping.readUInt32BE(16), ping.readUInt32BE(20)], [793, 561]);
    const lettering = read(`pages/blancmail-lettering-${tone}.svg`);
    assert.doesNotMatch(lettering, /<image/);
    assert.equal(/<g [\s\S]*<\/g>/.exec(lettering)[0], /<g [\s\S]*<\/g>/.exec(wordmark)[0]);
  }
  // The page's generic button:hover must not darken its paper edge.
  assert.match(read('pages/pages.css'), /\.blancmail-promo-pill:hover \{[^}]*border-color: var\(--bm-rule\);/);
  // Android serves the same page.
  assert.equal(fs.readFileSync(path.join(chromium, 'blanc/android/pages/start/newtab.html'), 'utf8'), html);
});
