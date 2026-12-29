// Settings → Appearance: the order of its rows on each platform and the Mouse
// gestures row and dialog (patch 0155), read from the reconstructed page.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test, {after} from 'node:test';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const lane = JSON.parse(read('lanes/desktop.json'));
const SETTINGS = 'chrome/browser/resources/settings';
const staged = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-appearance-'));
after(() => fs.rmSync(staged, {recursive: true, force: true}));
fs.cpSync(path.join(root, lane.upstreamDir, SETTINGS), path.join(staged, SETTINGS), {recursive: true});
for (const patch of lane.patches)
  execFileSync('git', ['apply', `--include=${SETTINGS}/*`, path.join(root, patch)], {cwd: staged});
const page = file => read(path.join(staged, SETTINGS, 'appearance_page', file));
const template = page('appearance_page.html.ts');
const element = page('blanc_mouse_gestures.ts');
const dialog = page('blanc_mouse_gestures.html.ts');
const css = page('blanc_mouse_gestures.css');
const model = await import('data:text/javascript;base64,' +
    Buffer.from(stripTypeScriptTypes(page('blanc_gesture_model.ts'))).toString('base64'));

// What each platform's build keeps of <if expr>.
function forPlatform(source, platform) {
  const flags = {is_macosx: platform === 'mac', is_win: platform === 'win', is_linux: platform === 'linux',
    is_chromeos: false, _google_chrome: false};
  const keep = [true];
  return source.split('\n').filter(line => {
    const open = line.match(/<if expr="([^"]+)">/);
    if (open) {
      const value = open[1].split(' or ').some(any => any.split(' and ').every(term => {
        const [, not, name] = term.trim().match(/^(not )?(\w+)$/);
        assert.ok(name in flags, name);
        return flags[name] !== !!not;
      }));
      keep.push(keep.at(-1) && value);
      return false;
    }
    if (line.includes('</if>')) return keep.pop() && false;
    return keep.at(-1);
  }).join('\n');
}

// A mark in the template for each row, in the order the owner approved on
// December 23, 2026.
const ROWS = [
  ['Theme picker', 'id="blancAppearance"'],
  ['App icon', 'id="blancAppIcon"', ['mac']],
  ['Page zoom', 'id="zoomLevel"'],
  ['Font size', 'id="defaultFontSize"'],
  ['Customize fonts', 'id="customize-fonts-subpage-trigger"'],
  ['Island size', 'id="blancIslandSize"'],
  ['Tab icons on the Island', 'id="blancIslandTabIndicators"'],
  ['Match site colors', 'id="blancIslandSiteColors"'],
  ['Auto-hide the Island', 'id="blancIslandAutoHide"'],
  ['Open the Island on hover', 'id="blancIslandHoverOpen"'],
  ['Grow the Island', 'id="blancIslandApproachSwell"'],
  ['Vertical tab text size', 'pref-key="blanc.vertical_tabs.text_size"'],
  ['Unused new tab', 'id="blancReuseNewTab"'],
  ['Ctrl+Tab', 'id="blancTabSwitchOrderRow"'],
  ['Archive inactive tabs', 'id="blancTabArchiveRow"'],
  ['Quit warning', 'pref-key="browser.confirm_to_quit"', ['mac']],
  ['Mini window shortcut', 'id="blancMiniWindowRow"'],
  ['Links in a mini window', 'id="blancMiniLinks"', ['mac']],
  ['Mouse gestures', '<settings-blanc-mouse-gestures>'],
  ['Tab highlights links', 'pref-key="webkit.webprefs.tabs_to_links"', ['mac']],
  ['System title bar', 'pref-key="browser.custom_chrome_frame"', ['linux']],
];
for (const platform of ['mac', 'win', 'linux']) {
  test(`Appearance lists its rows in the approved order on ${platform}`, () => {
    const source = forPlatform(template, platform);
    let last = -1;
    for (const [name, mark, only] of ROWS) {
      const at = source.indexOf(mark);
      if (only && !only.includes(platform)) {
        assert.equal(at, -1, `${name} is not on ${platform}`);
        continue;
      }
      assert.ok(at > last, `${name} is missing or out of order`);
      assert.equal(source.indexOf(mark, at + 1), -1, `${name} appears twice`);
      last = at;
    }
  });
}

test('the page offers the native handler\'s actions and defaults', () => {
  const native = read('blanc/browser/ui/mouse_gesture_controller.inc');
  for (const action of model.ACTIONS) assert.ok(native.includes(`"${action}"`), action);
  const prefs = read('patches/0068-blanc-mouse-gestures.patch').match(/base::DictValue\(\)(.*)\);/)[1];
  assert.deepEqual(model.DEFAULTS,
    Object.fromEntries([...prefs.matchAll(/\.Set\("(\w)", "(\w+)"\)/g)].map(m => [m[1], m[2]])));
  assert.equal(model.MAX_GESTURES, 16);
  assert.equal(model.MAX_DIRECTIONS, 3);
});

test('gestures are listed left, right, up, down, then the longer ones', () => {
  const mapping = {D: 'closeTab', DR: 'reopenTab', L: 'back', LRL: 'reload', R: 'forward', U: 'newTab', UL: 'island'};
  assert.deepEqual(model.sortedGestures(mapping).map(item => item.pattern), ['L', 'R', 'U', 'D', 'UL', 'DR', 'LRL']);
});

