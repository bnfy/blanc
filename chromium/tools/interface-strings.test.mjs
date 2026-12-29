// The Island's and the pages' strings.js must be shipping's catalogs at the recorded release.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {generate} from './interface-strings.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the interface and menu catalog ref resolves to its recorded commit', () => {
  const {ref, commit} = JSON.parse(fs.readFileSync(path.join(root, 'blanc/interface-strings.json'), 'utf8'));
  assert.equal(execFileSync('git', ['rev-parse', `${ref}^{commit}`], {cwd: root, encoding: 'utf8'}).trim(), commit);
});

test('the committed catalogs are the generated ones', () => {
  assert.equal(fs.readFileSync(path.join(root, 'blanc/island/strings.js'), 'utf8'), generate());
});

// Blanc's pages (Start Page and the sheets) use the same catalogs and the
// same language choice, keeping the fork's page status messages.
test('the pages\' catalogs are generated, pinned and keep their status messages', async () => {
  const {generatePages, pagesOutput} = await import('./interface-strings.mjs');
  const source = fs.readFileSync(pagesOutput, 'utf8');
  assert.equal(source, generatePages());
  const vm = await import('node:vm');
  const run = (languages, pin) => {
    const context = {navigator: {languages, language: languages[0]}, __blancUiLanguage: pin, Intl};
    context.self = context;
    vm.runInNewContext(source, context);
    return context.blancStrings;
  };
  assert.equal(run(['de-DE'], null).locale, 'de');
  const french = run(['en-US'], 'fr');
  assert.equal(french.locale, 'fr');
  assert.equal(french.messages['start.pins.unavailable'], 'Impossible d’actualiser les sites épinglés.');
  assert.equal(run(['en-US'], null).messages['settings.general.islandSize.label'], 'Island size');
});

// The fork's own messages are never English-only and never shadow shipping's.
test('fork strings come in every language and never replace a shipping message', async () => {
  const {withForkStrings, catalogs, LANGUAGES, forkStringsFile} = await import('./interface-strings.mjs');
  const own = JSON.parse(fs.readFileSync(forkStringsFile, 'utf8'));
  const merged = withForkStrings(catalogs());
  for (const key of Object.keys(own)) for (const language of LANGUAGES) assert.equal(merged[language].messages[key], own[key][language]);
  assert.throws(() => withForkStrings(catalogs(), {'protectedMedia.title': {en: 'x'}}), /has no de text/);
  assert.throws(() => withForkStrings(catalogs(), {'drm.title': Object.fromEntries(LANGUAGES.map(l => [l, 'x']))}), /already a shipping message/);
});

// The Blanc Player notice (design 2026-11-30-protected-video-player-handoff):
// the owner's English, every language, and the site in the Always button.
test('the Player notice strings carry six languages and {site}', async () => {
  const {forkStringsFile} = await import('./interface-strings.mjs');
  const own = JSON.parse(fs.readFileSync(forkStringsFile, 'utf8'));
  const languages = ['en', 'de', 'es', 'fr', 'it', 'pt-BR'];
  for (const key of ['title', 'body', 'open', 'always', 'get'].map(k => `protectedMedia.player.${k}`)) {
    for (const lang of languages) assert.ok(own[key]?.[lang], `${key} ${lang}`);
  }
  for (const lang of languages) assert.match(own['protectedMedia.player.always'][lang], /\{site\}/);
  assert.equal(own['protectedMedia.player.title'].en, "Blanc can't play this video");
  assert.equal(own['protectedMedia.player.body'].en, 'Protected video plays in Blanc Player, a small companion app.');
  // Where only sound was blocked, the same notice speaks of a song.
  assert.equal(own['protectedMedia.player.song.title'].en, "Blanc can't play this song");
  assert.equal(own['protectedMedia.player.song.body'].en, 'Protected music plays in Blanc Player, a small companion app.');
  for (const key of ['protectedMedia.title', 'protectedMedia.body', 'protectedMedia.player.title', 'protectedMedia.player.body', 'protectedMedia.player.privateBody']) {
    const song = own[key.replace(/([^.]+)$/, 'song.$1')];
    for (const lang of languages) {
      assert.ok(song?.[lang], `${key} for a song, ${lang}`);
      assert.doesNotMatch(song[lang], /vid[eéê]o/i);
    }
  }
  assert.equal(own['protectedMedia.player.always'].en, 'Always for {site}');
  assert.equal(own['protectedMedia.player.open'].en, 'Open in Blanc Player');
  assert.equal(own['protectedMedia.player.get'].en, 'Get Blanc Player');
});

test('the install notice uses the six approved labels in every catalog', async () => {
  const {withForkStrings, catalogs, LANGUAGES} = await import('./interface-strings.mjs');
  const merged = withForkStrings(catalogs());
  const labels = {
    'protectedMedia.player.install': 'Install Blanc Player',
    'protectedMedia.player.installing': 'Installing Blanc Player…',
    'protectedMedia.player.failed': "Blanc Player couldn't be installed.",
    'protectedMedia.player.retry': 'Try again',
    'protectedMedia.player.website': 'Get it from blanc.day',
    'common.cancel': 'Cancel'
  };
  for (const [key, english] of Object.entries(labels)) {
    assert.equal(merged.en.messages[key], english);
    for (const locale of LANGUAGES) assert.ok(merged[locale].messages[key], key + ' ' + locale);
  }
});
