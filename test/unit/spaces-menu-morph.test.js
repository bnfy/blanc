'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { harness } = require('../support/workspace-ui-dom');
const TWO = { items: [
  { id: 'a', name: 'First', active: true, tabCount: 1, color: '#426c4c', symbol: 'briefcase' },
  { id: 'b', name: 'Second', active: false, tabCount: 4, color: '#974f2a', symbol: 'house' },
] };

// The menu is border-box with a 1px border: its box is its content and
// padding (scrollHeight) plus 2px. Its content grows with what is rendered.
function withBox(h) {
  const border = 2;
  const natural = () => 12 + 40 * h.list.children.length + border;
  Object.defineProperty(h.popup, 'scrollHeight', { get: () => natural() - border });
  Object.defineProperty(h.popup, 'offsetHeight', {
    get: () => (h.popup.classList.contains('morphing') ? parseFloat(h.popup.props['--ws-height']) : natural()),
  });
  return natural;
}

// Windows night 20261204-0400 (F41-named-workspaces:16): a morph that ended
// 2px short of the menu's box made the list overflow, so Windows showed a
// scrollbar for the length of the morph and every row's edit button moved
// 17px when it went. A click pressed on Edit then released on the row.
test('the menu morphs to its own full box, border included, so nothing overflows while it settles', () => {
  const h = harness({}, TWO);
  const natural = withBox(h);
  h.ui.open();
  h.ui.begin('new');
  assert.equal(h.popup.classList.contains('morphing'), true, 'the view change morphs');
  assert.equal(h.popup.props['--ws-height'], `${natural()}px`, 'the morph ends at the box height the menu settles at');
});

test('going back to the list morphs to the list\'s full box', () => {
  const h = harness({}, TWO);
  const natural = withBox(h);
  h.ui.open();
  h.ui.begin('new');
  h.ui.cancel();
  assert.equal(h.popup.props['--ws-height'], `${natural()}px`, 'back on the list, the morph ends at the list box');
});
