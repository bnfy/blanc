import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {islandFiles} from './assets.mjs';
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
