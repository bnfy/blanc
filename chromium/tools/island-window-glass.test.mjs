// With Liquid Glass on (macOS 26; on by default in beta.21 and beta.22, off in beta.23 and beta.24, on again after) the
// Island lives in its own window over the browser window. The Mac night of
// December 15, 2026 failed 10 cases where code still looked for it, or its
// focus, in the browser window.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ui = read('../blanc/browser/ui/blanc_prototype_ui.cc');
const prompt = read('../blanc/browser/ui/permission_prompt.inc');

test('permission prompts find the Island in either window', () => {
  assert.doesNotMatch(prompt, /GetViewByID\(kIslandViewId\)/);
  assert.match(prompt, /static_cast<views::WebView\*>\(IslandViewIn\(parent\)\)/);
  // IslandViewIn itself is the one place that looks the Island up by id.
  const lookups = ui.match(/GetViewByID\(kIslandViewId\)/g) ?? [];
  assert.equal(lookups.length, 2);
});

test('Glance follows focus in the pages\' window, not the Island\'s', () => {
  assert.match(ui, /views::FocusManager\* PagesFocusManager\(Owner\* owner\) \{\n\s+auto\* browser_view = owner \? BrowserViewFor\(owner\) : nullptr;\n\s+return browser_view \? browser_view->GetFocusManager\(\) : nullptr;/);
  assert.match(ui, /PagesFocusManager\(owner\)->AddFocusChangeListener\(owner->overlay_focus_listener\.get\(\)\)/);
  assert.match(ui, /if \(auto\* manager = PagesFocusManager\(owner\)\)\n\s+manager->RemoveFocusChangeListener/);
  assert.doesNotMatch(ui, /owner->view->GetFocusManager\(\)->AddFocusChangeListener/);
});

test('stacking puts an Island in its own child window above the browser window', () => {
  assert.match(ui, /int IslandStackIndex\(const views::View\* parent, const views::View\* island\) \{[\s\S]{0,400}widget->parent\(\) == parent->GetWidget\(\)\n\s+\? static_cast<int>\(parent->children\(\)\.size\(\)\) : -1;/);
  for (const hook of ['"island", IslandStackIndex(parent, owner->view)', '"pillIndex", IslandStackIndex(parent, owner->view)'])
    assert.ok(ui.includes(hook), hook);
  assert.match(ui, /static_cast<int>\(\*page_index\) < IslandStackIndex\(parent, owner->view\)/);
  assert.match(ui, /\.Set\("islandWindow", owner->view->GetWidget\(\) != parent->GetWidget\(\)\)/);
  // No hook may read the Island's index in the browser view unchecked.
  assert.doesNotMatch(ui, /GetIndexOf\(owner->view\)\.value\(\)/);
});

test('clicks are judged as the window holding the Island routes them', () => {
  const body = ui.slice(ui.indexOf('bool IslandTakesClick(views::View* parent, views::View* island, const gfx::Point& screen) {'));
  assert.match(body, /if \(IslandOwnsScreenPoint\(island, screen\)\) return true;/);
  assert.match(body, /island->HitTestPoint\(point\) && IsCaption\(host, in_host\.x\(\), in_host\.y\(\)\)/);
  assert.match(ui, /IslandTakesClick\(parent, owner->view, point\) \? "island" : "other"/);
});

test('the window counts as active while the Island\'s own window is key', () => {
  const autohide = read('../blanc/browser/ui/island_autohide_controller.inc');
  assert.match(autohide, /bool WindowActive\(Owner\* owner\) \{\n\s+if \(owner->browser->GetWindow\(\) && owner->browser->GetWindow\(\)->IsActive\(\)\) return true;\n\s+auto\* island = owner->view \? owner->view->GetWidget\(\) : nullptr;\n\s+return island && island->IsActive\(\);/);
  // The host and auto-hide read the same answer.
  assert.match(ui, /\.Set\("windowActive", WindowActive\(owner\)\)/);
});

test('a split pin hands the key back to the Island\'s own window', () => {
  // Chromium activates the browser window before a tab context-menu command.
  assert.equal(ui.match(/ExecuteContextMenuCommand\(/g).length, 1);
  assert.match(ui, /const bool island_key = IslandWindowActive\(owner\);\n\s+model->ExecuteContextMenuCommand\(index, command\);\n\s+if \(island_key\) ActivateIslandWindow\(owner\);/);
  assert.equal(ui.match(/IslandTabCommand\(owner, model, \w+, TabStripModel::CommandTogglePinned\)/g).length, 2);
});

test('the panel waits out the key bounce of its own pin requests', () => {
  const host = read('../blanc/island/host.js');
  assert.match(host, /const FOCUS_BOUNCE_METHODS = new Set\(\['togglePinned', 'batchTabsAction'\]\);/);
  assert.match(host, /if \(focusLossHolds\) \{ focusLossPending = true; return; \}\n\s+close\(false\);/);
  assert.match(host, /if \(--focusLossHolds \|\| !focusLossPending\) return;\n\s+focusLossPending = false;\n\s+dismissOnFocusLoss\(\);/);
});

test('focusWindow brings the browser window itself forward', () => {
  // Under glass the Island's window counts as the window's, but page focus and
  // chrome.action.openPopup (kOpenPopupInactiveWindow) need the browser's.
  assert.match(ui, /\.Set\("browserWindowActive", browser->GetWindow\(\) && browser->GetWindow\(\)->IsActive\(\)\)/);
  const core = read('../tests/adapters/core.mjs');
  assert.match(core, /if\(!state\.browserWindowActive\)\{await \(await tabPage\(w,state\.activeTabId\)\)\.bringToFront\(\);/);
  assert.match(core, /return state\.browserWindowActive===true;/);
  // Its host isn't brought forward over a browser window already in front.
  assert.match(core, /if\(!\(state\.islandWindow&&state\.browserWindowActive\)\)\{await w\.fixture\.host\.send\('Page\.bringToFront'\);/);
  assert.match(ui, /\.Set\("islandWindow", owner && owner->view && owner->view->GetWidget\(\) && BrowserViewFor\(owner\) &&/);
});
