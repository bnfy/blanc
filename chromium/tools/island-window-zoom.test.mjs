// Double-clicking the band (or the green button's Zoom) grows the window in
// steps AppKit runs without returning to the run loop. In beta.27 the
// Island's glass slid down over the page, its Extensions icon stayed behind
// and the new area showed Chromium's blue frame color until the page caught
// up. Source contracts only: tests/native-window-zoom.mjs watches the pixels.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ui = read('../blanc/browser/ui/blanc_prototype_ui.cc');
const glass = read('../blanc/browser/ui/island_glass_mac.mm');
const host = read('../blanc/island/host.js');
const styles = read('../blanc/island/styles.css');
const PATCH = 'patches/0154-blanc-window-zoom-frames.patch';
const body = (source, start) => source.slice(source.indexOf(start)).split('\n}\n')[0];

test('a zoom waits for each step\'s frame; an edge drag still does not', () => {
  const {patches} = JSON.parse(read('../lanes/desktop.json'));
  assert.ok(patches.indexOf(PATCH) > patches.indexOf('patches/0087-blanc-restored-window-frame.patch'));
  const added = read('../' + PATCH).split('\n').filter(line => /^\+(?!\+\+)/.test(line)).map(line => line.slice(1)).join('\n');
  // The Island's own window is resized in the middle of its parent's step, in
  // a zoom and in an edge drag: whether to wait is the parent's to say.
  assert.match(added, /const bool with_parent = parent_ && parent_->IsWindowInLiveResize\(\);/);
  assert.match(added, /!base::FeatureList::IsEnabled\(::features::kAsyncLiveResize\) \|\| !with_parent/);
  // Chromium waits only for windows in a live resize, and AppKit says so of
  // the browser window alone: the Island's own window kept its old picture.
  assert.match(added, /for \(auto\* bridge = this; bridge; bridge = bridge->parent_\) \{\s+if \(\[bridge->window_ inLiveResize\]\) return true;/);
  // For a frame at most: held longer, the page shows at its next size first.
  assert.match(added, /if \(parent_ && parent_->IsWindowInLiveResize\(\)\) return base::Milliseconds\(16\);/);
});

test('glass keeps its distance from the top and the middle while the window grows', () => {
  assert.match(glass, /effect\.autoresizingMask =\s+content\.isFlipped \? NSViewMaxYMargin : NSViewMinYMargin;/);
  const shift = body(glass, '  double Shift() {');
  assert.match(shift, /NSWidth\(parent\.frame\) != NSWidth\(window_\.frame\)\) return 0;/, 'an edge drag lays out ahead of the window');
  assert.match(glass, /x_ \+ at\.x \+ \(at\.fixed \? 0 : Shift\(\)\)/);
  assert.match(shift, /\(width_ - measured_width_\) \/ 2/);
  assert.match(glass, /void Layout\(bool page_fullscreen, double x, double width\) override \{[^}]*x_ = x;\s+width_ = width;[^}]*Place\(\);/);
  // A report queued behind the zoom was measured at an older width.
  assert.match(glass, /measured_width_ = measured_width;/);
  assert.match(glass, /placements_\.clear\(\);/);
});

test('the host says how wide the Island was when it measured', () => {
  assert.match(host, /request\('glassSurfaces', \[surfaces, tint, dark, innerWidth\]\)/);
  assert.match(host, /values\.push\(\.\.\.splitCornerWidths, islandDip\(innerWidth\)\);/);
  assert.match(ui, /method == "glassSurfaces" && owner->glass && args\.size\(\) == 4 &&[^{]*args\[3\]\.is_int\(\)/);
  assert.match(ui, /if \(args\.size\(\) == 11\) owner->geometry_width = args\[10\]\.GetInt\(\);/);
});

test('the resting Island sits a resize out: its picture moves, and its page lays out once at the end', () => {
  const layout = body(ui, 'void LayoutIsland(views::View* parent, int top) {');
  const resizing = layout.slice(layout.indexOf('const bool resizing ='), layout.indexOf('view->SetBounds(left, top, width,'));
  // Only one centered pill can be moved as a picture. The rail, an open
  // panel, a split, Glance and a floating Island are laid out at each size, as
  // is a pill the window may have to narrow.
  for (const need of ['owner->height == owner->strip_height', '!owner->vertical', 'owner->split_geometry.empty()',
    'owner->glance_main < 0', '!IslandFloating(owner)', 'owner->glass->WindowResizing()',
    'std::min(width, view->width()) >= owner->pill_bounds.width() + 2 * kIslandResizeSide'])
    assert.ok(resizing.includes(need), need);
  assert.match(resizing, /if \(owner && !resizing\) owner->resize_width\.reset\(\);/);
  assert.match(resizing, /left = \(width - \*owner->resize_width\) \/ 2;\s+width = \*owner->resize_width;/);
  assert.match(glass, /bool WindowResizing\(\) override \{ return window_\.parentWindow\.inLiveResize; \}/);
  // The room kept beside the pill covers what the strip's own style keeps.
  const side = +/constexpr int kIslandResizeSide = (\d+);/.exec(ui)[1];
  const clearances = [...styles.matchAll(/--pill-window-clearance(?:,|:)\s*(\d+)px/g)].map(m => +m[1]);
  assert.ok(clearances.length > 0 && 2 * side >= Math.max(...clearances), `${2 * side} covers ${clearances}`);
  assert.match(ui, /void OnWidgetUserResizeEnded\(views::Widget\* widget\) override \{\s+if \(widget == browser_\) browser_view_->InvalidateLayout\(\);/);
});

test('the Island\'s page draws each new width before the window shows it, on macOS', () => {
  const layout = body(ui, 'void LayoutIsland(views::View* parent, int top) {');
  const set = layout.indexOf('SetForceSpecifiedDeadline(kIslandResizeDeadlineFrames)');
  const bounds = layout.indexOf('view->SetBounds(left, top, width,');
  const clear = layout.indexOf('SetForceSpecifiedDeadline(std::nullopt)');
  assert.ok(set > 0 && set < bounds && bounds < clear, 'set, resize, clear');
  assert.match(layout, /resized_page = owner && view->width\(\) != width/, 'only a new width: opening the panel changes the height');
  assert.match(layout, /recenter = \(view->width\(\) - owner->geometry_width\) \/ 2;/);
  assert.match(layout, /bounds\.Offset\(view->x\(\) \+ recenter, top\);/, 'the Extensions icon');
  assert.match(layout, /bounds\.Offset\(view->x\(\) \+ recenter, view->y\(\)\);/, 'the downloads anchor');
});
