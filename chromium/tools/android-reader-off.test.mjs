// The readers behind tests/android/reader-off.mjs, which checks on the emulator that Blanc for
// Android offers no way into Chromium's reader.
import test from 'node:test';
import assert from 'node:assert/strict';
import {READER, distillerUrl, labels, otherHosts} from '../tests/android/reader-off.mjs';

test('labels are read from texts and descriptions, and only the reader matches', () => {
  const seen = labels('<node text="Reload" content-desc="" /><node text="" content-desc="Show Reading mode" />');
  assert.deepEqual(seen, ['Reload', 'Show Reading mode']);
  assert.deepEqual(seen.filter(l => READER.test(l)), ['Show Reading mode']);
  assert.equal(READER.test('Open in new tab'), false);
});

test("the reader's address names the page and its hash", () => {
  const url = distillerUrl('http://localhost:8960/article.html', 'an-id');
  assert.match(url, /^chrome-distiller:\/\/an-id_[0-9a-f]{64}\/\?/);
  assert.equal(new URL(url).searchParams.get('url'), 'http://localhost:8960/article.html');
});

test('only other hosts count as asked', () => {
  assert.deepEqual(otherHosts(['http://localhost:8960/a', 'chrome-distiller://x/y.css', 'data:,x',
    'https://fonts.googleapis.com/icon', 'https://fonts.googleapis.com/css2']), ['fonts.googleapis.com']);
});
