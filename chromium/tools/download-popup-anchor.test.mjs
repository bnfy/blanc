// Chromium's download popup opens under the Island's downloads button, and
// its start animation never flies at the hidden toolbar (owner, December 14,
// 2026). Before this, the popup took upstream's no-toolbar fallback at the
// page's top right and a 64 px arrow flashed by the window's corner.
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ui = read('../blanc/browser/ui/blanc_prototype_ui.cc');
const host = read('../blanc/island/host.js');
const lane = JSON.parse(read('../lanes/desktop.json'));
const patchUrl = new URL('../patches/0145-blanc-download-started-animation.patch', import.meta.url);
const patch = existsSync(patchUrl) ? readFileSync(patchUrl, 'utf8') : '';

test('the host reports the downloads button, and nothing while it is hidden', () => {
  assert.match(host, /querySelector\('\.pill-download'\)/);
  assert.match(host, /request\('downloadsButtonBounds', JSON\.parse\(downloadsNext\)\)/);
  assert.match(host, /downloadsBox && !downloadsButton\.hidden && downloadsBox\.width > 0[\s\S]{0,200}: \[0, 0, 0, 0\]/);
});

test('native code keeps the bounds and places an anchor that takes no input', () => {
  assert.match(ui, /method == "downloadsButtonBounds" && args\.size\(\) == 4/);
  assert.match(ui, /gfx::Rect downloads_button_bounds;/);
  assert.match(ui, /views::ViewTracker downloads_anchor;/);
  assert.match(ui, /SetCanProcessEventsWithinSubtree\(false\)/);
  assert.match(ui, /GetViewAccessibility\(\)\.SetIsIgnored\(true\)/);
});

test('the popup anchors to the Island only for downloads, else Chromium decides', () => {
  const wrapper = ui.slice(ui.indexOf('class IslandPinnedActions final'), ui.indexOf('class IslandToolbarProvider final'));
  assert.ok(wrapper.length > 0, 'IslandPinnedActions comes before the provider');
  assert.match(wrapper, /id != kActionShowDownloads\) return nullptr;/);
  assert.match(wrapper, /anchor && anchor->IsDrawn\(\) \? anchor : nullptr/);
  assert.match(wrapper, /void GetBubbleAnchorAsync[\s\S]*?if \(id != kActionShowDownloads\) \{\n\s+inner_->GetBubbleAnchorAsync\(id, std::move\(callback\)\);/);
  // A download that finishes at once asks before the Island has shown and
  // reported its button: wait up to a second, then Chromium places it.
  assert.match(wrapper, /kDownloadsAnchorTries = 20;/);
  assert.match(wrapper, /base::Milliseconds\(50\)/);
  assert.match(wrapper, /if \(tries_left == 0\) \{\n\s+inner_->GetBubbleAnchorAsync\(kActionShowDownloads, std::move\(callback\)\);/);
  // The callback always runs, even if the window's toolbar went away.
  assert.match(wrapper, /if \(!self\) \{\n\s+std::move\(callback\)\.Run\(base::unexpected\(GetAnchorFailureReason::kAnchorNotFound\)\);/);
  assert.match(wrapper, /base::WeakPtrFactory<IslandPinnedActions> weak_factory_\{this\};\n\};/);
  // The hidden toolbar's button stays Chromium's: its icon and screen-reader
  // alerts keep working.
  assert.match(wrapper, /DownloadButton\* GetDownloadButton\(\) override \{ return inner_->GetDownloadButton\(\); \}/);
  assert.match(ui, /PinnedToolbarActions\* GetPinnedToolbarActions\(\) override \{\s+auto\* toolbar = LiveToolbar\(\);\s+auto\* inner = toolbar \? toolbar->GetPinnedToolbarActions\(\) : nullptr;/);
});

test('the Island releases pinned actions before the toolbar deletes its children', () => {
  const provider = ui.split('class IslandToolbarProvider final')[1].split('\n};')[0];
  assert.match(provider, /toolbar_observation_\.Observe\(toolbar\);/);
  // The container's own deletion drops only the wrapper; the toolbar's also
  // stops forwarding.
  assert.match(provider, /void OnViewHierarchyWillBeDeleted\(views::View\* view\) override \{\s+const bool container = view == pinned_container_;\s+ReleasePinned\(\);\s+if \(!container\) deleting_ = true;\s+\}/);
  assert.match(provider, /void OnViewIsDeleting\(views::View\* view\) override \{\s+const bool container = view == pinned_container_;\s+ReleasePinned\(\);\s+if \(container\) return;\s+delegate_ = nullptr;\s+toolbar_observation_\.Reset\(\);/);
  assert.match(provider, /return deleting_ \? nullptr : delegate_\.get\(\);/);
  assert.doesNotMatch(provider, /delegate_->|GetAppMenuControl\(\)->/);
  assert.match(provider, /return toolbar \? toolbar->GetAppMenuControl\(\) : nullptr;/);
  assert.match(ui, /raw_ptr<PinnedToolbarActions> inner_;/);
});

test('patch 0145 skips the start animation while the toolbar is hidden', () => {
  assert.ok(lane.patches.includes('patches/0145-blanc-download-started-animation.patch'));
  assert.match(patch, /\+\+\+ b\/chrome\/browser\/ui\/views\/download\/bubble\/download_toolbar_ui_controller\.cc/);
  assert.match(patch, /^-  if \(auto\* button = GetDownloadsButton\(browser_view_\)\) \{\n(?:\+  \/\/.*\n)+\+  auto\* button = GetDownloadsButton\(browser_view_\);\n\+  if \(button && browser_view_->IsToolbarVisible\(\)\) \{$/m);
  assert.equal((patch.match(/^@@/gm) || []).length, 1);
});

// The night of December 15, 2026 stopped on every platform at quit: the
// toolbar frees Chromium's pinned-actions container before it tells its
// observers it is going, so a wrapper dropped only then still held a pointer
// to freed memory. The provider watches the container itself and drops the
// wrapper as the container starts to go.
test('the downloads wrapper goes before the container it points at', () => {
  const provider = ui.slice(ui.indexOf('class IslandToolbarProvider final'), ui.indexOf('class IslandToolbarProvider final') + 9000);
  assert.match(provider, /pinned_observation_\{this\};/);
  assert.match(provider, /auto\* container = inner->GetContainerView\(\);\n\s+if \(!container\) return inner;/);
  assert.match(provider, /pinned_observation_\.Observe\(container\);/);
  assert.match(provider, /void ReleasePinned\(\) \{\s+pinned_\.reset\(\);\s+pinned_observation_\.Reset\(\);\s+pinned_container_ = nullptr;\s+\}/);
});
