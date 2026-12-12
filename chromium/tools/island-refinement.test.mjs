// The closed Island's quiet edge (#1822) and continuous corners. An installed
// Chrome theme recolors that edge as it recolors --border.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const island = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc/island');
const styles = fs.readFileSync(path.join(island, 'styles.css'), 'utf8');

test('the Island has continuous corners, 20px closed (in proportion at each size) and 26px open', () => {
  assert.match(styles, /:root \{[^}]*--island-resting-radius: 20px;/);
  assert.match(styles, /:root \{[^}]*--island-panel-radius: 26px;/);
  assert.match(styles, /:root\[data-island-size="large"\] \{[^}]*--island-resting-radius: 23px;/);
  assert.match(styles, /:root\[data-island-size="extra-large"\] \{[^}]*--island-resting-radius: 26px;/);
  assert.match(styles, /#islandPill \{[^}]*corner-shape: squircle;/);
  assert.match(styles, /#islandPill::after \{[^}]*corner-shape: inherit;/);
  assert.match(styles, /#islandPanel,\n\.display-share-picker,\n\.glance-picker,\n#shieldPop,\n#workspaceSwitcher\.ws-switcher,\n\.group-menu \{ corner-shape: squircle; \}/);
});

test('the closed Island draws a translucent edge and no dark-mode glare', () => {
  assert.match(styles, /#islandPill::after \{[^}]*border: 1px solid var\(--island-resting-edge\);/);
  assert.match(styles, /--island-resting-edge: var\(--raised-edge\);/);
  assert.match(styles, /--island-resting-surface: color-mix\(in srgb, var\(--surface\) 92%, transparent\);/);
  assert.match(styles, /:root\[data-theme="private"\] #islandPill::after \{ border-style: dashed; \}/);
});

test('the three Island shadows keep the shipped values in every appearance', () => {
  const palettes = fs.readFileSync(path.join(island, 'pages/visual-themes.css'), 'utf8');
  const spec = JSON.parse(fs.readFileSync(path.join(island, '../../../tokens/tokens.json'), 'utf8'));
  const modes = ['light', 'dark', 'private', 'dark'];
  for (const name of ['shadow-popover', 'shadow-island-resting', 'shadow-island-float']) {
    const values = spec.tokens.find(token => token.name === name).values;
    const actual = [...palettes.matchAll(new RegExp('--' + name + ': ([^;]+);', 'g'))].map(m => m[1]);
    assert.deepEqual(actual, modes.map(mode => values[mode]), name);
    assert.ok(!styles.includes('--' + name + ':'), name);
  }
  assert.deepEqual([...palettes.matchAll(/--shadow-popover: inset 0 1px 0 rgba\(255,255,255,([.\d]+)\)/g)].map(m => m[1]),
    ['0.55', '.10', '.07', '.10'], 'light, dark, private and system dark');
});

// The Island's own copy only: pages/installed-theme.js is mirrored byte for
// byte into the Android lane, whose Island stays as it is (owner, 2026-11-30).
for (const file of ['installed-theme.js']) {
  test(`an installed theme recolors the Island edge with its text color (${file})`, () => {
    const set = new Map();
    const documentElement = {
      style: {setProperty: (name, value) => set.set(name, value), removeProperty: name => set.delete(name)},
      toggleAttribute() {},
    };
    const window = {};
    vm.runInNewContext(fs.readFileSync(path.join(island, file), 'utf8'), {window});
    window.BlancInstalledTheme.apply({documentElement}, {id: 'theme', surface: '#203040', text: '#f0e0d0'});
    assert.equal(set.get('--island-resting-edge'), '#f0e0d01a');
    window.BlancInstalledTheme.apply({documentElement}, null);
    assert.equal(set.has('--island-resting-edge'), false);
  });
}

test('a host theme change and a late frame load use the same visual theme', () => {
  const host = fs.readFileSync(path.join(island, 'host.js'), 'utf8');
  const frame = id => ({id, contentDocument: {documentElement: {dataset: {}}}});
  const strip = frame('strip'), overlay = frame('overlay'), permission = frame('permission');
  const root = {dataset: {visualTheme: 'sage', theme: 'private'}};
  const frames = [strip, overlay, permission, {contentDocument: null}];
  const data = target => target.contentDocument.documentElement.dataset;
  data(overlay).theme = 'private';
  let change, load;
  vm.runInNewContext(host.slice(host.indexOf('  const hostRoot ='), host.indexOf('  function paintHeader()')), {
    document: {
      documentElement: root, querySelectorAll: () => frames,
      addEventListener: (name, listener) => { if (name === 'load') load = listener; },
    },
    MutationObserver: class {
      constructor(callback) { change = callback; }
      observe(element, options) {
        assert.equal(element, root);
        assert.ok(options.attributeFilter.includes('data-visual-theme'));
      }
    },
    HTMLIFrameElement: Object, syncBandColor() {},
  });
  change();
  assert.equal(data(strip).visualTheme, 'sage');
  assert.equal(data(permission).theme, 'private');
  const late = frame('protectedNotice');
  load({target: late});
  assert.deepEqual(data(late), {visualTheme: 'sage', theme: 'private'});
  delete root.dataset.visualTheme;
  delete root.dataset.theme;
  change();
  assert.deepEqual(data(strip), {});
  assert.deepEqual(data(permission), {});
  assert.deepEqual(data(overlay), {theme: 'private'}, 'the overlay owns its Private state');
});
