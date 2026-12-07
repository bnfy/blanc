'use strict';

// The Betas panel's "Last updated" line (site/src/scripts/beta-rows.js) counts
// calendar days in the viewer's own time zone from the moment a release was
// published. Counting UTC dates made every beta published on the afternoon of
// December 2, 2026 read "yesterday" in New York from 7 p.m. that evening.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..', '..');
let rows;
test.before(async () => {
  rows = await import(pathToFileURL(path.join(root, 'site/src/scripts/beta-rows.js')));
});

const NY = 'America/New_York';
const at = (iso) => new Date(iso);

test('a release published this evening is "today" after UTC midnight', () => {
  // 924: 6:23 p.m. in New York, viewed at 8 p.m. the same evening.
  assert.equal(rows.updatedText('2026-12-02T23:23:09Z', at('2026-12-03T01:00:00Z'), NY), 'today');
});

test('the same release is "yesterday" the next day', () => {
  assert.equal(rows.updatedText('2026-12-02T23:23:09Z', at('2026-12-03T15:00:00Z'), NY), 'yesterday');
});

test('the count follows the viewer\'s time zone', () => {
  // Tokyo is already on December 3 when 924 is published.
  assert.equal(rows.updatedText('2026-12-02T23:23:09Z', at('2026-12-03T01:00:00Z'), 'Asia/Tokyo'), 'today');
  assert.equal(rows.updatedText('2026-12-02T16:20:33Z', at('2026-12-03T01:00:00Z'), 'UTC'), 'yesterday');
});

test('a publish time ahead of the viewer\'s clock reads "today"', () => {
  assert.equal(rows.updatedText('2026-12-02T16:20:33Z', at('2026-12-02T16:00:00Z'), NY), 'today');
});

test('older releases count weeks and months as before', () => {
  assert.equal(rows.updatedText('2026-11-22T15:00:00Z', at('2026-12-02T15:00:00Z'), NY), 'last week');
  assert.equal(rows.updatedText('2026-09-30T15:00:00Z', at('2026-12-02T15:00:00Z'), NY), '2 months ago');
});

test('a day without a time still counts UTC days', () => {
  assert.equal(rows.updatedText('2026-12-02', at('2026-12-02T23:00:00Z'), NY), 'today');
  assert.equal(rows.updatedText('2026-12-02', at('2026-12-03T01:00:00Z'), NY), 'yesterday');
});

test('an unreadable value gives no line', () => {
  assert.equal(rows.updatedText('soon', at('2026-12-02T15:00:00Z'), NY), null);
  assert.equal(rows.updatedText('', at('2026-12-02T15:00:00Z'), NY), null);
});

// Windows and Linux website PRs are written by hand and must carry the exact
// publish time; the Mac file is written by chromium/release/daily/site-pr.mjs,
// whose older copies leave it out (the line then counts the UTC day).
for (const [file, required] of [['blanc-beta.json', false], ['blanc-beta-windows.json', true], ['blanc-beta-linux.json', true]]) {
  test(`${file}: publishedAt is the exact publish time on the published day`, () => {
    const data = require(path.join(root, 'site/src/data', file));
    if (data.publishedAt === undefined && !required) return;
    assert.match(data.publishedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.equal(data.publishedAt.slice(0, 10), data.published);
  });
}

test('the Download page gives each beta row its exact publish time when it has one', () => {
  const page = require('node:fs').readFileSync(path.join(root, 'site/src/pages/download.astro'), 'utf8');
  for (const name of ['beta', 'betaWin', 'betaLinux']) {
    assert.ok(page.includes(`datetime={${name}.publishedAt ?? ${name}.published}`), name);
  }
});
