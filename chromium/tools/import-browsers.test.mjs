// The browsers both imports read (first_run.inc's kBrowsers), against what
// the Bring Your Tabs page shows for them: a card, a name and a logo file
// the build serves. Until December 25, 2026 the page named five logo files
// the fork never shipped, so no card drew one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../blanc/'+p,import.meta.url),'utf8');
const source=read('browser/ui/first_run.inc');
const table=source.slice(source.indexOf('#if BUILDFLAG(IS_MAC)\nconstexpr BrowserInfo kBrowsers[]'),source.indexOf('// A test\'s stand-in for the home folder'));
const [macBlock,rest]=table.split('#elif BUILDFLAG(IS_WIN)');
const [winBlock,linuxBlock]=rest.split('#else');
const rows=block=>[...block.matchAll(/^\s*\{"([^"]+)", "([^"]+)", "([^"]+)"(?:, "([^"]*)")?(?:, (true|false))?(?:, (true|false))?\},$/gm)]
 .map(([,id,name,root,variant='',own='false',roaming='false'])=>({id,name,root,variant,own:own==='true',roaming:roaming==='true'}));
const platforms={mac:rows(macBlock),windows:rows(winBlock),linux:rows(linuxBlock)};
const page=read('island/pages/tab-import-open-tabs.js');
const literal=name=>{const m=page.match(new RegExp('const '+name+' = ([\\s\\S]*?);\\n'));assert.ok(m,name+' not found');return m[1];};
const meta=Object.fromEntries([...literal('BROWSER_META').matchAll(/(\w+): \{ name: '([^']+)', image: '([^']+)' \}/g)].map(([,id,name,image])=>[id,{name,image}]));
const order=JSON.parse(literal('BROWSER_ORDER').replace(/'/g,'"'));
const supported=JSON.parse(literal('SUPPORTED_BROWSER_NAMES').replace(/'/g,'"'));
test('every platform\'s table parses, and each lists Opera',()=>{
 for(const [platform,list] of Object.entries(platforms)){
  assert.ok(list.length>=13,platform+' rows: '+list.length);
  assert.ok(list.some(b=>b.id==='opera'&&b.name==='Opera'&&b.variant===''),platform+' has no ordinary Opera');
  assert.equal(new Set(list.map(b=>b.root)).size,list.length,platform+' names a folder twice');
  assert.equal(new Set(list.map(b=>b.name)).size,list.length,platform+' names a browser twice');
  // SourceId tells two installs of one family apart by the variant alone.
  assert.equal(new Set(list.map(b=>b.id+'|'+b.variant)).size,list.length,platform+' gives two installs of a family one id');
 }
});
test('on Linux every Opera package that exists is listed, where running each showed its data',()=>{
 // Opera ships no Beta Snap or Flatpak, and no Developer Flatpak (December 25, 2026).
 assert.deepEqual(Object.fromEntries(platforms.linux.filter(b=>b.id==='opera').map(b=>[b.name,b.root])),{
  'Opera':'.config/opera','Opera Beta':'.config/opera-beta','Opera Developer':'.config/opera-developer','Opera GX':'.config/opera-gx',
  'Opera (Flatpak)':'.var/app/com.opera.Opera/config/opera','Opera GX (Flatpak)':'.var/app/com.opera.opera-gx/config/opera-gx',
  'Opera (Snap)':'snap/opera/current/.config/opera','Opera Developer (Snap)':'snap/opera-developer/current/.config/opera-developer',
  'Opera GX (Snap)':'snap/opera-gx/current/.config/opera-gx'});
});
test('the other browsers\' Flatpaks and Snaps are listed where running each showed its data',()=>{
 // Every one on Flathub and the Snap Store on December 25, 2026, installed and run once.
 assert.deepEqual(Object.fromEntries(platforms.linux.filter(b=>b.id!=='opera'&&/Flatpak|Snap$/.test(b.variant)).map(b=>[b.name,b.root])),{
  'Google Chrome (Flatpak)':'.var/app/com.google.Chrome/config/google-chrome','Google Chrome Dev (Flatpak)':'.var/app/com.google.ChromeDev/config/google-chrome-unstable',
  'Microsoft Edge (Flatpak)':'.var/app/com.microsoft.Edge/config/microsoft-edge','Microsoft Edge Dev (Flatpak)':'.var/app/com.microsoft.EdgeDev/config/microsoft-edge-dev',
  'Brave (Flatpak)':'.var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser','Brave (Snap)':'snap/brave/current/.config/BraveSoftware/Brave-Browser',
  'Chromium (Flatpak)':'.var/app/org.chromium.Chromium/config/chromium','Chromium (Snap)':'snap/chromium/common/chromium',
  'Vivaldi (Flatpak)':'.var/app/com.vivaldi.Vivaldi/config/vivaldi','Vivaldi (Snap)':'snap/vivaldi/current/.config/vivaldi'});
});
test('every browser family has a card, a name and a logo the build serves',()=>{
 const families=new Map();
 for(const list of Object.values(platforms))for(const b of list)if(!b.variant)families.set(b.id,b.name);
 for(const list of Object.values(platforms))for(const b of list)assert.ok(families.has(b.id),b.name+' has no ordinary install of its family');
 assert.deepEqual([...families.keys()].sort(),Object.keys(meta).sort());
 assert.deepEqual([...order].sort(),Object.keys(meta).sort());
 assert.deepEqual([...supported].sort(),[...families.values()].sort());
 const served=fs.readFileSync(new URL('../blanc/island_resources/served.txt',import.meta.url),'utf8').split('\n');
 const manifest=JSON.parse(read('island-assets.json')).manifest;
 for(const [id,{name,image}] of Object.entries(meta)){
  assert.equal(name,families.get(id));
  const file=new URL('../blanc/island/pages/'+image,import.meta.url);
  assert.ok(fs.existsSync(file),image+' is not in the fork\'s pages');
  assert.deepEqual([...fs.readFileSync(file).subarray(0,8)],[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a],image+' is not a PNG');
  assert.ok(served.includes('pages/'+image),image+' is not served');
  assert.ok(manifest['pages/'+image],image+' is not in the asset manifest');
 }
});
test('every image the page names is one the build serves',()=>{
 const served=fs.readFileSync(new URL('../blanc/island_resources/served.txt',import.meta.url),'utf8').split('\n');
 const named=[...page.matchAll(/'([\w-]+\.(?:png|svg))'/g)].map(m=>m[1]);
 assert.ok(named.includes('import-chevron-right.svg'));
 for(const name of named)assert.ok(served.includes('pages/'+name),name+' is not served');
});
test('Opera alone may be read as its own profile, and on Windows from the roaming folder',()=>{
 for(const [platform,list] of Object.entries(platforms))for(const b of list){
  assert.equal(b.own,b.id==='opera',b.name+' on '+platform);
  assert.equal(b.roaming,b.id==='opera'&&platform==='windows',b.name+' on '+platform);
 }
 assert.match(source,/browser\.roaming && !StandInHome\(\)[\s\S]{0,200}DIR_ROAMING_APP_DATA/);
});
test('Opera\'s own bookmark roots are read, and its Trash and pinboards never are',()=>{
 const reader=source.slice(source.indexOf('std::string ReadFile('),source.indexOf('// The local file reads as it always has'));
 for(const key of ['bookmark_bar','other','synced','custom_root','userRoot','unsorted','speedDial','speed_dial_root_folder_guid'])
  assert.ok(reader.includes('"'+key+'"'),key+' is not read');
 for(const key of ['trash','pinboard','unsyncedPinboard'])assert.ok(!reader.includes('"'+key+'"'),key+' must not be read');
});
