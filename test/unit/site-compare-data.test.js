'use strict';

// Keep /compare tied to dated desktop beta builds and first-party sources.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const data = read('site/src/data/compare.json');
const releases = read('site/src/data/beta-releases.json');
const cells = (column) => data.rows.map((row) => row.cells[column]);

test('the beta chart covers browsing, tabs, devices and cost with live desktop alternatives', () => {
  assert.deepEqual(data.rows.map((row) => row.id),
    ['engine', 'extensions', 'blocking', 'streaming', 'ai', 'spaces', 'side-tabs', 'split', 'platforms', 'sync', 'status', 'cost', 'open-source']);
  assert.deepEqual(data.columns.map((column) => column.id), ['blanc', 'crest', 'helium', 'brave']);
  for (const row of data.rows) {
    assert.ok(row.label?.trim(), row.id);
    assert.deepEqual(Object.keys(row.cells), data.columns.map((column) => column.id), row.id);
    for (const cell of Object.values(row.cells)) assert.ok(cell.text?.trim(), row.id);
  }
});

test('the rows sit in four topic groups, each row once, in chart order', () => {
  assert.deepEqual(data.groups.map((group) => group.label), ['Everyday browsing', 'Managing tabs', 'Devices and sync', 'Availability and cost']);
  assert.deepEqual(data.groups.flatMap((group) => group.rows), data.rows.map((row) => row.id));
});

test('Blanc’s answer on AI reads as a choice', () => {
  assert.equal(data.rows.find((row) => row.id === 'ai').cells.blanc.text, 'None, by choice.');
});

test('every non-Blanc cell is sourced or reads Not stated', () => {
  const sources = new Map(data.sources.map((source) => [source.id, source]));
  for (const source of data.sources) {
    assert.match(source.url, /^https:\/\//, source.id);
    assert.ok(source.publisher?.trim(), source.id);
    assert.equal(source.accessedAt, data.sourcesChecked, source.id);
  }
  for (const column of data.columns.filter((entry) => entry.id !== 'blanc')) {
    for (const cell of cells(column.id)) {
      if (cell.text === data.notStated) {
        assert.deepEqual(cell.sources, [], `${column.id}: ${cell.text}`);
        continue;
      }
      assert.ok(cell.sources.length, `${column.id}: unsourced "${cell.text}"`);
      for (const id of cell.sources) assert.equal(sources.get(id)?.column, column.id, `${column.id}: ${id}`);
    }
  }
});

test('missing information is explicit and never treated as lack of a feature', () => {
  const absent = data.rows.flatMap(row => Object.entries(row.cells)
    .filter(([, cell]) => cell.text === data.notStated).map(([column]) => [row.id, column]));
  assert.deepEqual(absent, [['ai', 'helium']]);
});

test('the comparison names published builds and tracks desktop Chromium milestones', async () => {
  const { comparedBuilds } = await import('../../site/src/lib/compare.mjs');
  const builds = comparedBuilds(data.checkedAgainst);
  assert.deepEqual(Object.keys(data.checkedAgainst), ['mac', 'windows', 'linux']);
  for (const [platform, tag] of Object.entries(data.checkedAgainst)) {
    const checked = releases.find(release => release.tag === tag);
    assert.equal(checked?.platform, platform, tag);
    const build = builds.find(entry => entry.url === checked.url);
    assert.equal(build?.version, checked.version, tag);
    assert.equal(build.name.toLowerCase(), platform);
    assert.ok(checked.machineDate <= data.checked, tag);
    const suffix = platform === 'mac' ? '' : '-' + platform;
    const current = read('site/src/data/blanc-beta' + suffix + '.json');
    // Windows and Linux number their releases by Chromium version. Mac
    // also has a Blanc feature version. Allow maintenance builds on each.
    assert.equal(Number(current.chromium.split('.')[0]), data.chromium,
      'Re-check /compare against the new ' + platform + ' Chromium milestone');
    if (platform === 'mac') {
      const minor = version => version.split('.').slice(0, 2).join('.');
      assert.equal(minor(checked.version), minor(current.version), 'Re-check the new Blanc feature release');
    }
  }
});

test('the chart distinguishes shipped beta features from limitations and legacy sync', () => {
  const answer = id => data.rows.find(row => row.id === id).cells.blanc.text;
  assert.match(answer('engine'), new RegExp('Chromium ' + data.chromium));
  assert.match(answer('extensions'), /Install Chrome Web Store extensions.*Island/);
  assert.match(answer('blocking'), /known trackers by default/);
  assert.match(answer('spaces'), /Spaces.*pins.*Island/);
  assert.match(answer('sync'), /tested.*Blanc 1/);
  assert.match(answer('streaming'), /separate Blanc Player app.*Windows x64.*unavailable on Linux/);
  assert.match(answer('platforms'), /Apple silicon.*macOS 13.*Windows x64.*Debian.*Ubuntu.*Fedora/);
  assert.equal(data.columns[0].name, 'Blanc 2');
});

test('no Blanc cell names an unreleased feature', () => {
  for (const cell of cells('blanc')) assert.doesNotMatch(cell.text, /Mini Window|Quick Window/);
});
