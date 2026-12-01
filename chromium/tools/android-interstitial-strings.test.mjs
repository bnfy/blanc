// Patch 0130 and blanc/android/interstitial_strings/ (A6): Android's warning and
// error pages name Blanc, not Chrome or Chromium, in English and in every
// language whose Chromium translation could carry the name over.
// tools/android-interstitial-strings.py writes both; these tests check what it
// wrote without Chromium, recomputing grit's message ids here.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {patchedChromiumFile} from './android-patched-file.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'android/interstitial-strings.json'), 'utf8'));
const XTB_DIR = path.join(ROOT, 'blanc/android/interstitial_strings');
const PATCH = 'patches/android/0130-android-interstitial-wording.patch';
const BLANC_LANGUAGES = ['de', 'en-GB', 'es', 'es-419', 'fr', 'fr-CA', 'it', 'pt-BR', 'pt-PT'];
// Chrome or Chromium in any form a translation uses, or Google.
const OTHER_NAME = /Chrom|Хром|хром|क्रोम|クローム|크롬|כרום|كروم|کروم|ক্রোম|โครม|குரோம்|Google/;
// Translations that don't name the product and so carry over unchanged, each
// read by hand (Chromium 159.0.8154.18): a new entry fails until someone reads it.
const REVIEWED_WITHOUT_THE_NAME = {
  az: ['IDS_SSL_NONOVERRIDABLE_INVALID'],
  fr: ['IDS_ERRORPAGES_CANCEL_SAVE_PAGE_BUTTON'],
  ja: ['IDS_ABH_PROMPT_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH', 'IDS_ABH_PROMPT_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH',
    'IDS_ERRORPAGES_CANCEL_SAVE_PAGE_BUTTON', 'IDS_HTTPS_ONLY_MODE_FOR_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH',
    'IDS_HTTPS_ONLY_MODE_WITH_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH'],
  ru: ['IDS_ERRORPAGES_CANCEL_SAVE_PAGE_BUTTON', 'IDS_KNOWN_INTERCEPTION_BODY2'],
  sv: ['IDS_ERRORPAGES_CANCEL_SAVE_PAGE_BUTTON'],
  uz: ['IDS_KNOWN_INTERCEPTION_BODY2'],
};

const unescape = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// grit's presentable content: placeholders by name, entities unescaped, trimmed.
const presentable = body => unescape(body.replace(/<ph\s+name="([^"]+)"[^>]*?(?:\/>|>[\s\S]*?<\/ph>)/g, '$1')).trim();
// grit's tclib.GenerateMessageId with no meaning: the first 64 bits of the md5, high bit cleared.
const messageId = text => String(BigInt('0x' + crypto.createHash('md5').update(text, 'utf8').digest('hex').slice(0, 16))
  & 0x7FFFFFFFFFFFFFFFn);
const placeholders = text => [...text.matchAll(/<ph name="([^"]+)"/g)].map(m => m[1]).sort();

const GRITDEPS = `${config.grd}.gritdeps`;
const patched = Object.fromEntries([config.grd, GRITDEPS, ...config.files].map(f => [f, patchedChromiumFile(f)]));
function occurrences(name) {
  const out = [];
  for (const f of config.files) {
    for (const m of patched[f].matchAll(new RegExp(`<message name="${name}"[^>]*>([\\s\\S]*?)</message>`, 'g'))) out.push(m[1]);
  }
  return out;
}
// Each configured message's Blanc variant: its English, placeholders and new id.
const messages = Object.fromEntries(config.messages.map(name => {
  const blanc = occurrences(name).filter(body => /Blanc/.test(body));
  assert.equal(blanc.length, 1, `${name} has one Blanc variant`);
  const english = presentable(blanc[0]);
  return [name, {english, id: messageId(english), placeholders: placeholders(blanc[0])}];
}));
const xtbs = Object.fromEntries(fs.readdirSync(XTB_DIR).map(file => {
  const lang = /^interstitial_strings_(.+)\.xtb$/.exec(file)[1];
  const text = fs.readFileSync(path.join(XTB_DIR, file), 'utf8');
  const translations = [...text.matchAll(/<translation id="(\d+)">([\s\S]*?)<\/translation>/g)].map(m => ({id: m[1], text: m[2]}));
  return [lang, {text, translations}];
}));

