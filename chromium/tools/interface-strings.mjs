#!/usr/bin/env node
// The Island's interface catalogs (blanc/island/strings.js): shipping's six
// published catalogs at the release blanc/interface-strings.json records, in the
// fork's language chooser, over the prototype's frozen English baseline for
// keys no release carries.
//   node chromium/tools/interface-strings.mjs --write | --check
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'blanc/island/strings.js');
const {ref} = JSON.parse(fs.readFileSync(path.join(root, 'blanc/interface-strings.json'), 'utf8'));
export const LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'pt-BR'];

function decode(script) {
  const match = script.match(/\}\)\(typeof self !== 'undefined' \? self : this, (\{.*\})\);\s*$/s);
  if (!match) throw Error('interface catalog envelope changed');
  return JSON.parse(match[1]);
}
export function catalogs(tag = ref) {
  const catalog = {};
  for (const language of LANGUAGES) {
    const item = decode(execFileSync('git', ['show', `${tag}:src/renderer/pages/strings.${language}.js`],
      {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}));
    if (item.locale !== language || !item.messages || !item.fallback) throw Error(`invalid catalog: ${language}`);
    catalog[language] = item;
  }
  return catalog;
}
// The fork's own messages (blanc/fork-strings.json): surfaces shipping
// has no words for, each written in every language the fork offers, so none
// of them is English-only. A key shipping carries is shipping's to define.
export const forkStringsFile = path.join(root, 'blanc/fork-strings.json');
export function withForkStrings(catalog, own = JSON.parse(fs.readFileSync(forkStringsFile, 'utf8'))) {
  for (const [key, texts] of Object.entries(own)) {
    for (const language of LANGUAGES) {
      if (typeof texts[language] !== 'string' || !texts[language].trim()) throw Error(`fork string ${key} has no ${language} text`);
      if (key in catalog[language].messages) throw Error(`fork string ${key} is already a shipping message`);
      catalog[language].messages[key] = texts[language];
    }
    const extra = Object.keys(texts).filter(language => !LANGUAGES.includes(language));
    if (extra.length) throw Error(`fork string ${key} names unknown languages: ${extra.join(', ')}`);
  }
  return catalog;
}
// The frozen English baseline, taken from the committed file so the catalogs
// can move to a new release without it.
function baseline(script) {
  const match = /const fallback=\{\.\.\.(\{.*?\}),\.\.\.(\{.*?\}),\.\.\.catalog\[chosen\]\.fallback\};/s.exec(script);
  if (!match) throw Error('strings.js English baseline not found');
  return `${match[1]},...${match[2]}`;
}
export function generate(tag = ref, previous = fs.readFileSync(output, 'utf8'), favorites = favoritesPin(), menu = spacesMenuPin()) {
  const languages = JSON.stringify(LANGUAGES);
  return `// Published Blanc ${tag} interface catalogs${pinnedNote(favorites, menu)}; browser-language approximation.\n(function(root,catalog){'use strict';\n`+
    `const codes=${languages},primary=x=>x.toLowerCase().split('-')[0];\n`+
    `const preferred=Array.isArray(root.navigator?.languages)?root.navigator.languages:[root.navigator?.language];const pinned=codes.includes(root.__blancUiLanguage)?root.__blancUiLanguage:null;let chosen=pinned||'en';\n`+
    `if(!pinned)for(const value of preferred){if(typeof value!=='string'||value.length>128||!value.trim())continue;const wanted=value.replaceAll('_','-').toLowerCase();const match=codes.find(c=>c.toLowerCase()===wanted)||codes.find(c=>c===primary(wanted))||codes.find(c=>primary(c)===primary(wanted));if(match){chosen=match;break}}\n`+
    `const system=typeof root.navigator?.language==='string'&&root.navigator.language.length<=128?root.navigator.language:'';const region=/^[A-Za-z]{2,3}(?:[-_][A-Za-z]{4})?[-_]([A-Za-z]{2}|\\d{3})(?![A-Za-z0-9])/.exec(system)?.[1];const candidate=region?chosen.split('-')[0]+'-'+region.toUpperCase():chosen;let formatLocale;try{formatLocale=Intl.getCanonicalLocales(candidate)[0]||chosen}catch{formatLocale=chosen}\n`+
    `const fallback={...${baseline(previous)},...catalog[chosen].fallback};root.blancStrings={...catalog[chosen],formatLocale,fallback};})(typeof self!=='undefined'?self:this,${JSON.stringify(withForkStrings(withPinnedMessages(catalogs(tag), favorites, menu)))});\n`;
}

