const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

// The website lists slash commands from copy/slash-commands.json, which runs
// ahead of the public release. A command the latest public release does not
// ship is held back in unreleased-slash-commands.json, and leaves that list
// once a release ships it (docs/marketing-claims.md).
test('the website lists only the slash commands the latest public release ships', async () => {
  const [latest] = JSON.parse(read('site/src/data/releases.json'));
  const shipped = JSON.parse(execFileSync('git', ['show', `${latest.tag}:copy/slash-commands.json`], { cwd: ROOT, encoding: 'utf8' }));
  const released = new Set(shipped.commands.map(entry => entry.command));
  const catalog = JSON.parse(read('copy/slash-commands.json')).commands.map(entry => entry.command);
  const unreleased = Object.keys(JSON.parse(read('site/src/data/unreleased-slash-commands.json')).commands);

  for (const command of catalog) {
    assert.ok(released.has(command) || unreleased.includes(command),
      `${command} is not in ${latest.tag}: add it to site/src/data/unreleased-slash-commands.json until a release ships it`);
  }
  for (const command of unreleased) {
    assert.ok(!released.has(command), `${command} shipped in ${latest.tag}: remove it from site/src/data/unreleased-slash-commands.json`);
    assert.ok(catalog.includes(command), `${command} is no longer in copy/slash-commands.json`);
  }

  const { releasedSlashCommands } = await import(pathToFileURL(path.join(ROOT, 'site/src/lib/released-slash-commands.mjs')).href);
  assert.deepEqual(releasedSlashCommands.map(entry => entry.command), catalog.filter(command => released.has(command)));
  // The registry lost its text to the interface catalog in F44, and the site
  // went on reading it from the registry: every hint on the page was blank.
  for (const entry of releasedSlashCommands) {
    assert.ok(entry.hint?.trim(), `${entry.command} has no hint`);
    if (entry.doc) assert.ok(entry.doc.hint?.trim(), `${entry.doc.command} has no description`);
  }
  const legacy = read('site/src/components/guides/command-palette.astro');
  assert.match(legacy, /releasedSlashCommands/);
  assert.doesNotMatch(legacy, /copy\/slash-commands\.json/);
  const beta = read('site/src/pages/features/command-palette.astro');
  assert.match(beta, /blanc-2-shortcuts\.mjs/);
  assert.doesNotMatch(beta, /releasedSlashCommands|copy\/slash-commands\.json/);
});

const review = JSON.parse(read('docs/website-blanc-2-shortcuts-claims.json'));
const tagged = (tag, file) => execFileSync('git', ['show', tag + ':chromium/blanc/' + file],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
const actions = async () => (await import(pathToFileURL(path.join(ROOT, review.directory.source)).href))
  .sections.flatMap(section => section.rows);

test('Blanc 2 reference wording and qualifications match the release review', async () => {
  const rows = await actions();
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  assert.deepEqual(rows.map(row => [row.id, row.action, row.note, row.command || undefined]),
    review.directory.entries.map(entry => [entry.id, entry.exactWording, entry.note, entry.command]));
  for (const entry of review.directory.entries) {
    assert.ok(entry.evidenceGroups.length && entry.evidenceGroups.every(key => review.evidenceGroups[key]), entry.id);
  }
});

for (const [os, release] of Object.entries(review.releases)) {
  const tag = release.publicRelease;
  test('Blanc 2 shortcut combinations match the shipped bindings on ' + os, async () => {
    const mac = os === 'mac';
    const platform = os === 'windows' ? 'win' : os;
    const names = mac ? { ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' } : { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' };
    const bindings = JSON.parse(tagged(tag, 'shortcuts.json')).shortcuts;
    const expected = new Map();
    for (const { id, mods, display, answer, platform: target } of bindings) {
      if (platform !== target || answer === 'excluded') continue;
      const action = id === 'zoom-in-alternate' ? 'zoom-in' : id;
      const keys = mac ? Object.keys(names).filter(mod => mods.includes(mod)) : mods;
      if (!expected.has(action)) expected.set(action, []);
      expected.get(action).push([...keys.map(mod => names[mod]), display].join(' '));
    }
    // The shipped sheet presents nine numbered slots on one line.
    const prefix = mac ? '⌘ ' : 'Ctrl ';
    for (let n = 1; n <= 9; n++) {
      assert.deepEqual(expected.get('tab-' + n), [prefix + n]);
      expected.delete('tab-' + n);
    }
    expected.set('tab-1', [prefix + '1–9']);
    const contextual = ['submit', 'dismiss', 'background-link', 'select', 'range', 'extend', 'move'];
    const shown = new Map();
    for (const row of await actions()) {
      const keys = mac ? row.mac : row.other;
      if (keys && !contextual.includes(row.id)) shown.set(row.id, keys.split('|'));
    }
    assert.deepEqual(shown, expected);
  });

  test('Only working Island commands from the ' + os + ' Chromium build are listed', async () => {
    const overlay = tagged(tag, 'island/overlay.js');
    const host = tagged(tag, 'island/host.js');
    const native = tagged(tag, 'browser/ui/blanc_prototype_ui.cc');
    const menu = overlay.slice(overlay.indexOf('const COMMANDS = ['), overlay.indexOf('function sendNotice'));
    const commands = [...menu.matchAll(/cmd: '(\/[^']+)'/g)].map(match => match[1]);
    assert.match(host, /const ABSENT = new Set\(\['toggleDarkSiteOnActiveSite', 'fillLoginFromOnePassword'\]\)/);
    assert.match(menu, /openPage\('settings', 'patron'\)/);
    const settings = native.slice(native.indexOf('std::optional<GURL> SettingsSheetURL'), native.indexOf('void OpenFromSettingsSheet'));
    assert.match(settings, /"sync"/);
    assert.doesNotMatch(settings, /"patron"/);
    for (const command of Object.keys(review.exclusions)) assert.ok(commands.includes(command), command);
    const shown = (await actions()).filter(row => row.command).map(row => row.command.split(' ')[0]);
    assert.deepEqual([...new Set(shown)].sort(), commands.filter(cmd => !Object.hasOwn(review.exclusions, cmd)).sort());
  });
}
