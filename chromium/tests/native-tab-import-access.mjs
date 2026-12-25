// Bring Your Tabs, sources Blanc may not read: a browser whose folder the
// system refuses is listed with shipping's advice (browser-data-import.js
// discover's `unavailable`), and Arc's own folder refused is said so
// (arc-import-source.js detectArcSidebar's `permission`), neither hidden as
// if nothing were installed. The folders are this test's own, under the
// fixture's stand-in home; nothing outside it is read or changed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {importSheet} from './adapters/import.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tab-import-access-'));
const here=path.dirname(fileURLToPath(import.meta.url));
const messages=JSON.parse(fs.readFileSync(path.join(here,'../../copy/messages/en.json'),'utf8'));
const mac=process.platform==='darwin';
// first_run.inc kBrowsers, under the stand-in home.
const roots=mac?{chrome:['Library','Application Support','Google','Chrome'],edge:['Library','Application Support','Microsoft Edge'],brave:['Library','Application Support','BraveSoftware','Brave-Browser']}
 :{chrome:['.config','google-chrome'],edge:['.config','microsoft-edge'],brave:['.config','BraveSoftware','Brave-Browser']};
const locked=[];
const lock=dir=>{fs.chmodSync(dir,0o000);locked.push(dir);};
const page=body=>importSheet(w,`async()=>{${body}}`);
try{
 // Folder modes mean nothing on Windows or to root: there is nothing to refuse.
 if(process.platform==='win32'||process.getuid?.()===0)throw Object.assign(Error('folder modes cannot refuse this user'),{code:'BLANC_ENVIRONMENT_STOP'});
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const home=f.browserHome,at=parts=>path.join(home,...parts);
 // Edge can be read and has one profile; Chrome's folder can't be listed;
 // Brave's can't even be looked at; nothing else is installed.
 fs.mkdirSync(path.join(at(roots.edge),'Default','Sessions'),{recursive:true});
 fs.mkdirSync(path.join(at(roots.chrome),'Default','Sessions'),{recursive:true});lock(at(roots.chrome));
 fs.mkdirSync(at(roots.brave),{recursive:true});lock(path.dirname(at(roots.brave)));
 if(mac){
  const arc=at(['Library','Application Support','Arc']);fs.mkdirSync(arc,{recursive:true});
  fs.writeFileSync(path.join(arc,'StorableSidebar.json'),'{}');lock(arc);
 }
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page('return document.readyState==="complete"&&!!window.bowserPages?.tabImport;'),Boolean,'the Bring Your Tabs sheet',10000);

 // 1. What the page is told.
 const listed=await page('return window.bowserPages.tabImport.sources();');
 assert.deepEqual(listed.sources.map(s=>s.browser),['Microsoft Edge'],'expected only the readable browser offered');
 const blocked=[...listed.unavailable].sort((a,b)=>a.browserId.localeCompare(b.browserId));
 assert.deepEqual(blocked.map(b=>[b.browserId,b.browser,b.label,b.reason]),[['brave','Brave','Brave','permission'],['chrome','Google Chrome','Google Chrome','permission']]);
 for(const b of blocked)assert.equal(b.guidance,messages['import.permissionGuidance'].message,'expected shipping\'s advice');
 assert.ok(!JSON.stringify(listed).includes(home),'expected no path in the reply');
 result.checks.push('a browser folder that cannot be listed and one that cannot be looked at are both reported with shipping\'s advice, beside the readable browser');

 // 2. What a person reads: the card says access is needed, and choosing it shows the advice.
 const cards=await w.waitFor(()=>page(`return [...document.querySelectorAll('.tab-import-browser-btn')].map(c=>({name:c.querySelector('.tab-import-browser-name').textContent,note:c.querySelector('.tab-import-browser-count').textContent,unavailable:c.classList.contains('unavailable')}));`),
  c=>c&&c.length===3,'three browser cards',8000);
 const card=name=>cards.find(c=>c.name===name);
 assert.equal(card('Google Chrome').unavailable,true);assert.equal(card('Google Chrome').note,messages['tabImport.source.permissionNeeded'].message);
 assert.equal(card('Brave').unavailable,true);assert.equal(card('Microsoft Edge').unavailable,false);
 await page(`[...document.querySelectorAll('.tab-import-browser-btn')].find(c=>c.querySelector('.tab-import-browser-name').textContent==='Google Chrome').click();return true;`);
 const hint=await w.waitFor(()=>page(`return document.querySelector('.tab-import-source-unavailable-hint')?.textContent??null;`),Boolean,'the advice for Chrome',5000);
 assert.equal(hint,messages['import.permissionGuidance'].message);
 result.checks.push('the unreadable browser\'s card says it needs access, and choosing it shows the advice');

 // 3. Arc's own folder refused (the Mac; elsewhere Arc has no place of its own).
 if(mac){
  assert.deepEqual(await page('return window.bowserPages.tabImport.arcDetect();'),{state:'permission'});
  const entry=await w.waitFor(()=>page(`const e=document.getElementById('arcImportEntry');return e&&!e.hidden?e.textContent:null;`),Boolean,'the Arc entry',8000);
  assert.ok(entry.includes(messages['arcImport.entry.permission'].message),'expected the Arc entry to say its folder cannot be opened: '+entry);
  assert.ok(!entry.includes(messages['arcImport.entry.read'].message),'expected no button to read a folder Blanc may not open');
  result.checks.push('Arc\'s folder refused is said so, with only Choose file offered');
 }
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 for(const dir of locked.reverse())try{fs.chmodSync(dir,0o700);}catch{}
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