// The Blanc pages' catalogs (blanc/island/pages/strings.js): the same
// catalogs and chooser, so the Start Page, History, Favorites and Downloads
// follow Settings' interface language too, with the fork's own page status
// messages (kept from the committed file) over each language's messages.
export const pagesOutput = path.join(root, 'blanc/island/pages/strings.js');
// Favorites and Spaces supply their own messages to both catalogs. The
// Spaces scripts live in blanc/island/ and are edited there directly.
const spacesMenuPin = () => JSON.parse(fs.readFileSync(path.join(root, 'blanc/spaces-menu.json'), 'utf8'));
const favoritesRecord = path.join(root, 'blanc/favorites-page.json');
export const favoritesPin = () => fs.existsSync(favoritesRecord)
  ? JSON.parse(fs.readFileSync(favoritesRecord, 'utf8')).commit : null;
export function withPinnedMessages(catalog, favorites = favoritesPin(), menu = spacesMenuPin()) {
  // The fork offers only Allo and Roboto Flex in Customize.
  for (const {messages} of Object.values(catalog)) {
    for (const old of ['instrument', 'condensed', 'inter']) delete messages[`newtab.clock.font.${old}`];
    messages['newtab.clock.font.allo'] = 'Allo';
  }
  if (favorites) {
    const page = catalogs(favorites);
    for (const language of LANGUAGES)
      for (const [key, text] of Object.entries(page[language].messages))
        if (key.startsWith('favorites.')) catalog[language].messages[key] = text;
  }
  if (menu) {
    const pinned = catalogs(menu.commit);
    for (const language of LANGUAGES) for (const key of menu.messages) {
      const text = pinned[language].messages[key];
      if (typeof text !== 'string') throw Error(`Spaces menu message ${key} has no ${language} text at ${menu.commit}`);
      catalog[language].messages[key] = text;
    }
  }
  return catalog;
}
const pinnedNote = (favorites, menu) => (favorites ? `, the Favorites page's messages from ${favorites}` : '') +
  (menu ? `, the Spaces menu's messages from ${menu.commit}` : '');
function statusMessages(script) {
  const match = /\nconst status=(\{\n.*?\n\});\n/s.exec(script);
  if (!match) throw Error('pages/strings.js status messages not found');
  return match[1];
}
export function generatePages(tag = ref, previous = fs.readFileSync(pagesOutput, 'utf8'), pin = favoritesPin(), menu = spacesMenuPin()) {
  const languages = JSON.stringify(LANGUAGES);
  return `// Published Blanc ${tag} interface catalogs for Blanc's pages${pinnedNote(pin, menu)}, with the fork's page status messages.\n(function(root,catalog){'use strict';\n`+
    `const codes=${languages},primary=x=>x.toLowerCase().split('-')[0];\n`+
    `const preferred=Array.isArray(root.navigator?.languages)?root.navigator.languages:[root.navigator?.language];const pinned=codes.includes(root.__blancUiLanguage)?root.__blancUiLanguage:null;let chosen=pinned||'en';\n`+
    `if(!pinned)for(const value of preferred){if(typeof value!=='string'||value.length>128||!value.trim())continue;const wanted=value.replaceAll('_','-').toLowerCase();const match=codes.find(c=>c.toLowerCase()===wanted)||codes.find(c=>c===primary(wanted))||codes.find(c=>primary(c)===primary(wanted));if(match){chosen=match;break}}\n`+
    `const system=typeof root.navigator?.language==='string'&&root.navigator.language.length<=128?root.navigator.language:'';const region=/^[A-Za-z]{2,3}(?:[-_][A-Za-z]{4})?[-_]([A-Za-z]{2}|\\d{3})(?![A-Za-z0-9])/.exec(system)?.[1];const candidate=region?chosen.split('-')[0]+'-'+region.toUpperCase():chosen;let formatLocale;try{formatLocale=Intl.getCanonicalLocales(candidate)[0]||chosen}catch{formatLocale=chosen}\n`+
    `const status=${statusMessages(previous)};\n`+
    `root.blancStrings={...catalog[chosen],formatLocale,messages:{...catalog[chosen].messages,...status[chosen]}};\n`+
    `})(typeof self!=='undefined'?self:this,${JSON.stringify(withForkStrings(withPinnedMessages(catalogs(tag), pin, menu)))});\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outputs = [[output, generate()], [pagesOutput, generatePages()]];
  if (process.argv.includes('--write')) {
    for (const [file, text] of outputs) {
      fs.writeFileSync(file, text);
      console.log(`Wrote ${path.relative(root, file)} from ${ref}`);
    }
  } else if (process.argv.includes('--check')) {
    for (const [file, text] of outputs)
      if (fs.readFileSync(file, 'utf8') !== text) throw Error(`${path.relative(root, file)} differs from ${ref}; run --write`);
    console.log(`Interface catalogs match ${ref}`);
  } else {
    throw Error('Usage: interface-strings.mjs --write | --check');
  }
}
