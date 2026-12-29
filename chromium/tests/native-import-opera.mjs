// Bring Your Tabs and the Favorites import, from Opera. Opera 142 keeps a
// profile where Chromium does ("Default" under its own folder) and writes
// Chromium's session and bookmark files, with roots of its own in the
// bookmarks. This test seeds the files Opera 142 really wrote
// (tests/fixtures/opera-142, see its README) under the fixture's stand-in
// home, plus an install whose folder is its own one profile (as older
// versions of Opera kept it) and a folder with no profile at all, as a password manager's
// native-messaging manifest leaves behind.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {sessionBytes} from './lib/import-fixture.mjs';
import {runningBrowserMarker} from './lib/platform.mjs';
import {importSheet} from './adapters/import.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {tabPage} from './adapters/core.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-import-opera-'));
const page=body=>importSheet(w,`async()=>{${body}}`);
const real=name=>fileURLToPath(new URL('./fixtures/opera-142/'+name,import.meta.url));
// Where each Opera keeps its data: the ordinary install, one read as its own
// profile [folder, name shown, variant], and one that holds no profile; and
// the other browsers' ordinary folders, for their cards.
const mac='Library/Application Support/';
const ROOTS={
 darwin:{opera:mac+'com.operasoftware.Opera',own:[mac+'com.operasoftware.OperaGX','Opera GX','GX'],bare:mac+'com.operasoftware.OperaDeveloper',
  others:['Google/Chrome','Microsoft Edge','BraveSoftware/Brave-Browser','Chromium','Vivaldi'].map(folder=>mac+folder)},
 win32:{opera:'Opera Software/Opera Stable',own:['Opera Software/Opera GX Stable','Opera GX','GX'],bare:'Opera Software/Opera Developer',
  others:['Google/Chrome','Microsoft/Edge','BraveSoftware/Brave-Browser','Chromium','Vivaldi'].map(folder=>folder+'/User Data')},
 linux:{opera:'.config/opera',own:['.config/opera-beta','Opera Beta','Beta'],bare:'.config/opera-developer',
  others:['google-chrome','microsoft-edge','BraveSoftware/Brave-Browser','chromium','vivaldi'].map(folder=>'.config/'+folder)},
}[process.platform];
const marker=runningBrowserMarker();
const click=(selector,nameSelector,text)=>page(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.querySelector(${JSON.stringify(nameSelector)})?.textContent===${JSON.stringify(text)}).click();return true;`);
const tabsShown=what=>w.waitFor(()=>page(`return document.querySelector('[data-step-panel="tabs"]')?.hidden===false&&!document.getElementById('tabImportContinueToOrganize').disabled;`),Boolean,what,15000);
const titles=()=>page(`return [...document.querySelectorAll('#tabImportTabsList .title')].map(el=>el.textContent);`);
const backToSource=async()=>{await page(`document.getElementById('tabImportBackToSource').click();return true;`);
 await w.waitFor(()=>page(`return document.querySelector('[data-step-panel="source"]')?.hidden===false;`),Boolean,'the source step',8000);};
try{
 assert.ok(ROOTS,'no Opera folders listed for '+process.platform);
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const home=f.browserHome,at=folder=>path.join(home,...folder.split('/'));
 // Opera 142 as it is on disk: a "Default" profile under its folder.
 const opera=at(ROOTS.opera);
 fs.mkdirSync(path.join(opera,'Default','Sessions'),{recursive:true});
 fs.copyFileSync(real('Session_13442703904876827'),path.join(opera,'Default','Sessions','Session_13442703904876827'));
 fs.copyFileSync(real('Bookmarks'),path.join(opera,'Default','Bookmarks'));
 fs.writeFileSync(path.join(opera,'Local State'),JSON.stringify({profile:{info_cache:{Default:{name:''}}}}));
 // An install whose folder is its own profile: a finished older session and
 // a newer one cut short, as a running browser leaves it.
 const [ownFolder,ownName,ownVariant]=ROOTS.own,own=at(ownFolder);
 fs.mkdirSync(path.join(own,'Sessions'),{recursive:true});
 const ownRows=[{url:f.base+'/own-one',title:'Own profile one'},{url:f.base+'/own-two',title:'Own profile two'}];
 fs.writeFileSync(path.join(own,'Sessions','Session_100'),sessionBytes(ownRows));
 fs.writeFileSync(path.join(own,'Bookmarks'),JSON.stringify({version:1,roots:{bookmark_bar:{type:'folder',name:'Bookmarks bar',children:[{type:'url',name:'Own favorite',url:'https://own.example/'}]},other:{type:'folder',name:'Other',children:[]},synced:{type:'folder',name:'Mobile',children:[]}}}));
 // A folder with no profile in it.
 fs.mkdirSync(path.join(at(ROOTS.bare),'NativeMessagingHosts'),{recursive:true});
 // Every other browser, so each one's card is on the page.
 for(const folder of ROOTS.others)fs.mkdirSync(path.join(at(folder),'Default','Sessions'),{recursive:true});

 // 1. Bring Your Tabs lists both, under one Opera card whose logo, like every card's, is drawn.
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page('return document.readyState==="complete"&&!!window.bowserPages?.tabImport;'),Boolean,'the Bring Your Tabs sheet',10000);
 const listed=await page('return window.bowserPages.tabImport.sources();');
 const operas=listed.sources.filter(s=>s.browserId==='opera').map(s=>[s.browser,s.profile,s.variant??'']).sort();
 assert.deepEqual(operas,[['Opera','Default',''],[ownName,'Default',ownVariant]].sort(),JSON.stringify(listed.sources));
 assert.deepEqual(listed.unavailable,[],'expected the folder with no profile to be no trouble');
 const cards=await w.waitFor(()=>page(`return Promise.all([...document.querySelectorAll('.tab-import-browser-btn')].map(async card=>{
  const logo=card.querySelector('.tab-import-browser-logo');await logo.decode().catch(()=>{});
  return {name:card.querySelector('.tab-import-browser-name').textContent,file:logo.getAttribute('src'),width:logo.naturalWidth};}));`),
  list=>list.length>0,'the browser cards',10000);
 assert.deepEqual(cards.map(c=>c.name).sort(),['Brave','Chromium','Google Chrome','Microsoft Edge','Opera','Vivaldi'],JSON.stringify(cards));
 assert.deepEqual(cards.filter(c=>!(c.width>0)),[],'expected every browser card to draw its logo');
 result.checks.push('Bring Your Tabs offers Opera and '+ownName+' under one Opera card, and all six cards draw their logos: '+cards.map(c=>c.name+' '+c.width+'px').join(', '));

 // 2. Opera's card reads the session file Opera 142 wrote.
 await click('.tab-import-browser-btn','.tab-import-browser-name','Opera');
 const profiles=await w.waitFor(()=>page(`return [...document.querySelectorAll('.tab-import-source-name')].map(el=>el.textContent);`),names=>names.length===2,'Opera\'s installs',10000);
 const drawn=await page(`return Promise.all([...document.querySelectorAll('#tabImportProfileSection img')].map(async img=>{await img.decode().catch(()=>{});return [img.getAttribute('src'),img.naturalWidth>0];}));`);
 assert.deepEqual(drawn,[['import-chevron-right.svg',true],['import-chevron-right.svg',true]],'expected each profile row to draw its arrow');
 assert.equal(await page(`return document.getElementById('tabImportProfileTitle').textContent;`),'Choose a profile from Opera');
 assert.deepEqual([...profiles].sort(),['Default',`Default (${ownVariant})`].sort());
 await click('.tab-import-source-btn','.tab-import-source-name','Default');
 await tabsShown('Opera\'s tabs');
 const operaTabs=await titles();
 // Nine tabs were open in two windows; opera://bookmarks and Opera's start page are left out.
 assert.equal(operaTabs.length,7,JSON.stringify(operaTabs));
 const text=await page(`return document.querySelector('[data-step-panel="tabs"]').textContent;`);
 assert.ok(!/opera:|startpageshared/.test(text),'expected Opera\'s own pages left out');
 result.checks.push('choosing Opera reads the session Opera 142 wrote: its seven web tabs, without Opera\'s own two pages');
 await backToSource();

 // 3. The install that is its own profile is read from its folder.
 await click('.tab-import-source-btn','.tab-import-source-name',`Default (${ownVariant})`);
 await tabsShown(ownName+'\'s tabs');
 assert.deepEqual([...await titles()].sort(),ownRows.map(r=>r.title).sort());
 result.checks.push(ownName+', whose folder is its own profile, is read from that folder');
 await backToSource();

 // 4. Running, it is marked in that same folder: a session cut short asks for the browser to be quit.
 fs.writeFileSync(path.join(own,'Sessions','Session_200'),sessionBytes([...ownRows,{url:f.base+'/own-three',title:'Unfinished'}],{marker:false}));
 await click('.tab-import-source-btn','.tab-import-source-name',`Default (${ownVariant})`);
 const refused=await w.waitFor(()=>page(`const s=document.getElementById('tabImportStatus').textContent;return s&&!s.endsWith('…')?{status:s,gate:!document.getElementById('tabImportSourceRecovery').hidden}:null;`),Boolean,'the unfinished session to be refused',15000);
 assert.equal(refused.gate,false,'expected no quit prompt while nothing marks the browser as running: '+JSON.stringify(refused));
 let owner='synthetic-host-123';
 if(process.platform==='linux'){
  // A live singleton, as the import's Linux check needs: this browser's own.
  owner=fs.readlinkSync(path.join(f.profile,marker.name));
  fs.symlinkSync(fs.readlinkSync(path.join(f.profile,'SingletonSocket')),path.join(own,'SingletonSocket'));
 }
 if(marker.kind==='symlink')fs.symlinkSync(owner,path.join(own,marker.name));else fs.writeFileSync(path.join(own,marker.name),owner);
 await click('.tab-import-source-btn','.tab-import-source-name',`Default (${ownVariant})`);
 const gate=await w.waitFor(()=>page(`const e=document.getElementById('tabImportSourceRecovery');return e.hidden?null:e.textContent;`),Boolean,'the quit prompt',15000);
 assert.ok(gate.includes('Opera'),'expected the prompt to name Opera: '+gate);
 result.checks.push('a running '+ownName+' is recognized by the mark in its own folder: an unfinished session asks for Opera to be quit');
 await w.call('closeUtilitySurface').catch(()=>{});

 // 5. The Favorites import reads Opera's bookmark roots, and leaves its Trash and pinboards.
 const before=(await w.snapshot()).tabs.length;
 assert.equal(await w.native('previewPageCommand',['bookmarks']),true);
 const state=await w.waitForState(x=>x.tabs.length===before+1&&x.tabs.find(t=>t.id===x.activeTabId)?.url==='blanc://bookmarks/',{timeout:10000});
 await w.waitFor(()=>w.call('favoritesPageReady'),Boolean,'the Favorites tab to load',10000);
 const favorites=await tabPage(w,String(state.activeTabId));
 const offered=await favorites.evalExpression('window.bowserPages.bookmarks.browserSources()');
 assert.deepEqual(offered.sources.map(s=>s.label).filter(l=>l.startsWith('Opera')).sort(),['Opera',ownName].sort(),JSON.stringify(offered));
 const source=offered.sources.find(s=>s.label==='Opera');
 const imported=await favorites.evalExpression(`window.bowserPages.bookmarks.importBrowser(${JSON.stringify(source.id)})`);
 assert.equal(imported.error,undefined,JSON.stringify(imported));
 const saved=Object.fromEntries((await w.api('listFavorites')).map(item=>[item.url,item.folder??null]));
 assert.deepEqual(saved,{
  'https://bar.example/':'Bookmarks bar','https://folder.example/':'Reading','https://deeper.example/':'Deeper',
  'https://imported.example/':'Imported bookmarks','https://other.example/':'Other bookmarks',
  'https://unsorted.example/':'Unsorted bookmarks','https://speeddial.example/':'Speed Dials'},
  'expected Opera\'s bar, imported, other, unsorted and Speed Dial bookmarks, and neither its Trash nor its pinboard');
 result.checks.push('the Favorites import brings Opera\'s Bookmarks bar, Imported, Other and Unsorted bookmarks and its Speed Dials (filed under "Speed Dials", not the device\'s name), and leaves the Trash and the pinboard');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result='fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