test('every possible stroke has a drawing of its own inside its box', () => {
  const patterns = [];
  const grow = pattern => {
    if (pattern) patterns.push(pattern);
    if (pattern.length < model.MAX_DIRECTIONS)
      for (const next of 'LRUD') if (pattern.at(-1) !== next) grow(pattern + next);
  };
  grow('');
  assert.equal(patterns.length, 4 + 12 + 36);
  const drawings = new Set();
  for (const pattern of patterns) {
    const {line, head, startX, startY} = model.strokePaths(pattern);
    for (const n of [...(line + head).matchAll(/-?[\d.]+/g)].map(Number).concat(startX, startY))
      assert.ok(n >= 0 && n <= 24, `${pattern}: ${n}`);
    drawings.add(line);
  }
  assert.equal(drawings.size, patterns.length);
});

// Chromium fills in $i18n{} only between these markers, so one left outside
// would reach the page as written.
test('every $i18n in the gesture templates is between Chromium\'s markers', () => {
  const inside = [...dialog.matchAll(/<!--_html_template_start_-->[\s\S]*?<!--_html_template_end_-->/g)].map(m => m[0]).join('');
  const count = source => source.split('$i18n{').length - 1;
  assert.ok(count(dialog) >= 10);
  assert.equal(count(inside), count(dialog));
});

test('the gesture strings exist in every language', () => {
  const header = read('blanc/common/settings_strings.h');
  const used = new Set([...(dialog + element).matchAll(/(?:\$i18n\{|')(blancGesture\w+)/g)].map(m => m[1]));
  for (const prefix of ['blancGestureDir', 'blancGestureAction']) assert.ok(used.delete(prefix), prefix);
  for (const direction of 'LRUD') used.add('blancGestureDir' + direction);
  for (const action of model.ACTIONS) used.add('blancGestureAction' + action);
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt_BR']) {
    const block = header.split(`kStrings_${language} = {{`)[1].split('}};')[0];
    for (const name of used) assert.ok(block.includes(`{"${name}", u"`), `${language}: ${name}`);
    assert.match(block, /\{"blancGestureThen", u"\{first\}[^"]*\{next\}"\}/, language);
  }
});

test('the pad works from the keyboard and says what it did', () => {
  assert.match(dialog, /<div id="pad" tabindex="0" role="application"\s+aria-label="\$i18n\{blancGesturePadLabel\}"/);
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Backspace']) assert.ok(element.includes(key), key);
  assert.equal(dialog.split('role="status"').length - 1, 2, 'one status line on the page, one in the dialog');
  assert.match(css, /#pad:focus-visible \{\s+outline: 1px solid/);
  assert.ok(!dialog.includes('style="'), 'styles stay in the stylesheet');
});

test('Appearance keeps platform comments out of Lit styles and preserves the card inset', () => {
  const source = page('appearance_page.ts');
  // Chromium strips <if> tags but leaves any preceding // inside the CSS,
  // invalidating the next selector. Test the actual literal boundaries.
  for (const [, body] of source.matchAll(/css\x60([^\x60]*)\x60/g))
    assert.doesNotMatch(body, /^\s*\/\//m);
  for (const platform of ['mac', 'win', 'linux']) {
    const styles = forPlatform(source, platform);
    assert.match(styles, /#blancAppearance \{[^}]*container-type: inline-size;[^}]*padding: [1-9]/);
    assert.equal(styles.includes('#blancAppIconLabel {'), platform === 'mac');
  }
});

test('Mac App icon choices include both Dock appearances for every catalog entry', async () => {
  const mac = forPlatform(template, 'mac');
  assert.match(mac, /id="blancAppIcon" role="radiogroup"/);
  assert.match(mac, /type="radio" name="blancAppIcon"/);
  assert.doesNotMatch(mac, /settings-dropdown-menu id="blancAppIcon"/);
  const {blancIconPreviews} = await import('data:text/javascript;base64,' +
      Buffer.from(stripTypeScriptTypes(page('blanc_app_icon_previews.ts'))).toString('base64'));
  const {stacks} = JSON.parse(read('blanc/branding/release/icon-manifest.json'));
  assert.deepEqual(Object.keys(blancIconPreviews), Object.keys(stacks));
  const options = page('appearance_page.ts').split('readonly blancAppIconOptions_ = [')[1].split('];')[0];
  const items = [...options.matchAll(/value: '([^']+)', name: '([^']+)'/g)];
  assert.deepEqual(items.map(m => m[1]), Object.keys(stacks));
  assert.deepEqual(items.map(m => m[2]), ['Sunrise 2', 'Blanc 2', 'Blanc 2 White', 'Sunrise', 'Sunrise Dark']);
  for (const {light, dark} of Object.values(blancIconPreviews)) {
    for (const data of [light, dark]) {
      assert.match(data, /^data:image\/webp;base64,UklGR/);
    }
  }
  assert.notEqual(blancIconPreviews['blanc-2-cream'].light, blancIconPreviews['blanc-2-cream'].dark);
});
