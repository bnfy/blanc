// Restore is the default OK button on the upstream BubbleDialogModelHost.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('Restore uses the common prominent button without a post-show override', () => {
  const {patches} = JSON.parse(read('lanes/desktop.json'));
  assert.ok(patches.includes('patches/0135-blanc-color-mixer.patch'));
  assert.ok(!patches.some(name => name.includes('0110-blanc-restore-pages-button')));
  const path = 'chrome/browser/ui/views/session_crashed_bubble_view.cc';
  assert.ok(!Object.hasOwn(JSON.parse(read('upstream/manifest.json')).files, path));
  assert.ok(!Object.hasOwn(JSON.parse(read('source-map.json')).upstreamFiles, path));
  const mixer = read('blanc/browser/ui/color/blanc_color_mixer.cc');
  assert.match(mixer, /mixer\[ui::kColorBubbleBackground\] = \{p->surface\}/);
  assert.match(mixer, /mixer\[ui::kColorButtonBackgroundProminent\] = \{p->accent\}/);
  assert.match(mixer, /mixer\[ui::kColorButtonForegroundProminent\] = \{p->on_accent\}/);
});
