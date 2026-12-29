// The stable Linux menu entry and store text (chromium/blanc/branding/linux/stable/).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const chromium = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.dirname(chromium);
const read = (p) => fs.readFileSync(path.join(chromium, 'blanc/branding/linux/stable', p), 'utf8');
const desktop = read('desktop.template');
const metainfo = read('metainfo.xml.template');
const messages = (lang) => JSON.parse(fs.readFileSync(path.join(repo, 'copy/messages', `${lang}.json`), 'utf8'));
const LOCALES = {de: 'de', es: 'es', fr: 'fr', it: 'it', pt_BR: 'pt-BR'};

// Each [Desktop Action …] group (and the main entry) as a key → value map.
function groups(text) {
  const out = {};
  let current;
  for (const line of text.split('\n')) {
    const header = line.match(/^\[(.+)\]$/);
    if (header) { current = out[header[1]] = {}; continue; }
    const pair = line.match(/^([A-Za-z]+(?:\[[A-Za-z_]+\])?)=(.*)$/);
    if (pair && current) current[pair[1]] = pair[2];
  }
  return out;
}

test('the menu actions use Blanc’s own words in every interface language', () => {
  const g = groups(desktop);
  assert.equal(g['Desktop Entry'].Actions, 'new-window;new-private-window;');
  const actions = {'new-window': 'menu.newWindow', 'new-private-window': 'menu.newPrivateWindow'};
  for (const [action, key] of Object.entries(actions)) {
    const entry = g[`Desktop Action ${action}`];
    assert.equal(entry.Name, messages('en')[key].message ?? messages('en')[key]);
    for (const [desktopLocale, lang] of Object.entries(LOCALES)) {
      const m = messages(lang)[key];
      assert.equal(entry[`Name[${desktopLocale}]`], m.message ?? m, `${action} in ${lang}`);
    }
  }
  assert.equal(g['Desktop Action new-private-window'].Exec, '@@desktop_exec --incognito');
});

test('the main entry is translated into every interface language', () => {
  const entry = groups(desktop)['Desktop Entry'];
  for (const field of ['GenericName', 'Comment', 'Keywords'])
    for (const locale of Object.keys(LOCALES)) assert.ok(entry[`${field}[${locale}]`], `${field}[${locale}]`);
  assert.equal(entry.Name, 'Blanc');
  assert.equal(entry.Categories, 'Network;WebBrowser;');
});

test('no Chromium or Google wording reaches the menu or the store', () => {
  // Exec keeps Chromium's --incognito switch; only the words people read count.
  const shown = desktop.split('\n').filter(l => !l.startsWith('Exec=')).join('\n') + metainfo;
  assert.doesNotMatch(shown, /incognito|Access the Internet|Chromium Web Browser|Chromium Authors|Google/i);
});

test('the store text makes no claim 2.0 can’t back', () => {
  const text = metainfo.replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /protected|Widevine|Netflix|Spotify|DRM|\bSync\b|fingerprint|\bAI\b|agent|automatic(ally)? update|every (ad|tracker)|all (ads|trackers)/i);
  assert.match(text, /built on Chromium/);
  assert.match(text, /EasyList and EasyPrivacy/);
});

test('the store listing is complete', () => {
  const summary = metainfo.match(/<summary>(.*?)<\/summary>/)[1];
  assert.ok(!summary.endsWith('.'), 'a summary has no closing period');
  assert.match(metainfo, /<launchable type="desktop-id">@@PACKAGE\.desktop<\/launchable>/);
  assert.match(metainfo, /<content_rating type="oars-1\.1"\/>/);
  for (const type of ['homepage', 'help', 'bugtracker', 'vcs-browser']) assert.match(metainfo, new RegExp(`<url type="${type}">https://`));
  const shots = [...metainfo.matchAll(/<screenshot( type="default")?>\s*<caption>([^<]+)<\/caption>\s*<image>(https:\/\/blanc\.day\/linux\/screenshots\/[a-z-]+\.png)<\/image>/g)];
  assert.equal(shots.length, 4);
  assert.equal(shots.filter(s => s[1]).length, 1, 'exactly one default screenshot');
});
