import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const patch = read('patches/0159-blanc-performance-modes.patch');
const added = file => patch.split('+++ b/chrome/browser/resources/settings/performance_page/' + file + '\n')[1]
    .split('diff --git')[0].split('\n').filter(l => l.startsWith('+')).map(l => l.slice(1)).join('\n');
const model = await import('data:text/javascript;base64,' +
    Buffer.from(stripTypeScriptTypes(added('blanc_modes.ts'))).toString('base64'));
const {describe, readSaved, presets, names, keys} = model;

test('Conserve and Chill differ only in the compositor limit', () => {
  assert.deepEqual(names, ['Conserve', 'Chill', 'Comfortable', 'Cook']);
  assert.deepEqual(presets[0], {power: 2, cap: true, delay: '30m', preload: 2});
  assert.deepEqual(presets[1], {...presets[0], cap: false});
  assert.deepEqual(presets[2], {power: 1, cap: false, delay: '1h', preload: 0});
  assert.deepEqual(presets[3], {power: 0, cap: false, delay: '6h', preload: 0});
  for (const [base, preset] of presets.entries()) {
    assert.deepEqual(describe(preset, null), {base, index: base, custom: false});
  }
});

test('Custom follows the exact saved mix, including the original base stop', () => {
  const tuned = {...presets[1], delay: '6h'};
  const saved = readSaved(JSON.stringify({base: 1, ...tuned}));
  assert.deepEqual(describe(tuned, saved), {base: 1, index: -1, custom: true});
  assert.deepEqual(describe(presets[3], saved), {base: 3, index: 3, custom: false});
  assert.deepEqual(describe(tuned, null), {base: 1, index: -1, custom: false});
  assert.equal(describe({...tuned, power: 0}, saved).custom, false);
  assert.equal(describe({...presets[2], preload: 1}, saved).index, 2);
  assert.equal(describe({...presets[2], preload: 3}, saved).index, -1);
  assert.equal(describe({...presets[2], cap: true}, null).index, -1);
});

test('a malformed saved setup cannot select a stop or supply arbitrary pref values', () => {
  for (const raw of ['', 'null', '{', '1', '[]', '{}', 'x'.repeat(257)]) {
    assert.equal(readSaved(raw), null);
  }
  for (const overrides of [{base: -1}, {base: 4}, {base: 1.2}, {power: '0'},
    {cap: 1}, {delay: 'never'}, {preload: 4}]) {
    assert.equal(readSaved(JSON.stringify({...presets[0], base: 0, ...overrides})), null);
  }
});

test('Mac defaults to Comfortable and leaves other saver delegates alone', () => {
  assert.ok(patch.includes('RegisterBooleanPref("' + keys.cap + '", false)'));
  for (const preload of [0, 1]) {
    const result = describe({power: 1, cap: false, delay: '1h', preload}, null);
    assert.equal(names[result.index], 'Comfortable');
  }
  assert.match(patch, /registrar_\.Add\(kLimit, sync\)/);
  assert.match(patch, /IsManagedPreference\(prefs::kBatterySaverModeState\)/);
  assert.match(patch, /limited_ == should_limit/);
  assert.doesNotMatch(patch, /^\+.*(?:ToggleFreezing|SetBatterySaverMode|AlignWakeUps|setInterval)/m);
  const strings = JSON.parse(read('blanc/settings-strings.json')).performance;
  for (const lang of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    assert.match(strings.blancModeRate[lang], /ProMotion .*120 Hz/);
    assert.match(strings.blancModeLimit[lang], /30/);
  }
  assert.equal(added('blanc_riders.ts').match(/data:image\/webp;base64,/g).length, 5);
});
