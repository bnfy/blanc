// The closed Island's quiet edge (shipping #1822, owner 2026-11-30) and the
// Island's continuous corners (owner 2026-12-04) reach the fork ahead of its
// renderer pin; an installed Chrome theme recolors that edge as it recolors
// --border.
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
  assert.equal(styles.match(/--island-resting-edge: /g).length, 3, 'light, dark and private');
  const dark = styles.match(/@media \(prefers-color-scheme: dark\) \{\n {2}:root \{[\s\S]*?\n {2}\}/)[0];
  assert.match(dark, /--shadow-island-resting: inset 0 1px 0 rgba\(255,255,255,\.10\)/);
  assert.match(dark, /--shadow-island-float: inset 0 1px 0 rgba\(255,255,255,\.10\)/);
});

test('the open panel and popovers take the same faint top line in dark and private', () => {
  const lines = [...styles.matchAll(/--shadow-popover: inset 0 1px 0 rgba\(255,255,255,([.\d]+)\)/g)].map(m => m[1]);
  assert.deepEqual(lines, ['0.55', '.10', '.07'], 'light, dark and private');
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
