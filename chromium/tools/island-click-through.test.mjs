// #1808, Auto-hide on Windows (and Linux): the Island's web view spans its
// whole band, 80px with the floating pill away, and Aura sent every event in
// it to the Island, whatever IslandView's targeter claimed. The page's top
// (YouTube's search box) took no clicks or hover. macOS already looks past it
// (WebContentsViewCocoa's hitTest, baseline patch); Aura now asks the same
// question in BrowserView::ShouldDescendIntoChildForEventHandling (patch 0122).
// Source-level: the reconstructed desktop lane, no Chromium build.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-island-click-through-'));
after(() => fs.rmSync(staging, {recursive: true, force: true}));
const lane = JSON.parse(fs.readFileSync(path.join(root, 'chromium/lanes/desktop.json')));
fs.cpSync(path.join(root, 'chromium/upstream'), staging, {recursive: true});
for (const patch of lane.patches) execFileSync('git', ['apply', path.join(root, 'chromium', patch)], {cwd: staging});
const view = fs.readFileSync(path.join(staging, 'chrome/browser/ui/views/frame/browser_view.cc'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'chromium/blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
const header = fs.readFileSync(path.join(root, 'chromium/blanc/browser/ui/blanc_prototype_ui.h'), 'utf8');
const slice = (text, from, to) => {
  const start = text.indexOf(from);
  assert.ok(start >= 0, `missing ${from}`);
  return text.slice(start, text.indexOf(to, start + from.length));
};

test('the Windows and Linux hook lets an unclaimed point through to the page', () => {
  const hook = slice(view, 'bool BrowserView::ShouldDescendIntoChildForEventHandling(', '// Window for PWAs');
  assert.match(hook, /#if BUILDFLAG\(IS_WIN\) \|\| BUILDFLAG\(IS_LINUX\)/);
  const caption = hook.indexOf('blanc_prototype::IsCaption(');
  const through = hook.indexOf('blanc_prototype::IslandPassesThrough(this, child, location)');
  assert.ok(caption > 0 && through > caption, 'asked after the caption check, inside the Island window block');
  assert.match(hook.slice(through), /^blanc_prototype::IslandPassesThrough\(this, child, location\)\) \{\s+return false;/);
  assert.ok(through < hook.lastIndexOf('#endif'), 'Aura only');
});

test('only the Island\'s own native window is skipped, and only where views would not target it', () => {
  const fn = slice(ui, 'bool IslandPassesThrough(', '\n}\n');
  assert.match(fn, /GetViewByID\(kIslandViewId\)/);
  assert.match(fn, /child == native \|\| child->Contains\(native\) \|\| native->Contains\(child\)/);
  assert.match(fn, /return false;/, 'any other native window (the page, Glance, the settings sheet) is left alone');
  assert.match(fn, /root->GetEventHandlerForPoint\(location\)/);
  assert.match(fn, /!view->Contains\(handler\)/);
  const guard = ui.lastIndexOf('#if', ui.indexOf('bool IslandPassesThrough('));
  assert.equal(ui.slice(guard, ui.indexOf('\n', guard)), '#if defined(USE_AURA)');
  assert.match(ui, /#if defined\(USE_AURA\)\n#include "ui\/aura\/window\.h"\n#endif/);
  // Forward declarations only: the header is included where ui/gfx and ui/aura are not deps.
  assert.match(header, /namespace aura \{ class Window; \}\nnamespace gfx \{ class Point; \}/);
  assert.doesNotMatch(header, /#include "ui\/(gfx|aura)\//);
  assert.match(header, /#if defined\(USE_AURA\)\n(\/\/.*\n)+bool IslandPassesThrough\(views::View\* parent, aura::Window\* child, const gfx::Point& location\);\n#endif/);
});

test('the hidden floating Island claims nothing below its 10px drag band', () => {
  // What the pass-through relies on: IslandView's targeter claims the pill
  // only while it shows (float_bounds), and no band once the page covers the
  // strip (HeaderHeight is 0 while floating or hidden).
  const targeter = slice(ui, 'bool DoesIntersectRect(const views::View*, const gfx::Rect& rect) const override {', 'GetAnchorBoundsInScreen');
  assert.match(targeter, /owner->float_bounds\.Intersects\(rect\)/);
  assert.match(targeter, /gfx::Rect\(0, 0, width\(\), HeaderHeight\(/);
  assert.match(ui, /owner->float_bounds = args\[0\]\.GetBool\(\) \? owner->float_frame : gfx::Rect\(\);/);
});
