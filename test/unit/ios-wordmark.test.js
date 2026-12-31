'use strict';
// The iPhone app draws the Blanc 2.0 wordmark from the design system's own files and the
// Blanc 2 lockup from the desktop browser's, byte for byte, and never the retired tagline.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const assets = path.join(root, 'ios/Blanc/Blanc/Assets.xcassets');
const source = path.join(root, 'docs/design-system/wordmark');

const SETS = {
  WordmarkStacked: [source, 'blanc-wordmark-stacked-light.svg', 'blanc-wordmark-stacked-dark.svg'],
  BlancTwoLockup: [path.join(root, 'chromium/blanc/island/pages'), 'blanc-2-wordmark-light.svg', 'blanc-2-wordmark-dark.svg'],
};

for (const [name, [from, light, dark]] of Object.entries(SETS)) {
  test(`${name}.imageset has Any and Dark variants equal to their source files`, () => {
    const dir = path.join(assets, `${name}.imageset`);
    const contents = JSON.parse(fs.readFileSync(path.join(dir, 'Contents.json'), 'utf8'));
    const any = contents.images.find((i) => !i.appearances);
    const dk = contents.images.find((i) => (i.appearances || []).some((a) => a.value === 'dark'));
    assert.equal(any.filename, light);
    assert.equal(dk.filename, dark);
    assert.equal(contents.properties?.['preserves-vector-representation'], true);
    for (const file of [light, dark]) {
      assert.ok(fs.readFileSync(path.join(dir, file)).equals(fs.readFileSync(path.join(from, file))), `${file} differs from its source`);
    }
  });
}

test('no Swift or page file under ios/ carries the retired tagline', () => {
  const files = execFileSync('git', ['ls-files', 'ios'], { cwd: root, encoding: 'utf8' }).split('\n')
    .filter((f) => /\.(swift|html|js|json|strings|stringsdict)$/.test(f));
  const hits = files.filter((f) => fs.existsSync(path.join(root, f)) && /a little less browser/i.test(fs.readFileSync(path.join(root, f), 'utf8')));
  assert.deepEqual(hits, []);
});
