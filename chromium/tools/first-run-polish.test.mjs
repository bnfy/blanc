// The first-run walkthrough as Blanc Beta serves it: shipping's November 2026
// wording and picture fixes, ported to the fork's own copies. (The ⌘L panel
// fix is not ported: below 800px the fork already drops the panel under the
// window buttons, prototype.css.)
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const island = path.join(root, 'blanc/island');
const pageStrings = fs.readFileSync(path.join(island, 'pages/strings.js'), 'utf8');
const LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'pt-BR'];

/** The page messages one interface language serves. */
function messages(language) {
  const sandbox = {__blancUiLanguage: language, navigator: {languages: [language], language}, Intl};
  sandbox.self = sandbox;
  vm.runInNewContext(pageStrings, sandbox);
  return sandbox.blancStrings.messages;
}

const LABELS = [
  'onboarding.skip', 'onboarding.step.default', 'onboarding.step.import', 'onboarding.step.island',
  'onboarding.step.blocking', 'onboarding.step.privacy', 'onboarding.step.theme',
  'onboarding.theme.light', 'onboarding.theme.dark',
];

test('the walkthrough names /allow-ads, the command that exists', () => {
  for (const language of LANGUAGES) {
    const body = messages(language)['onboarding.blocking.body'];
    assert.match(body, /\/allow-ads\b/, language);
    assert.doesNotMatch(body, /off-leash/, language);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(island, 'pages/newtab.html'), 'utf8'), /off-leash/);
});

test('the walkthrough labels are capitalized, and so is the Island', () => {
  for (const language of LANGUAGES) {
    const catalog = messages(language);
    for (const key of LABELS) {
      const first = catalog[key].replace(/^[^\p{L}]+/u, '')[0];
      assert.equal(first, first.toLocaleUpperCase(language), `${language} ${key}: ${catalog[key]}`);
    }
    for (const key of ['onboarding.step.island', 'onboarding.island.title']) {
      assert.doesNotMatch(catalog[key], /\bisland\b/, `${language} ${key}`);
    }
  }
});

test('the walkthrough uses the refreshed Island picture at its own size', () => {
  const html = fs.readFileSync(path.join(island, 'pages/newtab.html'), 'utf8');
  const png = fs.readFileSync(path.join(island, 'pages/onboarding-island-light.png'));
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.match(html, new RegExp(`class="ob-quiet-island" src="onboarding-island-light.png" width="${width}" height="${height}"`));
  // Reject the old-domain picture from 0a0c55c93 without pinning its replacement.
  const oldPicture = '467e249215c2f31359b1185864d5635de68d2d37cf0c5e49c5d446540eb74cac';
  assert.notEqual(createHash('sha256').update(png).digest('hex'), oldPicture);
});

test('the desktop tour and launch share Blanc 2 artwork without changing the legacy lockups', () => {
  const read = file => fs.readFileSync(path.join(island, file), 'utf8');
  const served = read('../island_resources/served.txt').split('\n');
  const css = read('pages/onboarding.css');
  assert.ok(served.includes('pages/onboarding.css'));
  for (const mode of ['light', 'dark']) {
    const file = 'blanc-wordmark-stacked-' + mode + '.svg';
    assert.ok(served.includes('pages/' + file));
    assert.equal(read('pages/' + file), read('../../../docs/design-system/wordmark/' + file));
  }
  const html = read('pages/newtab.html');
  assert.equal(html.match(/class="[^"]*welcome-brand"/g).length, 2);
  assert.doesNotMatch(html.slice(html.indexOf('id="onboardDialog"')), /sunrise-mark.png|icon-sunrise/);
  for (const file of ['welcome-type.svg', 'welcome-signature.svg', 'welcome-stroke.svg']) {
    assert.ok(served.includes('pages/' + file));
    assert.ok(css.includes(file));
  }
  const contours = svg => svg.match(/<path d="[^"]+"/g);
  assert.deepEqual(contours(read('pages/welcome-signature.svg')).slice(1), contours(read('icons/blanc-2.svg')));
  assert.match(css, /\.ob-dialog \{[^}]*background: var\(--surface\);[^}]*corner-shape: squircle;/);
  assert.match(css, /\.ob-content h1 \{[^}]*font-weight: 900;\s*font-variation-settings: "ROND" 10/);
  const server = read('../browser/ui/blanc_prototype_ui.cc');
  assert.match(server, /ReadAsset\(root, "pages\/onboarding.css"\), neutral, zoom/);
  assert.match(server, /Find\("pages\/onboarding.css"\), neutral, zoom/);
  assert.ok(!served.includes('pages/pages-neutral.css'));
  assert.doesNotMatch(server, /pages-neutral\.css/);
  assert.match(server, /if \(neutral\).*--blanc-surface-style:neutral/);
});
