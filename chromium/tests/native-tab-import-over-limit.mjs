// Bring Your Tabs, a browser with more open tabs than one import holds (500,
// tab-import-session.js MAX_SESSION_CANDIDATES). Shipping's parser stops at
// the 501st and the page said "This profile has more than 500 open tabs.
// Nothing was changed.", so a person with 503 tabs could bring none. The
// fork reads the session whole and offers its first 500, the front window
// first, and says so above the list (owner, December 25, 2026).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {sessionBytes} from './lib/import-fixture.mjs';
import {importSheet} from './adapters/import.mjs';
import {chromeProfileRoot} from './lib/platform.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tab-import-over-limit-'));
const here=path.dirname(fileURLToPath(import.meta.url));
const own=JSON.parse(fs.readFileSync(path.join(here,'../blanc/fork-strings.json'),'utf8'));
const LIMIT=500,TOTAL=503;
const noteText=own['tabImport.tabs.overLimit'].en.replace('{total}',String(TOTAL)).replace('{limit}',String(LIMIT));
const page=body=>importSheet(w,`async()=>{${body}}`);
// A status ending in an ellipsis is the page still reading; any other is its answer.
const refused=state=>!!state.status&&!state.status.endsWith('…');
const choose=name=>page(`[...document.querySelectorAll('.tab-import-source-btn')].find(button=>button.querySelector('.tab-import-source-name')?.textContent===${JSON.stringify(name)}).click();`);
const listed=()=>page(`const list=document.getElementById('tabImportTabsList'),titles=[...list.querySelectorAll('.title')].map(el=>el.textContent);
 return {shown:document.querySelector('[data-step-panel="tabs"]')?.hidden===false,ready:!document.getElementById('tabImportContinueToOrganize').disabled,
  count:titles.length,first:titles[0],last:titles.at(-1),note:list.querySelector('.tab-import-over-limit-note')?.textContent??null,
  noteFirst:list.firstElementChild?.classList.contains('tab-import-over-limit-note')===true,
  badge:document.getElementById('tabImportSelectedCount').textContent,status:document.getElementById('tabImportStatus').textContent};`);
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 // The fixture's Chrome has two profiles: one over the limit across two windows, one exactly at it.
 const root=chromeProfileRoot(f.browserHome);
 const seed=(profile,rows)=>{const sessions=path.join(root,profile,'Sessions');fs.mkdirSync(sessions,{recursive:true});fs.writeFileSync(path.join(sessions,'Session_100'),sessionBytes(rows));};
 seed('Default',Array.from({length:TOTAL},(_,i)=>({url:f.base+'/over-'+(i+1),title:'Over '+(i+1),window:i<300?1:2})));
 seed('Profile 1',Array.from({length:LIMIT},(_,i)=>({url:f.base+'/exact-'+(i+1),title:'Exact '+(i+1)})));
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page('return document.readyState==="complete"&&!!window.bowserPages?.tabImport;'),Boolean,'the Bring Your Tabs sheet',10000);
 await w.waitFor(()=>page(`return document.querySelectorAll('.tab-import-source-btn').length;`),n=>n===2,'Chrome\'s two profiles',10000);

 // 1. 503 tabs: the first 500 are listed, in order, and the page says so first.
 await choose('Acceptance profile');
 const over=await w.waitFor(listed,state=>state.shown&&state.ready||refused(state),'the profile\'s tabs or a refusal',20000);
 assert.equal(over.status,'','expected the tabs, not a refusal: '+over.status);
 assert.equal(over.count,LIMIT);assert.equal(over.first,'Over 1');assert.equal(over.last,'Over '+LIMIT);
 assert.equal(over.note,noteText);assert.equal(over.noteFirst,true,'expected the note above the list');
 assert.ok(over.badge.includes(String(LIMIT)),'expected the count beside the buttons to say 500: '+over.badge);
 result.checks.push('a profile with '+TOTAL+' tabs lists its first '+LIMIT+' in order, with "'+noteText+'" above them');

 // 2. A few of them can be brought: the import still works end to end.
 await page(`document.getElementById('tabImportSelectNone').click();`);
 await w.waitFor(listed,state=>!state.ready,'nothing selected',10000);
 await page(`[...document.querySelectorAll('#tabImportTabsList .tab-import-row-check')].slice(0,3).forEach(box=>box.click());`);
 await w.waitFor(listed,state=>state.ready,'three tabs selected',10000);
 await page(`document.getElementById('tabImportContinueToOrganize').click();`);
 await w.waitFor(()=>page(`return document.querySelector('[data-step-panel="organize"]')?.hidden===false&&!document.getElementById('tabImportContinueToReview').disabled;`),Boolean,'the organize step',15000);
 await page(`document.getElementById('tabImportContinueToReview').click();`);
 await w.waitFor(()=>page(`return !document.getElementById('tabImportApplyBtn').disabled&&document.getElementById('tabImportApplyBtn').offsetParent!==null;`),Boolean,'the review step',15000);
 await page(`document.getElementById('tabImportApplyBtn').click();`).catch(()=>{});
 const brought=await w.waitForState(x=>x.tabs.filter(t=>/\/over-\d+$/.test(t.url)).length===3,{timeout:20000});
 assert.deepEqual(brought.tabs.filter(t=>/\/over-\d+$/.test(t.url)).map(t=>t.url.split('/').pop()).sort(),['over-1','over-2','over-3']);
 result.checks.push('three of the listed tabs are brought into the window, and only those');

 // 3. Exactly 500 tabs: all listed, and no note.
 await w.call('closeUtilitySurface').catch(()=>{});
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page(`return document.querySelectorAll('.tab-import-source-btn').length;`),n=>n===2,'Chrome\'s two profiles again',10000);
 await choose('Tab migration fixture');
 const exact=await w.waitFor(listed,state=>state.shown&&state.ready&&state.first==='Exact 1'||refused(state),'the second profile\'s tabs',20000);
 assert.equal(exact.status,'');assert.equal(exact.count,LIMIT);assert.equal(exact.last,'Exact '+LIMIT);assert.equal(exact.note,null,'expected no note at exactly '+LIMIT);
 result.checks.push('a profile with exactly '+LIMIT+' tabs lists them all with no note');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result='fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
