// Phase 4 source contracts and a renderer simulation. No AppKit, compiler
// or browser here. The four visual and input gates still require a Mac.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = name => fs.readFileSync(new URL('../blanc/' + name, import.meta.url), 'utf8');
const ui = read('browser/ui/blanc_prototype_ui.cc');
const native = read('browser/ui/island_glass_mac.mm');
const host = read('island/host.js');
const overlay = read('island/overlay.js');
const css = read('island/prototype.css');
const hostCss = read('island/host.css');

test('only an opted-in Mac Island main frame creates or updates glass', () => {
  assert.match(ui, /#if BUILDFLAG\(IS_MAC\)\s+(?:\/\/[^\n]*\n\s*)*BASE_FEATURE\(kBlancMacLiquidGlass, base::FEATURE_ENABLED_BY_DEFAULT\);\s+#endif/);
  const mac = [...ui.matchAll(/^#if BUILDFLAG\(IS_MAC\)\n([^]*?)^#endif/gm)].map(m => m[1]).join('\n');
  assert.match(mac, /!base::FeatureList::IsEnabled\(kBlancMacLiquidGlass\) \|\| !IsIslandHost\(\) \|\|\s+web_ui\(\)->GetRenderFrameHost\(\) != contents->GetPrimaryMainFrame\(\)\)\s+return;[^]*?owner->glass_changed =[^]*?CreateIslandGlass\(owner\)/);
  // Glass only in the Island's own window, on macOS 26 with the switch on.
  assert.match(mac, /base::FeatureList::IsEnabled\(kBlancMacLiquidGlass\) &&\s+base::mac::MacOSMajorVersion\(\) >= 26/);
  assert.match(mac, /IslandGlassMac::Create\(\s+widget->GetNativeWindow\(\)/);
  assert.match(mac, /"glassSurfaces" && owner->glass[^]*?GetPrimaryMainFrame\(\)[^]*?SetSurfaces/);
  assert.match(mac, /owner->glass->Layout\(page_fullscreen, view->x\(\), view->width\(\)\)/);
  assert.match(ui, /owner->glass\.reset\(\)/);
  const gn = read('ui.gni');
  for (const ext of ['h', 'mm']) {
    const name = 'island_glass_mac.' + ext;
    assert.equal(gn.split(name).length, 2);
    assert.ok(gn.match(/if \(is_mac\) \{[^}]*\}/g).some(block => block.includes(name)));
  }
  assert.doesNotMatch(read('browser/ui/island_glass_mac.h'), /@interface|AppKit|NSView/);
});

// Chromium draws a window's pages and Views in one layer beneath every native
// view, so glass in the browser window covered the Island (2026-12-12). The
// Island gets its own see-through window, with glass beneath its drawing.
// The Island takes Chromium's Extensions container into its own window, and
// that window closes with the browser window before BrowserView's own
// cleanup runs. The container goes back to the toolbar first, from wherever
// it is, or the toolbar is left pointing at a freed view (2026-12-14).
test('the Extensions container goes back to the toolbar before the Island window closes', () => {
  const destroying = ui.slice(ui.indexOf('void IslandWindow::OnWidgetDestroying('));
  const body = destroying.slice(0, destroying.indexOf('\n}\n'));
  assert.ok(body.includes('RestoreExtensions(browser_view_') &&
            body.indexOf('RestoreExtensions(') < body.indexOf('IslandWindows().extract('),
            'RestoreExtensions runs before the Island window is removed');
  const restore = ui.slice(ui.indexOf('void RestoreExtensions('));
  const restoreBody = restore.slice(0, restore.indexOf('\n}\n'));
  assert.match(restoreBody, /extensions->parent\(\) != toolbar/);
  assert.doesNotMatch(restoreBody, /extensions->parent\(\) == parent/);
});

test('the Island has its own window, with glass beneath its drawing', () => {
  assert.match(ui, /class IslandWindow : public views::WidgetObserver/);
  assert.match(ui, /params\.opacity = views::Widget::InitParams::WindowOpacity::kTranslucent/);
  assert.match(ui, /params\.parent = browser->GetNativeView\(\)/);
  // The page keeps every click until the pointer watch runs.
  assert.match(ui, /params\.accept_events = false/);
  // Moved only once the browser window shows: earlier, its hit tests reach
  // browser state that isn't built yet.
  assert.match(ui, /view->parent\(\) != root && parent->GetWidget\(\)->IsVisible\(\)/);
  assert.match(ui, /entry->widget\(\)->SetBounds\(parent->GetBoundsInScreen\(\)\)/);
  const unguarded = native
    .replace(/API_AVAILABLE\(macos\(26\.0\)\)\n@interface \w+ : NSGlassEffect\w+\n@end/g, '')
    .replace(/^( *)[^\n]*if \(@available\(macOS 26, \*\)\) \{\n[^]*?^\1\}/gm, '');
  assert.doesNotMatch(unguarded.replace(/\/\/.*$/gm, ''), /NSGlassEffect|\[BlancIslandGlassSurface alloc\]/);
  assert.ok(native.includes(`@implementation BlancIslandGlassSurface
- (NSView*)hitTest:(NSPoint)point {
  return nil;
}`));
  assert.match(native, /\[content addSubview:effect positioned:NSWindowBelow relativeTo:nil\]/);
  assert.match(native, /effect\.style = NSGlassEffectViewStyleRegular/);
  assert.doesNotMatch(native, /addTrackingArea|NSTrackingArea|NSGlassEffectContainerView/);
  assert.match(native, /!NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceTransparency/);
  assert.ok(native.includes('removeObserver:display_observer_'));
  assert.match(native, /changed_\.Run\(show\)/);
});

test('the Island window takes the mouse only over what the Island draws', () => {
  assert.match(native, /addLocalMonitorForEventsMatchingMask:[^]*?NSEventMaskMouseMoved/);
  assert.match(native, /\[NSEvent removeMonitor:monitor_\]/);
  // A press, its drag and its release stay with one window.
  assert.match(native, /NSEvent\.pressedMouseButtons != 0\) return;/);
  assert.match(native, /!InWindowButtons\(at\) &&\s+owns_\.Run/);
  assert.match(native, /window\.ignoresMouseEvents = !take/);
  assert.match(ui, /bool IslandOwnsScreenPoint\(views::View\* view, const gfx::Point& screen\) \{[^}]*HitTestPoint/);
  // The band leaves the browser window's buttons uncovered.
  assert.match(host, /kind === 'glassWindowButtons' && hostPlatform === 'darwin'/);
  // One circle per light, so the band reaches right up to each button.
  assert.match(host, /for \(const \{ x, y, width, height \} of glassButtons\) \{[^}]*Math\.min\(width, height\) \/ 2/);
  assert.match(native, /std::vector<gfx::RectF> WindowButtons\(\) override/);
  // Under those circles the browser window paints the band's color.
  assert.match(ui, /band->SetBackground\(views::CreateSolidBackground\(\*owner->band_color\)\)/);
  assert.match(ui, /band->SetVisible\(owner->band_color\.has_value\(\) && !StripHiddenFor\(owner\) && !IslandFloating\(owner\)\)/);
});

test('a dialog action hands focus to the tab before the popup and recovers a lost key window on close', () => {
  const launch = ui.split('if ((method == "extensionAction" || method == "extensionContextMenu")')[1]
    .split('// Rail hover previews')[0];
  assert.match(launch, /ConsumeTransientUserActivation\(\)[^]*?if \(method == "extensionAction"\) \{[^]*?ActivateBrowserWindow\(owner\);[^]*?active->Focus\(\);[^]*?action->ExecuteUserAction\(/);
  assert.match(launch, /const bool popup_was_open = weak_owner && weak_owner->extension_popup;[^]*?action->ExecuteUserAction\([^;]+;[^]*?if \(!popup_was_open && weak_owner && weak_owner->extension_popup\)\s+weak_owner->extension_popup_return_tab = weak_tab;/);
  const close = ui.split('void ExtensionPopupChanged(')[1].split('if (!AutoHideApplies(owner))')[0];
  assert.match(close, /if \(!open && owner->extension_popup_return_tab\)[^]*?PostTask\([^]*?RestoreExtensionPopupFocus, owner->GetWeakPtr\(\),\s*std::move\(owner->extension_popup_return_tab\)/);
  const restore = ui.split('void RestoreExtensionPopupFocus(')[1].split('\n}')[0];
  assert.match(restore, /owner->extension_popup \|\| owner->height > owner->strip_height/);
  assert.match(restore, /GetActiveWebContents\(\) != tab.get\(\)[^]*?!browser->IsActive\(\)[^]*?RestoreKeyAfterExtensionPopup/);
  const mac = read('browser/ui/window_buttons_mac.mm').split('void RestoreKeyAfterExtensionPopup(')[1].split('\n}')[0];
  assert.match(mac, /!\[NSApp isActive\][^]*?window.attachedSheet[^]*?key && key != island.GetNativeNSWindow\(\)[^]*?return;\s*\[window makeKeyWindow\]/);
  assert.doesNotMatch(mac, /makeKeyAndOrderFront|activateIgnoringOtherApps/);
});

test('the band drags the browser window, and focus moves the key window', () => {
  // Caption points pass through, so the browser window drags itself.
  assert.match(ui, /bool IslandOwnsScreenPoint[^]*?if \(!view->HitTestPoint\(point\)\) return false;[^]*?return !IsCaption\(host, in_host\.x\(\), in_host\.y\(\)\);/);
  // Keyboard focus in the Island makes its window key; the page takes it back.
  assert.match(ui, /method == "focusIsland" && args\.empty\(\)\) \{\n\s+ActivateIslandWindow\(owner\);/);
  assert.match(ui, /ActivateBrowserWindow\(owner\);\n\s+if \(auto\* active = model->GetActiveWebContents\(\)\) active->Focus\(\);/);
  // Only from the active browser window: the Island never brings Blanc forward.
  assert.match(ui, /!window->widget\(\)->IsActive\(\) && window->browser\(\)->IsActive\(\)/);
  // The browser window keeps looking active, and nothing closes the Island's.
  assert.match(ui, /paint_as_active_ = active \? browser_->LockPaintAsActive\(\) : nullptr;/);
  assert.match(ui, /bool OnCloseRequested\(views::Widget::ClosedReason\) override \{ return false; \}/);
  // Its page takes the mouse while its window isn't key (patch 0140).
  const lane = JSON.parse(read('../lanes/desktop.json'));
  assert.ok(lane.patches.includes('patches/0140-blanc-island-window-mouse.patch'));
  const patch = read('../patches/0140-blanc-island-window-mouse.patch');
  assert.equal([...patch.matchAll(/\+.*GURL\("chrome:\/\/blanc-prototype\/host\.html"\)/g)].length, 3);
});

test('nothing assumes the Island sits in the browser view', () => {
  const lookups = [...ui.matchAll(/GetViewByID\(kIslandViewId\)/g)].length;
  assert.equal(lookups, 2);  // IslandViewIn's two searches.
  // IslandHolder is the one place that asks, for pages drawn on its surfaces.
  const holder = /views::View\* IslandHolder\(Owner\* owner\) \{\n  return owner && owner->view \? owner->view->parent\(\) : nullptr;\n\}/;
  assert.match(ui, holder);
  assert.doesNotMatch(ui.replace(holder, ''), /owner->view->parent\(\)|island->parent\(\)|const_cast<views::View\*>\(parent\(\)\)\)/);
  for (const file of ['island_autohide_controller.inc', 'island_proximity_controller.inc'])
    assert.doesNotMatch(read('browser/ui/' + file), /ConvertPointToTarget\(contents/);
  // The Island's unhandled shortcuts belong to the browser window.
  assert.doesNotMatch(ui, /HandleKeyboardEvent\(event, owner->view->GetFocusManager\(\)\)\)/);
  assert.match(ui, /browser_view \? browser_view->GetFocusManager\(\) : owner->view->GetFocusManager\(\)/);
});

test('only floating faces lose fill and blur, with opaque surfaces for Reduce Transparency', () => {
  for (const [source, start] of [[css, '#strip:has('], [hostCss, ':root[data-native-glass']]) {
    const rules = source.slice(source.indexOf(start)).replace(/\/\*[^]*?\*\//g, '');
    assert.doesNotMatch(rules, /vertical|rail|settings|sheet|newtab|glance|findBar|capturePop/i);
    const paints = [...rules.matchAll(/([^{}]+)\{([^{}]*background:[^{}]*)\}/g)];
    assert.ok(paints.length >= 2);
    for (const [, selector, body] of paints) {
      if (/background: var\(--surface\)/.test(body)) {
        assert.ok(selector.includes('[data-glass-solid]'));
      } else {
        for (const line of selector.trim().split('\n')) assert.ok(line.includes('[data-native-glass="on"]'), line);
        assert.match(body, /transparent/);
      }
    }
    assert.match(rules, /prefers-contrast: more/);
    assert.doesNotMatch(rules, /blur\(/);
  }
  assert.match(css, /#islandPill\[data-native-glass="on"\]::after,[^{]+\{[^}]*backdrop-filter: none/);
  assert.match(overlay, /panel: islandPanel, popovers: Object.freeze\(\[shieldPop, workspaceSwitcher, switcherCard\]\)/);
  assert.match(host, /kind === 'nativeGlass' && hostPlatform === 'darwin'/);
});

// Run the actual host controller. A display turn runs parent rAF, then any
// child script writes, then the single layout delivery for observed boxes.
function harness({startPage = false, isPrivate = false} = {}) {
  const callbacks = new Map(), messages = [];
  let id = 0, sizes, changes, color = '#221C11';
  const node = (x = 0, y = 0, width = 400, height = 44, radius = 999) => ({
    x, y, width, height, radius, dataset: {}, attributes: new Set(), events: new Map(), visible: true,
    style: {getPropertyValue(k) { return this[k] ?? ''; }, setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; }},
    addEventListener(k, v) { this.events.set(k, v); },
    removeEventListener(k) { this.events.delete(k); },
    toggleAttribute(k, v) { if (v) this.attributes.add(k); else this.attributes.delete(k); },
    removeAttribute(k) { this.attributes.delete(k); },
    hasAttribute(k) { return this.attributes.has(k); },
    checkVisibility() { return this.visible && !this.hasAttribute('data-glass-covered'); },
    getBoundingClientRect() { return {...this, bottom: this.y + this.height, right: this.x + this.width}; },
    getAnimations() { return this.moving ? [{playState: 'running'}] : []; },
    ownerDocument: {defaultView: {getComputedStyle: el =>
      ({transform: el.transform ?? 'none', borderTopLeftRadius: el.radius + 'px', opacity: el.opacity ?? '1'})}},
  });
  const frame = (x, y, nodes) => Object.assign(node(x, y, 800, 600), {
    contentDocument: {documentElement: node(), getElementById: key => nodes[key]}, contentWindow: {},
  });
  const hostRoot = node(), headerBackdrop = node(), extensionsPanel = node(60, 48, 880, 640, 18);
  const pill = node(50.5, 12), floating = node(8, -25), chrome = node();
  const strip = frame(2, 1, {islandPill: pill}), floatPill = frame(102, 0, {islandPill: floating, chrome});
  const overlay = frame(25, 9, {}), panel = node(50, 3, 400, 44, 22);
  const shield = node(12, 10, 360, 260, 26), spaces = node(44, 16, 276, 230, 26);
  const switcher = node(24, 24, 540, 126, 14);
  overlay.contentWindow.blancGlassSurfaces = {panel, popovers: [shield, spaces, switcher]};
  for (const n of [panel, shield, spaces, switcher, extensionsPanel, floatPill]) n.visible = false;
  const excluded = {verticalTabsRail: node(), settingsSheet: node(), sheet: node(), newtab: node()};
  const context = {
    hostRoot, strip, floatPill, overlay, settingsSheet: excluded.settingsSheet, bandColorSent: '', bandShade: 0, bandAllowsWash: false,
    backdropColor: '', paintBackdrop() {},
    darkScheme: node(), devicePixelRatio: 2, innerWidth: 1000, overlayMode: null, layout: 'island',
    document: {documentElement: hostRoot, getElementById: key => ({headerBackdrop, extensionsPanel, ...excluded})[key]},
    stripH: () => 68, getComputedStyle: () => ({getPropertyValue: () => color}),
    DOMMatrixReadOnly: class { constructor(scale) { this.a = +scale; } },
    requestAnimationFrame(fn) { callbacks.set(++id, fn); return id; },
    cancelAnimationFrame(key) { callbacks.delete(key); },
    ResizeObserver: class {
      constructor(fn) { sizes = this; this.fn = fn; }
      observe() { this.pending = true; }
      unobserve() { this.pending = false; }
      disconnect() { this.pending = false; }
    },
    MutationObserver: class {
      constructor(fn) { changes = fn; }
      observe() {}
      disconnect() { changes = null; }
    },
    async request(name, args) {
      if (name === 'bandColor') return;
      assert.equal(name, 'glassSurfaces');
      messages.push(JSON.parse(JSON.stringify(args)));
    },
  };
  if (startPage) {
    context.snapshot = {activeTabId: '1', tabs: [{id: '1', url: 'blanc://newtab/', private: isPrivate}]};
    context.window = {BlancBandBackdrop: {paint(spec) { headerBackdrop.wallpaper = spec; }}};
  }
  const start = startPage ? '  const backdrops = new Map();' : '  function syncBandColor()';
  vm.runInNewContext(host.slice(host.indexOf(start), host.indexOf('  let splitHeaderKey')), context);
  vm.runInNewContext(host.slice(host.indexOf('  let stopGlass;'), host.indexOf('  window.blancPrototypeEvent =')), context);
  function turn(write) {
    const jobs = [...callbacks.values()];
    callbacks.clear();
    for (const fn of jobs) fn();
    write?.();
    if (sizes?.pending) sizes.fn();
  }
  const dirty = () => changes?.([{attributeName: 'style'}]);
  return {...context, context, panel, pill, shield, spaces, switcher, chrome, floating, extensionsPanel,
    headerBackdrop, excluded, callbacks, messages, turn, dirty, tint: v => { color = v; dirty(); },
    band: value => { hostRoot.style.setProperty('--page-bg', value); context.syncBandColor(); dirty(); },
    last: () => messages.at(-1)[0]};
}

test('off stays silent, late frames inherit the opt-in and a live disable cancels pending frames', () => {
  const h = harness();
  h.turn();
  assert.equal(h.messages.length, 0);
  h.setNativeGlass(true);
  h.overlay.events.get('load')();
  h.turn();
  assert.deepEqual(h.last(), [{x: 52.5, y: 13, width: 400, height: 44, radius: 22}]);
  assert.equal(h.messages[0][1], 0x221c11);
  assert.match(h.headerBackdrop.style['--glass-band'], /M74.5 11.5H430.5A23.5 23.5/);
  for (const n of [h.hostRoot, h.overlay.contentDocument.documentElement, h.pill, h.floating])
    assert.equal(n.dataset.nativeGlass, 'on');
  for (const n of [h.strip.contentDocument.documentElement, ...Object.values(h.excluded)])
    assert.equal(n.dataset.nativeGlass, undefined);
  h.dirty(); h.turn();
  assert.equal(h.messages.length, 1, 'no repeat for equal frames');
  h.tint('#FFFFFF'); h.turn();
  assert.equal(h.messages.at(-1)[1], 0xffffff);
  h.chrome.moving = true;
  h.dirty(); h.turn();
  assert.equal(h.callbacks.size, 1);
  delete h.hostRoot.dataset.nativeGlass;
  h.pill.width++;
  h.turn();
  assert.equal(h.messages.length, 2, 'attribute itself gates a pending report');
  h.setNativeGlass(true);
  h.setNativeGlass(false);
  h.turn();
  assert.equal(h.callbacks.size, 0);
  assert.equal(h.messages.length, 2);
  assert.equal(h.headerBackdrop.style['--glass-band'], undefined);
  assert.ok(h.pill.hasAttribute('data-glass-solid'));
  assert.equal(h.overlay.contentDocument.documentElement.dataset.nativeGlass, undefined);
  h.setNativeGlass(true);
  h.turn();
  assert.equal(h.messages.length, 3);
  assert.ok(!h.pill.hasAttribute('data-glass-solid'));
});

test('the band clears the native rim on both sides of the open panel', () => {
  // AppKit paints outside the box. At 1x the edge is in columns 329
  // and 950, just outside [330, 950). A box-sized cut loses both.
  const h = harness();
  Object.assign(h.panel, {visible: true, x: 305, y: 3, width: 620, height: 139.625, radius: 26});
  h.setNativeGlass(true);
  h.turn();
  assert.deepEqual(h.last(), [{x: 330, y: 12, width: 620, height: 139.625, radius: 26}]);
  const clip = h.headerBackdrop.style['--glass-band'];
  assert.match(clip, /M356 10\.5H924A27\.5 27\.5 0 0 1 951\.5 38/);
  assert.match(clip, /V38A27\.5 27\.5 0 0 1 356 10\.5Z/);
  assert.ok(clip.includes('328.5 125.625V38'));
  // The sliding strip keeps its cutouts when the browser hides its band.
  assert.match(hostCss, /:root\[data-native-glass="on"\] #headerBackdrop \{ clip-path: var\(--glass-band, none\);/);
  assert.match(host, /toggleAttribute\('data-strip-hidden', state\?\.stripHidden === true\)/);
});

test('the Start Page paints its wallpaper behind both glass surfaces, without clipping the shadow', () => {
  // An opening wide enough for the rim still cut the shadow at row 68.
  // Widening it showed the solid base instead of the photo. No part of
  // the reserved strip may paint in front of the native glass.
  const h = harness({startPage: true});
  const wallpaper = {layers: [{color: 'rgb(18, 14, 8)', image: 'url("chrome://blanc-prototype/pages/start-page-sunrise.jpg")'}]};
  h.pageBackdrop(1, wallpaper);
  assert.equal(h.headerBackdrop.wallpaper, wallpaper, 'solid mode');
  h.setNativeGlass(true);
  h.turn();
  assert.ok(h.hostRoot.hasAttribute('data-band-backdrop'), 'the strip stays clear');
  assert.equal(h.headerBackdrop.wallpaper, null, 'no copy over the closed pill');
  assert.equal(h.last()[0].width, 400, 'closed pill');
  Object.assign(h.panel, {visible: true, width: 620, height: 139.625, radius: 26});
  h.dirty(); h.turn();
  assert.equal(h.last()[0].width, 620, 'open panel');
  assert.equal(h.last()[0].bandRGB, 0x120e08, 'keep the isolated material at the top');
  const photo = {layers: [{color: 'rgb(18, 14, 8)'}, {image: 'url("blanc-wallpaper:photo")'}]};
  h.pageBackdrop(1, photo);
  assert.equal(h.headerBackdrop.wallpaper, null, 'no copy over the panel on a photo change');
  h.hostRoot.toggleAttribute('data-strip-hidden', true);
  h.paintBackdrop();
  assert.equal(h.headerBackdrop.wallpaper, photo, 'the sliding strip still paints');
  h.hostRoot.toggleAttribute('data-strip-hidden', false);
  h.setNativeGlass(false);
  assert.equal(h.headerBackdrop.wallpaper, photo, 'a live disable restores the current photo');
  h.pageBackdrop(1, null);
  assert.ok(!h.headerBackdrop.wallpaper && !h.hostRoot.hasAttribute('data-band-backdrop'));
  const hidden = hostCss.match(/:root\[data-native-glass="on"\]:not\(\[data-strip-hidden\]\) #headerBackdrop\s*\{([^}]*)\}/);
  assert.ok(hidden && /display: none/.test(hidden[1]), 'the whole wallpaper copy must leave the foreground');
  // The browser underlay must never take clicks or keyboard focus.
  const layout = ui.slice(ui.indexOf('void LayoutIsland(views::View* parent, int top) {'));
  assert.match(layout, /band->AddChildView\(std::make_unique<GlassBandWallpaper>/);
  assert.match(layout, /GetActiveWebContents\(\)[^]*?GetPrimaryPage\(\)\.GetUserData/);
  const view = ui.match(/class GlassBandWallpaper[^]*?\n};/)?.[0] ?? '';
  assert.match(view, /SetCanProcessEventsWithinSubtree\(false\)/);
  assert.match(view, /FocusBehavior::NEVER/);
  assert.match(view, /DocumentOnLoadCompletedInPrimaryMainFrame/);
  for (const file of ['host.html', 'glass-band.html'])
    assert.match(read('island/' + file), /<script src="band-backdrop\.js" defer><\/script>/);
});

test('a wallpaper behind the pill must not replace the base used for its ink contrast', () => {
  const h = harness({startPage: true});
  h.pageBackdrop(1, {layers: [{color: 'rgb(18, 14, 8)', image: 'url("chrome://blanc-prototype/pages/start-page-night.jpg")'}]});
  h.setNativeGlass(true);
  h.turn();
  assert.equal(h.last()[0].bandRGB, 0x120e08);
  assert.equal(h.last()[0].bandDepth, h.pill.height);
  assert.equal(h.last()[0].bandPill, true);
  h.panel.visible = true;
  h.dirty(); h.turn();
  assert.equal(h.last()[0].bandPill, undefined, 'restore the panel fade on reuse');
  h.panel.visible = false;
  h.pageBackdrop(1, null);
  h.dirty(); h.turn();
  assert.equal(h.last()[0].bandDepth, undefined, 'ordinary pages keep live pill glass');
  assert.match(native, /_band\.layer\.mask = pill \? nil : _fade/);
});

test('on ordinary pages only the open panel over a reserved band isolates its top from outside the window', () => {
  const h = harness();
  h.setNativeGlass(true);
  h.band('#f5efe1');
  h.turn();
  assert.equal(h.last()[0].bandDepth, undefined, 'closed pill');
  Object.assign(h.panel, {visible: true, height: 139.625});
  h.dirty(); h.turn();
  assert.equal(h.last()[0].bandDepth, 68 - 12);
  assert.equal(h.last()[0].bandRGB, 0xf5efe1);
  h.band('#111318'); h.turn();
  assert.equal(h.last()[0].bandRGB, 0x111318);
  h.panel.height = 44;
  h.dirty(); h.turn();
  assert.equal(h.last()[0].bandDepth, 44, 'no taller than the morph');
  for (const attr of ['data-strip-covered', 'data-strip-hidden']) {
    h.hostRoot.toggleAttribute(attr, true);
    h.dirty(); h.turn();
    assert.equal(h.last()[0].bandDepth, undefined, attr);
    h.hostRoot.toggleAttribute(attr, false);
    h.dirty(); h.turn();
  }
  h.panel.visible = false;
  h.shield.visible = true;
  h.dirty(); h.turn();
  assert.ok(h.last().every(box => !('bandRGB' in box)));
  // Only the band is rendered locally. The primary effect must still
  // sample the page, and a reused view must lose the band.
  assert.match(native, /band\.layer\.shouldRasterize = YES/);
  assert.match(native, /band\.layer\.rasterizationScale = self\.window\.backingScaleFactor/);
  assert.doesNotMatch(native, /effect\.layer\.shouldRasterize|NSGlassEffectViewStyleClear/);
  assert.match(native, /std::clamp\(number\("bandDepth"\), 0\.0, height\)/);
  assert.match(native, /effect\.contentView = nil/);
  // Never treat another content view as the band layer.
  assert.match(native, /isKindOfClass:\[BlancIslandGlassBand class\]/);
});

test('open, retract, attached cards and float transformations use current-frame boxes', () => {
  const h = harness();
  h.setNativeGlass(true);
  h.panel.visible = true;
  h.panel.moving = true;
  for (const [i, radius] of [22, 24.5, 26, 24.5, 22].entries()) {
    h.turn(() => {
      h.panel.width = 400 + 55 * (radius - 22);
      h.dirty();
      h.panel.height = 44 + 100 * (radius - 22);
      h.panel.radius = radius;
      h.dirty();
    });
    assert.equal(h.messages.length, i + 1);
    assert.deepEqual(h.last(), [{x: 75, y: 12, width: h.panel.width, height: h.panel.height, radius}]);
    assert.equal(h.callbacks.size, 1);
  }
  h.panel.moving = h.panel.visible = false;
  h.shield.visible = true;
  h.turn();
  assert.equal(h.callbacks.size, 0, 'no idle sampling');
  assert.equal(h.last().length, 2);
  assert.deepEqual(h.last()[1], {x: 37, y: 19, width: 360, height: 260, radius: 26});
  h.shield.visible = false;
  h.spaces.visible = true;
  h.spaces.transform = '0.92';
  h.dirty(); h.turn();
  assert.equal(h.last()[1].radius, 26 * .92);
  // From the rail's mark it stays at the window's left while a zoom moves
  // the centered pill; the pill is never fixed.
  Object.assign(h.context, {overlayMode: 'spaces', layout: 'vertical'});
  h.dirty(); h.turn();
  assert.deepEqual(h.last().map(surface => surface.fixed), [undefined, true]);
  Object.assign(h.context, {overlayMode: null, layout: 'island'});
  h.spaces.visible = false;
  h.switcher.visible = true;
  h.dirty(); h.turn();
  assert.equal(h.last()[1].radius, 14);
  h.overlay.visible = false;
  h.extensionsPanel.visible = true;
  h.dirty(); h.turn();
  assert.deepEqual(h.last(), [{x: 60, y: 48, width: 880, height: 640, radius: 18}]);
  h.extensionsPanel.visible = false;
  h.hostRoot.toggleAttribute('data-strip-covered', true);
  h.floatPill.visible = h.chrome.moving = true;
  h.dirty(); h.turn();
  assert.deepEqual(h.last(), [{x: 110, y: -25, width: 400, height: 44, radius: 22}]);
  h.floating.y = 10; h.turn();
  assert.equal(h.last()[0].y, 10);
  h.floating.y = -55; h.chrome.moving = false; h.turn();
  assert.deepEqual(h.last(), []);
  assert.equal(h.callbacks.size, 0);
});

test('a closing panel fades its glass with it, and a whole surface sends no opacity', () => {
  // Closing, the panel shrinks and fades as one; in glass mode its fill is
  // clear, so glass held at full strength would show an empty capsule.
  const h = harness();
  h.setNativeGlass(true);
  h.panel.visible = h.panel.moving = true;
  for (const [opacity, sent] of [['1', undefined], ['0.62', 0.62], ['0.0049', 0], ['1', undefined]]) {
    h.turn(() => { h.panel.opacity = opacity; h.dirty(); });
    assert.equal(h.last()[0].opacity, sent);
  }
});

test('over a dark band in light mode, the glass and its ink turn dark', () => {
  // The glass follows the Mac's appearance, so over a dark site it was a
  // light gray capsule with dark ink. The band's tone decides instead.
  const h = harness();
  h.setNativeGlass(true);
  h.turn();
  const pillDark = () => h.pill.hasAttribute('data-glass-dark');
  assert.equal(h.messages.at(-1)[2], false);
  assert.equal(pillDark(), false);
  h.hostRoot.dataset.bandTone = 'dark';
  h.dirty(); h.turn();
  assert.equal(h.messages.at(-1)[2], true, 'native glass is told to go dark');
  assert.equal(pillDark(), true, 'the pill takes dark ink');
  h.panel.visible = true;
  h.dirty(); h.turn();
  assert.equal(h.panel.hasAttribute('data-glass-dark'), true, 'so does the open panel');
  h.hostRoot.dataset.bandTone = 'light';
  h.dirty(); h.turn();
  assert.equal(h.messages.at(-1)[2], false);
  assert.equal(h.panel.hasAttribute('data-glass-dark'), false);
  // Reduce Transparency: the solid Island keeps the theme's own palette.
  h.hostRoot.dataset.bandTone = 'dark';
  h.dirty(); h.turn();
  h.setNativeGlass(false);
  assert.equal(pillDark(), false);
  assert.equal(h.panel.hasAttribute('data-glass-dark'), false);
});

test('a private tab has dark glass whatever the Mac\'s appearance', () => {
  // A private tab sits in an ordinary window, so macOS draws untold glass in
  // the Mac's own appearance: on a light Mac, a milky gray pill under the
  // private theme's pale ink (beta.25, 2026-12-19).
  const h = harness();
  h.setNativeGlass(true);
  h.turn();
  assert.equal(h.messages.at(-1)[2], false, 'an ordinary light window keeps light glass');
  h.panel.visible = true;
  for (const tone of ['dark', 'light']) {
    h.hostRoot.dataset.theme = 'private';
    h.hostRoot.dataset.bandTone = tone;
    h.dirty(); h.turn();
    assert.equal(h.messages.at(-1)[2], true, `dark glass over a ${tone} band`);
    // Its ink is already the private theme's, dashed edge and all.
    for (const node of [h.pill, h.panel]) assert.equal(node.hasAttribute('data-glass-dark'), false);
    delete h.hostRoot.dataset.theme;
    h.hostRoot.dataset.bandTone = 'light';
    h.dirty(); h.turn();
    assert.equal(h.messages.at(-1)[2], false, 'back on an ordinary tab the glass is light again');
  }
});

test('the band continues a private Start Page as it does an ordinary one', () => {
  const spec = {layers: [{color: 'rgb(6, 10, 17)', image: 'linear-gradient(red, red)'}]};
  for (const isPrivate of [false, true]) {
    const h = harness({startPage: true, isPrivate});
    h.pageBackdrop('1', spec);
    assert.equal(h.headerBackdrop.wallpaper, spec, isPrivate ? 'private' : 'ordinary');
    assert.equal(h.hostRoot.hasAttribute('data-band-image'), true);
  }
  // Native gives both the band, and both redraw when Match site colors changes.
  const band = /\nvoid IslandBackdrop\([^;{]*\) \{[^]*?\n\}/.exec(ui)[0];
  assert.doesNotMatch(band, /IsOffTheRecord/);
  assert.match(ui, /bool IsBandStartPage\(const GURL& url\) \{\n\s+return IsRegularStartPage\(url\) \|\| url == GURL\("chrome:\/\/blanc-prototype\/pages\/newtab\.html\?private=1"\);/);
  assert.match(ui, /owner->glass_enabled && band->GetVisible\(\) && active &&\s+IsBandStartPage\(/);
  assert.match(ui, /!IsBandStartPage\(frame->GetLastCommittedURL\(\)\)[^]{0,250}?blancIslandBackdropRefresh/);
});

test('starting with Reduce Transparency needs no geometry, and motionless changes need no animation loop', () => {
  const h = harness();
  h.setNativeGlass(false);
  h.overlay.events.get('load')();
  h.turn();
  assert.equal(h.messages.length, 0);
  assert.ok(h.overlay.contentDocument.documentElement.hasAttribute('data-glass-solid'));
  h.setNativeGlass(true);
  h.panel.visible = true;
  h.panel.width = 620;
  h.panel.height = 410;
  h.panel.radius = 26;
  h.dirty(); h.dirty(); h.dirty();
  assert.equal(h.callbacks.size, 1);
  h.turn();
  assert.deepEqual(h.last(), [{x: 75, y: 12, width: 620, height: 410, radius: 26}]);
  assert.equal(h.callbacks.size, 0);
  h.panel.visible = false;
  h.dirty(); h.turn();
  assert.equal(h.last()[0].radius, 22);
  assert.equal(h.callbacks.size, 0);
});

const rgb = hex => hex.replace(/^#/, '').match(/../g).map(channel => parseInt(channel, 16));
const luminance = channels => channels.reduce((sum, v, i) => {
  const s = v / 255;
  return sum + [.2126, .7152, .0722][i] * (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
}, 0);

const mix = (a, b, weight) => a.map((v, i) => weight * v + (1 - weight) * b[i]);
function ratio(a, b) {
  const l = luminance(a), r = luminance(b);
  return (Math.max(l, r) + .05) / (Math.min(l, r) + .05);
}

test('theme ink meets contrast targets on representative light and dark material samples', () => {
  // Deliberately synthetic. AppKit determines the real backgrounds at runtime.
  const {visualThemes} = JSON.parse(read('../../tokens/tokens.json'));
  // No general wash of the theme color on the native material.
  for (const source of [css, hostCss]) {
    assert.ok(source.includes('--glass-accent: color-mix(in srgb, var(--ink) 50%, var(--accent));'));
    assert.ok(!source.includes('var(--surface) 22%'));
    assert.ok(source.includes('color-mix(in srgb, var(--ink) 55%, var(--secondary))'));
  }
  assert.equal(Object.keys(visualThemes).length, 8);
  for (const [name, {light, dark, privatePlanes}] of Object.entries(visualThemes)) {
    for (const p of [light, dark, {...dark, ...privatePlanes}]) {
      const material = p === light ? [180, 180, 180] : [86, 86, 86];
      const background = material;
      assert.ok(ratio(rgb(p.ink), background) >= 4.5, name + ' primary');
      assert.ok(ratio(mix(rgb(p.ink), rgb(p.secondary), .55), background) >= 4.5, name + ' secondary');
      assert.ok(ratio(rgb(p.glyph), background) >= 3, name + ' icons');
      // On light glass the accent drawn is half ink (--glass-accent in
      // prototype.css and host.css); the raw light accent fell to 2.8:1 here.
      const accent = p === light ? mix(rgb(p.ink), rgb(p.accent), .5) : rgb(p.accent);
      assert.ok(ratio(accent, background) >= 3, name + ' controls');
    }
  }
});

// The Island's window lies over the whole browser view but is a window of its
// own, so macOS never rounded it with the browser window: the Island's band
// drew square top corners over the window's round ones (beta.21, 2026-12-15).
// It clips to the browser window's corners, 20 points and continuous on macOS
// 26 (Chromium's -_getCachedWindowCornerRadius), and to none in full screen,
// on every layout.
test("the Island's window clips to the browser window's corners", () => {
  assert.match(native, /kBrowserWindowCornerRadius = 20\.0/);
  const clip = native.slice(native.indexOf('void ClipCorners()'));
  const body = clip.slice(0, clip.indexOf('\n  }\n'));
  assert.match(body, /parentWindow\.styleMask & NSWindowStyleMaskFullScreen/);
  assert.match(body, /cornerCurve = kCACornerCurveContinuous/);
  assert.match(body, /masksToBounds = YES/);
  const layout = native.slice(native.indexOf('void Layout(bool page_fullscreen, double x, double width)'));
  assert.match(layout.slice(0, layout.indexOf('\n  }\n')), /ClipCorners\(\)/);
  const ctor = native.slice(native.indexOf('  IslandGlass(NSWindow* window,'));
  assert.match(ctor.slice(0, ctor.indexOf('\n  }\n')), /ClipCorners\(\)/);
  assert.match(native, /#import <QuartzCore\/QuartzCore\.h>/);
});

// Settings drew nothing with glass on (beta.21 and beta.22, 2026-12-16): its
// page joined the browser window while the Island, which draws the sheet's
// card, sits in its own window above it. The page joins the Island's parent,
// above the Island, so it is in the card's window whichever window that is.
test('the Settings sheet lives in the Island window, above the card', () => {
  const show = ui.match(/void ShowSettingsSheet\(Owner\* owner, const GURL& url, const gfx::Rect& in_island\) \{([^]*?)\n\}/)[1];
  assert.match(show, /auto\* parent = IslandHolder\(owner\);/);
  assert.doesNotMatch(show, /BrowserViewFor\(owner\)/);
  // A sheet opened before the Island moved windows follows it.
  assert.match(show, /view->parent\(\) != parent[^]*?parent->AddChildView\(view->parent\(\)->RemoveChildViewT\(view\)\)/);
  // Its window takes the keys, so the search field and Escape work.
  assert.match(show, /ActivateIslandWindow\(owner\);/);
  assert.doesNotMatch(show, /ActivateBrowserWindow\(owner\);/);
  // The test hook's "above" means above the Island in the same parent.
  assert.match(ui, /state\.Set\("above", view->parent\(\) == IslandHolder\(owner\) &&/);
  const pages = fs.readFileSync(new URL('../tests/adapters/pages.mjs', import.meta.url), 'utf8');
  assert.match(pages, /visible:native\.visible===true&&native\.above===true/);
});

test('the pill and panel shade bright dark glass, leaving the page and ordinary glass alone', () => {
  const h = harness();
  const shade = node => Number(node.style.getPropertyValue('--glass-shade') || 0);
  h.setNativeGlass(true);
  h.band('#111318'); h.turn();
  assert.equal(shade(h.pill), 0);
  assert.equal(h.messages.at(-1)[2], true);
  h.band('#6b7280'); h.turn();
  assert.ok(shade(h.pill) > 0, 'blue-gray needs darker material');
  assert.equal(shade(h.panel), shade(h.pill));
  h.panel.visible = true;
  h.band('#808080'); h.turn();
  assert.equal(h.last()[0].bandRGB, 0x808080, 'keep the original band behind the material');
  assert.ok(shade(h.panel) > 0);
  assert.equal(shade(h.shield), 0);
  for (const color of ['#999999', '#b3b3b3', '#ffffff', '#f5efe1']) {
    h.band(color); h.turn();
    assert.equal(h.messages.at(-1)[2], false, color);
    assert.equal(shade(h.panel), 0, color);
  }
  h.darkScheme.matches = true;
  h.dirty(); h.turn();
  assert.ok(shade(h.panel) > 0, 'a dark Island keeps light ink even over a light site');
  h.setNativeGlass(false);
  assert.equal(shade(h.pill), 0);
  assert.equal(shade(h.panel), 0);
  assert.match(css, /rgb\(0 0 0 \/ var\(--glass-shade, 0\)\)/);
});

test('the search hint can use its full wash on both glass pills until the backdrop needs stronger ink', () => {
  const h = harness();
  h.setNativeGlass(true);
  for (const [color, full] of [['#090405', true], ['#555555', false], ['#999999', false], ['#fae5cb', true]]) {
    h.band(color); h.turn();
    for (const pill of [h.pill, h.floating]) assert.equal(pill.hasAttribute('data-glass-wash'), full, color);
    assert.equal(h.panel.hasAttribute('data-glass-wash'), false);
  }
  h.darkScheme.matches = true;
  h.dirty(); h.turn();
  assert.equal(h.pill.hasAttribute('data-glass-wash'), false, 'shaded dark glass over a light page');
  h.band('#090405'); h.turn();
  h.setNativeGlass(false);
  assert.equal(h.pill.hasAttribute('data-glass-wash'), false);
});

test('primary and secondary text clear 4.5 on measured glass samples', () => {
  // Untreated sRGB samples from paired window captures on the 1x Mac Studio.
  // Model the WebUI composite only. AppKit still needs a real display check.
  const samples = [
    // page, closed glass, open glass, dark material
    ['111318', '303239', '2d2f35', true], ['333333', '4f4f4f', '494949', true],
    ['555555', '696969', '626262', true], ['6b7280', '767e8d', '6c7483', true],
    ['808080', '868686', '7b7b7b', true], ['3a7bd5', '3e87ec', '387cda', true],
    ['ff0000', 'ff0f0f', 'ff0d0d', true], ['999999', 'c3c3c3', 'cacaca', false],
    ['b3b3b3', 'd2d2d2', 'd9d9d9', false], ['ffffff', 'fdfdfd', 'fefefe', false],
    ['f5efe1', 'fbf4e4', 'fef7e7', false],
  ];
  const {visualThemes} = JSON.parse(read('../../tokens/tokens.json'));
  const h = harness();
  h.setNativeGlass(true);
  for (const [page, closed, open, dark] of samples) {
    h.band('#' + page); h.turn();
    assert.equal(h.messages.at(-1)[2], dark, page);
    for (const [node, material] of [[h.pill, closed], [h.panel, open]]) {
      const shade = Number(node.style.getPropertyValue('--glass-shade') || 0);
      const bg = rgb(material).map(v => Math.round(v * (1 - shade)));
      for (const [name, palette] of Object.entries(visualThemes)) {
        const {ink, secondary} = dark ? palette.dark : palette.light;
        const label = name + ' over #' + page;
        assert.ok(ratio(rgb(ink), bg) >= 4.5, label + ' primary');
        assert.ok(ratio(mix(rgb(ink), rgb(secondary), .55), bg) >= 4.5, label + ' secondary');
        if (node.hasAttribute('data-glass-wash')) {
          const wash = (dark ? palette.dark : palette.light).washBase ?? secondary;
          assert.ok(ratio(rgb(wash), bg) >= 4.5, label + ' search hint');
        }
      }
    }
  }
});

test('the New tab shortcut on the glass panel clears 4.5 on the dark accent', () => {
  const {visualThemes} = JSON.parse(read('../../tokens/tokens.json'));
  const opacity = Number((css.match(/:root\[data-native-glass="on"\] \.footer-new:not\(\.devices\) \.footer-kbd\s*\{\s*opacity: ([.\d]+)/) ??
    read('island/styles.css').match(/\.footer-kbd\s*\{[^}]*opacity: ([.\d]+)/))[1]);
  for (const [name, {dark}] of Object.entries(visualThemes)) {
    const bg = rgb(dark.accent);
    const ink = mix(rgb(dark.onAccent), bg, opacity);
    assert.ok(ratio(ink, bg) >= 4.5, name + ' New tab shortcut');
  }
});

test('the shade follows the native circular radius even while the panel morphs', () => {
  // The WebUI panel normally uses a squircle. Its corners extend outside
  // the native glass curve, most visibly on gray pages.
  const shade = css.match(/#islandPill\[data-native-glass="on"\]::after,\s*:root\[data-native-glass="on"\] #islandPanel \{([^}]*--glass-shade[^}]*)\}/);
  assert.ok(shade);
  assert.match(shade[1], /corner-shape: round !important;/);
});

test('Settings keeps its flat sheet under Mac glass, as with glass off (owner, Dec 16)', () => {
  // The owner turned down tabs and Close floating on glass above the card:
  // no glass-only rule may restyle the sheet, and none of it gets material.
  const glassRules = hostCss.match(/:root\[data-native-glass="on"\][^{]*\{/g) ?? [];
  assert.equal(glassRules.filter(rule => /settings-sheet|#settingsSheet/.test(rule)).length, 0);
  assert.doesNotMatch(read('island/host.js'), /settingsControls|add\(control\)/);
});