test('patch 0130 changes only the grd, its inputs list and the three .grdp files, and no later Android patch touches them', () => {
  const lane = JSON.parse(fs.readFileSync(path.join(ROOT, 'lanes/android.json'), 'utf8'));
  const at = lane.patches.indexOf(PATCH);
  assert.ok(at >= 0, `${PATCH} is in the Android lane`);
  const changed = patch => [...fs.readFileSync(path.join(ROOT, patch), 'utf8').matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]);
  const files = changed(PATCH).sort();
  assert.deepEqual(files, [config.grd, GRITDEPS, ...config.files].sort());
  for (const later of lane.patches.slice(at + 1)) {
    assert.deepEqual(changed(later).filter(file => files.includes(file)), [], `${later} leaves 0130's files alone`);
  }
});

test('each changed message names Blanc in English, and only in its Blanc variant', () => {
  for (const [name, {english}] of Object.entries(messages)) {
    assert.doesNotMatch(english, /Chrom/, name);
    for (const body of occurrences(name).filter(b => !/Blanc/.test(b))) assert.match(body, /Chrom/, `${name}: another platform's or Google Chrome's variant, unchanged`);
  }
  for (const name of Object.keys(config.notChanged)) {
    for (const body of occurrences(name)) assert.doesNotMatch(body, /Blanc/, `${name} stays as Chromium wrote it`);
  }
});

test('the ids are grit\'s for the new English (checked against the generator\'s own grit run)', () => {
  assert.equal(messageId('Blanc will let you know when this page is ready. <a>Cancel</a>'), '6852432703033655064');
  assert.equal(messages.IDS_MITM_SOFTWARE_HEADING.id, '4188578826354286045');
});

test('every translation file is listed in the grd once, for its own language', () => {
  const grd = patched[config.grd];
  for (const lang of Object.keys(xtbs)) {
    const line = `<file path="../blanc/android/interstitial_strings/interstitial_strings_${lang}.xtb" lang="${lang}" />`;
    assert.equal(grd.split(line).length - 1, 1, lang);
    assert.match(xtbs[lang].text, new RegExp(`<translationbundle lang="${lang}">`));
  }
  assert.equal((grd.match(/interstitial_strings_/g) || []).length, Object.keys(xtbs).length);
});

test('the grd\'s inputs list names every translation file, still sorted, as the build checks', () => {
  const inputs = patched[GRITDEPS].split('\n').filter(l => l && !l.startsWith('#'));
  assert.deepEqual(inputs, [...inputs].sort());
  const ours = inputs.filter(l => l.startsWith('blanc/'));
  assert.deepEqual(ours, Object.keys(xtbs).map(lang => `blanc/android/interstitial_strings/interstitial_strings_${lang}.xtb`).sort());
});

test('every translation is of a changed message, keeps its placeholders, and names no Chrome or Google', () => {
  const byId = Object.fromEntries(Object.entries(messages).map(([name, m]) => [m.id, {name, ...m}]));
  for (const [lang, {translations}] of Object.entries(xtbs)) {
    assert.ok(translations.length > 0, lang);
    for (const t of translations) {
      const message = byId[t.id];
      assert.ok(message, `${lang}: ${t.id} is a changed message`);
      assert.deepEqual(placeholders(t.text), message.placeholders, `${lang} ${message.name}`);
      assert.doesNotMatch(t.text, OTHER_NAME, `${lang} ${message.name}`);
    }
  }
});

test('Blanc\'s languages have every message, naming Blanc', () => {
  const ids = Object.values(messages).map(m => m.id).sort();
  for (const lang of BLANC_LANGUAGES) {
    assert.deepEqual(xtbs[lang].translations.map(t => t.id).sort(), ids, lang);
    const unnamed = xtbs[lang].translations.filter(t => !/Blanc/.test(t.text)).map(t => t.id);
    // France's French leaves the name out of the offline page's line, as Chromium's does.
    assert.deepEqual(unnamed, lang === 'fr' ? [messages.IDS_ERRORPAGES_CANCEL_SAVE_PAGE_BUTTON.id] : [], lang);
  }
});

test('every translation that doesn\'t name Blanc is one read by hand', () => {
  const nameOf = Object.fromEntries(Object.entries(messages).map(([name, m]) => [m.id, name]));
  const unnamed = {};
  for (const [lang, {translations}] of Object.entries(xtbs)) {
    const names = translations.filter(t => !/Blanc/.test(t.text)).map(t => nameOf[t.id]).sort();
    if (names.length) unnamed[lang] = names;
  }
  assert.deepEqual(unnamed, REVIEWED_WITHOUT_THE_NAME);
});
