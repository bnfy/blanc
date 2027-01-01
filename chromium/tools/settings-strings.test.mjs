// Blanc's chrome://settings strings must be shipping's, generated per language.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {generate, STRINGS, FORK_STRINGS, withWording} from './settings-strings.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the committed header is the generated one', () => {
  assert.equal(fs.readFileSync(path.join(root, 'blanc/common/settings_strings.h'), 'utf8'), generate());
});

test('the native profile label resolves in every language and Sync uses the setup heading', () => {
  const header = generate();
  const index = Number(header.match(/ForLocale\(locale\)\[(\d+)\]\.value/)[1]);
  const {profiles} = JSON.parse(fs.readFileSync(path.join(root, 'blanc/settings-strings.json'), 'utf8'));
  for (const [code, label] of Object.entries(profiles.blancDefaultProfileName)) {
    const table = header.split(`kStrings_${code.replace('-', '_')} = {{`)[1].split('}};')[0].trim().split('\n');
    assert.equal(table[index].trim(), `{"blancDefaultProfileName", u"${label}"},`, code);
  }
  assert.match(header, /"blancDefaultProfileName", u"Default profile"/);
  assert.match(header, /"blancSyncOffTitle", u"Set up Sync"/);
});

test('the Settings catalog ref resolves to its recorded commit', () => {
  const {ref, commit} = JSON.parse(fs.readFileSync(path.join(root, 'blanc/settings-strings.json'), 'utf8'));
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.equal(execFileSync('git', ['rev-parse', `${ref}^{commit}`], {cwd: root, encoding: 'utf8'}).trim(), commit);
});

