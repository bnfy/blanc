import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {islandFiles,served} from './assets.mjs';
const spec=JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'../blanc/island-assets.json')));
test('canonical island assets reproduce the recorded manifest exactly',()=>{
 const {files,problems}=islandFiles(spec);
 assert.deepEqual(problems,[]);assert.equal(files.size,Object.keys(spec.manifest).length);
});
test('the manifest catches changed, missing and unlisted Island files',()=>{
 const manifest={...spec.manifest,'extra.js':'0'.repeat(64)};
 for(const file of ['host.js','pages/bangs.js','icons/search.svg'])manifest[file]='0'.repeat(64);
 delete manifest['pages/mahjong-icons.svg'];
 const {problems}=islandFiles({...spec,manifest});
 assert.deepEqual(problems.sort(),[
  'changed host.js','changed pages/bangs.js','changed icons/search.svg','missing extra.js',
  'unlisted pages/mahjong-icons.svg','served but unlisted pages/mahjong-icons.svg',
 ].sort());
});

test('shared artwork must match its source even with the correct manifest hash',()=>{
 const brandFiles={...spec.brandFiles,'pages/icon-sunrise.png':spec.brandFiles['pages/icon-sunrise-dark.png']};
 assert.deepEqual(islandFiles({...spec,brandFiles}).problems,['brand copy differs pages/icon-sunrise.png']);
});

test('desktop page favicons use Blanc 2 and retired marks stay out of the embedded bundle',()=>{
 const resources=served();
 for(const name of ['icons/blanc-2.svg','pages/kickturn-sun.svg'])assert.ok(resources.includes(name));
 for(const file of resources){
  assert.doesNotMatch(file,/(?:^|\/)(?:icon-sunrise|sunrise-(?:hero-|favicon-)?mark)\.png$/);
  if(/^pages\/.*\.html$/.test(file)&&file!=='pages/newtab.html'){
   const html=fs.readFileSync(new URL('../blanc/island/'+file,import.meta.url),'utf8');
   assert.match(html,/<link rel="icon" type="image\/svg\+xml" href="\.\.\/icons\/blanc-2\.svg"/,file);
  }
 }
});

test('--out assembles the checked files without Git',()=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-assets-out-')),out=path.join(parent,'assets');
 try{
  execFileSync(process.execPath,[fileURLToPath(new URL('./assets.mjs',import.meta.url)),'--out='+out],{env:{...process.env,PATH:parent}});
  const {files}=islandFiles();
  assert.equal(fs.readFileSync(path.join(out,'host.js')).equals(files.get('host.js')),true);
  assert.equal(fs.readdirSync(out,{recursive:true}).filter(p=>fs.statSync(path.join(out,p)).isFile()).length,files.size);
 }finally{fs.rmSync(parent,{recursive:true,force:true});}
});

test('the Island, host and pages share the full-axis workbench font and text rules', () => {
 const {files}=islandFiles();
 const css=files.get('pages/typography.css').toString();
 assert.deepEqual(files.get('pages/allo-variable-latin.woff2'),
   fs.readFileSync(new URL('../../docs/design-system/assets/Allo-Variable.woff2',import.meta.url)));
 assert.deepEqual([...files.keys()].filter(f=>f.endsWith('.woff2')).sort(),
   ['pages/allo-variable-latin.woff2','pages/jetbrains-mono-latin.woff2','pages/roboto-flex-clock.woff2']);
 for(const sheet of ['styles.css','host.css','pages/pages.css'])
   assert.match(files.get(sheet).toString(),/^@import "(?:pages\/)?typography\.css";/);
 assert.match(css,/font-weight: 100 900;/);
 assert.match(css,/font-variation-settings: "ROND" 50;/);
 assert.match(css,/font-variation-settings: "ROND" 10, "opsz" 14;/);
 assert.match(css,/button, input, select, textarea \{\s*font-family: inherit;\s*font-variation-settings: inherit;\s*font-feature-settings: inherit;/);
 assert.match(css,/kbd, time, output,[^{}]+\{\s*font-variant-numeric: tabular-nums;/);
 assert.match(css,/\.sync-pairing-code \{[^}]*"tnum" 1, "zero" 1/);
 for(const [file,bytes] of files) if(file.endsWith('.css')) {
   const text=bytes.toString().replace(/\/\*[\s\S]*?\*\//g,'');
   assert.doesNotMatch(text,/--text-width|font-stretch:\s*98%|Instrument Sans|Caveat|"Inter"/,file);
   for(const [,features] of text.matchAll(/font-feature-settings:\s*([^;]+);/g))
     if(features!=='inherit') assert.match(features,/"clig" 0, "calt" 0/,file);
 }
});

test('the served WebUI entry points share the generated palettes and the store overlay', () => {
 const {files}=islandFiles();
 const read=name=>files.get(name).toString();
 assert.deepEqual(files.get('pages/visual-themes.css'),
   fs.readFileSync(new URL('../../tokens/generated/visual-themes.css',import.meta.url)));
 for (const sheet of ['styles.css','host.css','pages/pages.css']) {
   assert.match(read(sheet),/^@import "(?:pages\/)?appearance\.css";/m);
   assert.doesNotMatch(read(sheet),/--(?:bg|ink|surface|accent|text):\s*#[0-9a-f]/i);
 }
 const css=read('pages/appearance.css');
 assert.match(css,/@import "visual-themes\.css" layer\(palette\);/);
 assert.match(css,/--panel-edge: var\(--private-edge, 1px solid var\(--raised-edge\)\);/);
 assert.match(css,/:root\[data-store-theme\] \{[^}]*--canvas: var\(--bg\);[^}]*--ink: var\(--text\);/);
 assert.match(read('styles.css'),/#islandPanel \{[^}]*background: var\(--surface-raised\);\s*border: var\(--panel-edge\);/);
 assert.match(read('styles.css'),/\.vertical-tabs-rail \{[^}]*background: var\(--canvas\);/);
 assert.match(read('extensions.css'),/#extensionsPanel \{[^}]*border: var\(--panel-edge\);[^}]*background: var\(--surface\);/);
 assert.ok(read('extensions.css').includes('width: min(880px, calc(100% - 32px))'));
 assert.ok(read('extensions.css').includes('@media (width < 760px)'));
 assert.match(read('host.html'), /id="extensionsPanel" role="dialog"[^]*role="tablist"[^]*role="combobox"[^]*role="listbox"[^]*id="extensionDetail" role="region"/);
 assert.doesNotMatch(read('host.html'), /id="(?:installedThemes|themeList)"/);
 assert.match(read('pages/mahjong.css'),/--mj-bg: var\(--canvas\);/);
 assert.equal(files.has('pages/pages-neutral.css'),false);
});
