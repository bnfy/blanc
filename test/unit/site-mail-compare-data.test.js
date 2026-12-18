'use strict';

// The /mail/compare chart (site/src/pages/mail/compare.astro) and /mail's
// comparison preview render from site/src/data/mail-compare.json. These checks
// guard the schema, first-party source citations, candid Blancmail claims,
// one-word naming, and ledger synchronization.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..', '..');
const readText = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const readJson = (file) => JSON.parse(readText(file));

const data = readJson('site/src/data/mail-compare.json');
const ledger = readJson('docs/website-mail-compare-claims-2026-12-08.json');
const load = () => import(pathToFileURL(path.join(ROOT, 'site/src/lib/mail-compare.mjs')).href);

test('the Mail comparison chart has 8 columns and 12 rows across 4 topic groups', () => {
  assert.deepEqual(
    data.columns.map((c) => c.id),
    ['blancmail', 'proton', 'gmail', 'apple', 'mimestream', 'spark', 'hey', 'superhuman']
  );
  assert.deepEqual(
    data.groups.map((g) => g.label),
    ['The basics', 'Privacy & encryption', 'Addresses & domains', 'Organizing & everyday tools']
  );
  assert.deepEqual(
    data.groups.flatMap((g) => g.rows),
    data.rows.map((r) => r.id)
  );
  assert.equal(data.rows.length, 12);
  for (const row of data.rows) {
    assert.ok(row.label?.trim(), row.id);
    assert.deepEqual(Object.keys(row.cells), data.columns.map((c) => c.id), row.id);
    for (const cell of Object.values(row.cells)) {
      assert.ok(cell.text?.trim(), row.id);
    }
  }
});

// End-to-end encryption shipped in the iPhone beta (1.1) and webmail in
// December 2026; the cell names its scope and keeps the server caveat.
test('Blancmail cells stay candid: no AI by choice and a scoped end-to-end claim', () => {
  const ai = data.rows.find((r) => r.id === 'ai').cells.blancmail.text;
  assert.equal(ai, 'None, by choice.');
  const enc = data.rows.find((r) => r.id === 'encryption').cells.blancmail.text;
  assert.match(enc, /^End-to-end encryption between Blanc addresses/);
  assert.match(enc, /Other mail can be read by the server during delivery/);
  for (const row of data.rows) {
    assert.doesNotMatch(row.cells.blancmail.text, /Ask Blanc|Apple Intelligence/i, row.id);
  }
});

test('every non-Blancmail cell is backed by first-party sources or reads Not stated', () => {
  const sources = new Map(data.sources.map((s) => [s.id, s]));
  assert.equal(sources.size, data.sources.length, 'source IDs must be unique');
  const cited = new Set(data.rows.flatMap(row => Object.values(row.cells).flatMap(cell => cell.sources)));
  for (const source of data.sources) {
    assert.ok(cited.has(source.id), source.id);
    assert.ok(source.title?.trim(), source.id);
    assert.match(source.url, /^https:\/\//, source.id);
    assert.ok(source.publisher?.trim(), source.id);
    assert.ok(source.supports?.trim(), source.id);
    assert.equal(source.accessedAt, data.checked, source.id);
  }
  for (const column of data.columns.filter((c) => c.id !== 'blancmail')) {
    for (const row of data.rows) {
      const cell = row.cells[column.id];
      if (cell.text === data.notStated) {
        assert.equal(cell.short, undefined, column.id + "/" + row.id);
        assert.deepEqual(cell.sources, [], `${column.id}/${row.id}`);
        continue;
      }
      assert.ok(cell.sources.length > 0, `${column.id}/${row.id}: unsourced "${cell.text}"`);
      for (const id of cell.sources) {
        assert.equal(sources.get(id)?.column, column.id, `${column.id}/${row.id}: wrong source ${id}`);
      }
    }
  }
});

test('category filters keep Blancmail first and narrow cleanly to services or apps', async () => {
  const { columnsForFilter, competitorColumns } = await load();
  assert.equal(competitorColumns(data).length, 7);
  assert.deepEqual(
    columnsForFilter(data, 'services').map((c) => c.id),
    ['blancmail', 'proton', 'gmail', 'apple', 'hey']
  );
  assert.deepEqual(
    columnsForFilter(data, 'apps').map((c) => c.id),
    ['blancmail', 'apple', 'mimestream', 'spark', 'superhuman']
  );
  assert.equal(columnsForFilter(data, 'all').length, 8);
});

test('external sources match the dated claims ledger', () => {
  assert.equal(ledger.checked, data.checked);
  assert.equal(ledger.checkedBlancmail, data.checkedBlancmail);
  assert.deepEqual(
    ledger.externalSources.map((s) => [s.id, s.column, s.url, s.accessedAt]),
    data.sources.map((s) => [s.id, s.column, s.url, s.accessedAt])
  );
});

test('all new Blancmail feature and comparison files write Blancmail as one word', () => {
  for (const file of [
    'site/src/data/mail-compare.json',
    'site/src/data/mail-compare-summary.mjs',
    'site/src/pages/mail.astro',
    'site/src/pages/mail/compare.astro',
  ]) {
    assert.doesNotMatch(readText(file), /\bBlanc Mail\b/, `${file} must write Blancmail as one word`);
  }
});

// /mail's short comparison (owner, December 9, 2026) shortens cells of the
// full chart, so each of its rows names a chart row, each other service's
// cell rests on that row's sources, and "Not stated" stays not stated.
test('the short comparison on /mail follows the full chart', async () => {
  const { summaryColumns, summaryRows } = await import(pathToFileURL(path.join(ROOT, 'site/src/data/mail-compare-summary.mjs')).href);
  const columns = new Set(data.columns.map((c) => c.id));
  assert.equal(summaryColumns[0], 'blancmail');
  for (const id of summaryColumns) assert.ok(columns.has(id), id);
  for (const { row: rowId, label, cells } of summaryRows) {
    const row = data.rows.find((r) => r.id === rowId);
    assert.ok(row, `${label}: no chart row ${rowId}`);
    assert.deepEqual(Object.keys(cells), summaryColumns, label);
    for (const id of summaryColumns) {
      const full = row.cells[id];
      if (full.text === data.notStated) {
        assert.equal(cells[id], null, `${label}, ${id}: the chart says not stated`);
      } else {
        assert.ok(cells[id]?.trim(), `${label}, ${id}`);
        if (id !== 'blancmail') assert.ok(full.sources.length > 0, `${label}, ${id}: the chart cell has no source`);
      }
    }
  }
});