test('every name the settings patch reads is generated', () => {
  const patch = ['0021-blanc-settings-controls', '0022-blanc-settings-lists', '0023-blanc-settings-remaining', '0024-blanc-call-audio', '0063-blanc-tab-archive', '0086-blanc-reuse-new-tab', '0118-windows-video-decoding', '0121-blanc-mini-window-links', '0126-blanc-player-sites-settings']
    .map(name => fs.readFileSync(path.join(root, `patches/${name}.patch`), 'utf8')).join('\n');
  const used = new Set([...patch.matchAll(/^\+.*?(?:\$i18n\{|getString\('|blancString\(\s*')(blanc[A-Za-z0-9]+)/gm)].map(m => m[1]));
  const names = new Set([...STRINGS, ...FORK_STRINGS].map(([name]) => name));
  for (const name of used) assert.ok(names.has(name), name);
  assert.ok(used.size >= 25);
});

// Sites that open in Blanc Player (design 2026-11-30-protected-video-player-handoff):
// the list's title and its Remove button's name, in every language.
test('the Blanc Player sites list has its strings in every language', () => {
  const header = fs.readFileSync(path.join(root, 'blanc/common/settings_strings.h'), 'utf8');
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt_BR']) {
    const block = header.split(`kStrings_${language} = {{`)[1]?.split('}};')[0] ?? '';
    assert.match(block, /\{"blancPlayerSitesTitle", u"[^"]+"\}/, language);
    assert.match(block, /\{"blancPlayerSitesRemove", u"[^"]*\{site\}[^"]*"\}/, language);
  }
  assert.match(header, /\{"blancPlayerSitesTitle", u"Sites that open in Blanc Player"\}/);
  assert.match(header, /\{"blancPlayerSitesRemove", u"Remove \{site\}"\}/);
});

test('Mac Energy Saver explains the ProMotion limit on the toggle, even when off', () => {
  const patch = fs.readFileSync(path.join(root, 'patches/0158-blanc-energy-saver-promotion.patch'), 'utf8');
  const added = patch.split('\n').filter(line => /^\+[^+]/.test(line)).map(line => line.slice(1)).join('\n');
  assert.match(added, /<if expr="is_macosx">\s*sub-label-with-link="\$i18n\{blancEnergySaverProMotion\} \$i18n\{batterySaverModeDescription\}"\s*<\/if>/);
  const header = generate();
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt_BR']) {
    const block = header.split(`kStrings_${language} = {{`)[1]?.split('}};')[0] ?? '';
    const message = block.match(/\{"blancEnergySaverProMotion", u"([^"]+)"\}/)?.[1];
    assert.ok(message?.includes('ProMotion') && message.includes('30'), language);
  }
  assert.match(header, /scrolling and animations to 30 fps on ProMotion displays/);
});

// An AddString with a literal is English in every language: the Sync page and
// the vertical tabs text size both were. Patches are read in lane order, so a
// later patch that removes such a line clears it.
test('no Blanc string in Settings is an English literal in settings_ui.cc', () => {
  const literals = new Map();
  for (const name of JSON.parse(fs.readFileSync(path.join(root, 'lanes/desktop.json'), 'utf8')).patches) {
    const patch = fs.readFileSync(path.join(root, name), 'utf8');
    for (const section of patch.split(/^diff --git /m).filter(s => /^\+\+\+ b\/chrome\/browser\/ui\/webui\/settings\/settings_ui\.cc$/m.test(s))) {
      for (const [, sign, key] of section.matchAll(/^([+-])\s*(?:html_source->)?AddString\(\s*"(blanc\w+)",\s*u?"/gm))
        literals.set(key, (literals.get(key) ?? 0) + (sign === '+' ? 1 : -1));
    }
  }
  assert.ok(literals.size >= 70, `read ${literals.size} names`);
  assert.deepEqual([...literals].filter(([, count]) => count !== 0), []);
  const header = generate();
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt_BR']) {
    const block = header.split(`kStrings_${language} = {{`)[1]?.split('}};')[0] ?? '';
    for (const name of ['blancVerticalTabsTextSize', 'blancVerticalTabsTextSizeHint'])
      assert.match(block, new RegExp(`\\{"${name}", u"[^"]+"\\}`), `${language} ${name}`);
  }
});

// Shipping's catalogs name one thing two ways on this page: Portuguese "ajustes" beside
// "configurações", and Italian « » beside “ ” around the sync's name.
test('the Sync page names settings and syncs one way in Portuguese, Italian and Spanish', () => {
  const header = fs.readFileSync(new URL('../blanc/common/settings_strings.h', import.meta.url), 'utf8');
  const sync = code => [...header.split(`kStrings_${code} = {{`)[1].split('}};')[0]
      .matchAll(/\{"(blancSync\w+)", u("(?:[^"\\\n]|\\.)*")\}/g)].map(m => [m[1], JSON.parse(m[2])]);
  // Blanc's own Settings is "Configurações" on the phone too.
  assert.deepEqual(sync('pt_BR').filter(([, text]) => /\bajustes\b/i.test(text)), []);
  // Spanish keeps "ajustes" for what syncs; its Settings page is "Configuración".
  assert.deepEqual(sync('es').filter(([, text]) => /Ajustes →/.test(text)), []);
  assert.deepEqual(sync('it').filter(([, text]) => /[«»]/.test(text)), []);
  assert.equal(new Map(sync('pt_BR')).get('blancSyncSwitchBody'),
      'Seus favoritos e configurações ficam neste dispositivo. Os outros dispositivos em “{name}” não são afetados.');
  assert.equal(new Map(sync('it')).get('blancSyncConnectedTo'),
      'Connesso a “{name}”. Download di preferiti e impostazioni in corso.');
});

test('a wording correction stops when the text it corrects has changed', () => {
  const rows = [{code: 'it', values: ['uno', 'due']}], names = ['a', 'b'];
  assert.deepEqual(withWording(rows, names, {it: {b: {from: 'due', to: 'tre'}}}), [{code: 'it', values: ['uno', 'tre']}]);
  assert.throws(() => withWording(rows, names, {it: {b: {from: 'altro', to: 'tre'}}}), /it: b no longer reads/);
  assert.throws(() => withWording(rows, names, {it: {c: {from: 'x', to: 'y'}}}), /it: no string c/);
  assert.throws(() => withWording(rows, names, {fr: {a: {from: 'uno', to: 'y'}}}), /no language fr/);
});

test('the button that adds a device has the name the sheet and other devices’ directions use', () => {
  const header = fs.readFileSync(new URL('../blanc/common/settings_strings.h', import.meta.url), 'utf8');
  const named = name => [...header.matchAll(new RegExp(`\\{"${name}", u("[^\\n]*")\\}`, 'g'))].map(m => JSON.parse(m[1]));
  assert.equal(named('blancSyncDevicesAdd')[0], 'Add another device');
  assert.deepEqual(named('blancSyncDevicesAdd'), named('blancSyncAddAnotherDevice'));
});
