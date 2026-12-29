'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { buildNetscapeBookmarks } = require('../../src/main/bookmark-export');
const { parseNetscapeBookmarks } = require('../../src/main/bookmark-import');
const { buildTree } = require('../../src/main/favorites-tree');

const NOW = 1_800_000_000_000;
const item = (id, url, title, folder, addedAt = 1_700_000_000_000) => ({ id, url, title, folder, addedAt });

test('what Blanc exports, Blanc imports: folders, order, names, dates', () => {
  const items = [
    item('1', 'https://example.com/?q=a&b=1', 'Tech & <Science> "daily"', 'Work › News', 1_600_000_123_000),
    item('2', 'https://example.org/', 'Résumé 日本語 &amp; more', 'Work'),
    item('3', 'https://example.net/', 'Top', null),
  ];
  const tree = buildTree(items, { folders: {} });
  const { html, count } = buildNetscapeBookmarks(tree);
  assert.equal(count, 3);
  const back = parseNetscapeBookmarks(html, { now: NOW })
    .map(({ url, title, folder, addedAt }) => ({ url, title, folder, addedAt }));
  assert.deepEqual(back, items.map(({ url, title, folder, addedAt }) => ({ url, title, folder, addedAt })));
});

test('empty folders are written, and an address that is not a web page is kept', () => {
  const tree = buildTree([item('1', 'file:///Users/me/a.html', '', null)], {
    folders: { later: { path: 'Later', at: 1 } },
  });
  const { html, count } = buildNetscapeBookmarks(tree);
  assert.equal(count, 1);
  assert.match(html, /<H3>Later<\/H3>/);
  assert.match(html, /HREF="file:\/\/\/Users\/me\/a\.html"[^>]*>file:\/\/\/Users\/me\/a\.html<\/A>/);
});

test('a name cannot break out of its entry', () => {
  const { html } = buildNetscapeBookmarks(buildTree([
    item('1', 'https://x.example/"><script>', '</A><script>\nalert(1)', 'A"</H3><b>'),
  ], { folders: {} }));
  assert.doesNotMatch(html, /<script|<b>/i);
  assert.match(html, /&lt;script&gt; alert\(1\)/);
});

test('a missing date is left out, and no Favorites counts zero', () => {
  assert.doesNotMatch(buildNetscapeBookmarks(buildTree([item('1', 'https://a.example/', 'A', null, NaN)], null)).html, /ADD_DATE/);
  assert.equal(buildNetscapeBookmarks(buildTree([], null)).count, 0);
});
