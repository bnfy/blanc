// N20 and the first launch of the replacement build: while that launch's
// import can still restart Blanc, a blanc-import: link waits unclaimed (a
// claim works once), and it shows when the import's Settings sheet closes.
// A restart carries the link on the command line. A preview candidate stands
// in for the replacement (--blanc-test-replacement-import); a test launch
// never restarts by itself, so the real restart is
// windows-handoff-registration.mjs's. The relay is this test's own server.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {readSettings} from './adapters/commands.mjs';
import {makeHandoff} from './lib/handoff-fixture.mjs';
import {makeImportSource} from './lib/profile-import-fixture.mjs';
import {pause} from './lib/cdp.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[]},parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-handoff-first-'));
const strings=JSON.parse(fs.readFileSync(new URL('../blanc/fork-strings.json',import.meta.url)));
const text=key=>strings['settings.profileImport.'+key].en;
const replacement='--blanc-test-replacement-import',running='--blanc-test-import-running';
const {userData}=makeImportSource(parent,folder=>fs.unlinkSync(path.join(folder,'session.json')));
const source='--blanc-test-import-source='+userData,absent='--blanc-test-import-source='+path.join(parent,'absent');
const relay={records:new Map(),claims:[]};
let f,w;
async function close(){
 if(!f)return;const old=f;f=null;const exit=await old.close();
 const log=path.join(old.directory,'browser.log');if(fs.existsSync(log))fs.copyFileSync(log,path.join(out,path.basename(old.directory)+'.log'));
 assert.equal(exit?.code,0,'candidate exits cleanly');
}
async function launch(name,flags){
 await close();f=new NativeFixture();f.extraArgs=flags;w=createWorld(f);
 await f.launch(config,path.join(parent,name),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));
 f.server.removeAllListeners('request');
 f.server.on('request',(q,r)=>{
  const id=/^\/v1\/handoffs\/([A-Za-z0-9_-]+)\/claim$/.exec(q.url)?.[1],reply=id&&relay.records.get(id);
  if(!id){r.writeHead(200,{'content-type':'text/html'});r.end('<title>page</title>');return;}
  relay.claims.push(id);relay.records.delete(id);
  r.writeHead(reply?200:404,{'content-type':'application/json'});r.end(reply||'');
 });
}
const sheet=()=>f.host.eval(`(()=>{const frame=[...document.querySelectorAll('iframe')].find(f=>!f.hidden&&/pages\\/tab-handoff\\.html/.test(f.src));
 const d=frame?.contentDocument;if(!d||d.readyState!=='complete'||!d.getElementById('summary'))return null;
 const e=d.getElementById('error');
 return {error:e&&!e.hidden?e.textContent.trim():null,rows:d.getElementById('list').hidden?[]:[...d.querySelectorAll('.tab-handoff-row .title')].map(t=>t.textContent)};})()`);
const shown=(ok,what)=>w.waitFor(sheet,s=>s&&ok(s),what,15000);
const settingsOpen=async()=>(await w.native('settingsSheetState')).attached;
const row=key=>w.waitFor(()=>readSettings(w,(_,d)=>{const s=d.find('#blancImportStatus');return s?.getBoundingClientRect().height?s.textContent.trim():null;}),
 t=>t===text(key),'the import row: '+key,45000);
const closeSettings=()=>f.host.eval(`document.getElementById('settingsSheetClose').click()`);
function send(title){
 const h=makeHandoff({tabs:[{url:f.base+'/'+title,title,active:true}]});relay.records.set(h.id,h.reply);
 return w.native('queueTabHandoff',[h.link,f.base]).then(taken=>{assert.equal(taken,true);return h;});
}
const claims=h=>relay.claims.filter(id=>id===h.id).length;
try{
 // 1. The import waits for the released app to quit: it may still run and restart.
 await launch('waiting',[replacement,source,running]);await row('running');
 let h=await send('Waits');await pause(3000);
 assert.equal(claims(h),0,'expected no claim while the import can restart Blanc');assert.equal(await sheet(),null);assert.equal(await settingsOpen(),true);
 await closeSettings();
 await shown(s=>s.rows[0]==='Waits','the sheet once Settings closed');
 assert.equal(claims(h),1);assert.equal(await settingsOpen(),false);
 result.checks.push('a link that arrives while the first launch offers its import stays unclaimed, and shows when Settings closes');

 // 2. Declined: nothing can restart, so the link is claimed; its sheet still waits its turn.
 await launch('declined',[replacement,source,running]);await row('running');h=await send('Declined');
 await readSettings(w,(_,d)=>d.find('#blancImportDecline').click());
 await w.waitFor(()=>claims(h),n=>n===1,'the claim after declining',10000);
 await pause(1500);assert.equal(await settingsOpen(),true);assert.equal(await sheet(),null);
 await closeSettings();await shown(s=>s.rows[0]==='Declined','the sheet after declining');
 result.checks.push('after the import is declined the link is claimed at once and shows when Settings closes');

 // 3. An import that finished without a restart keeps its result on screen first.
 await launch('done',[replacement,source]);await row('done');h=await send('Finished');
 await w.waitFor(()=>claims(h),n=>n===1,'the claim after the import',10000);
 await pause(1500);assert.equal(await settingsOpen(),true);assert.equal(await sheet(),null);
 await closeSettings();await shown(s=>s.rows[0]==='Finished','the sheet after the import');
 result.checks.push('after an import that needs no restart the result stays until it is closed, then the link shows');

 // 4. No Electron Blanc: nothing to wait for.
 await launch('no-source',[replacement,absent]);
 await w.waitFor(()=>w.native('profileImportState'),m=>m.firstLaunch==='no-source','no source recorded');
 h=await send('Now');await shown(s=>s.rows[0]==='Now','the sheet at once');assert.equal(claims(h),1);
 result.checks.push('with nothing to import the link shows at once');

 // 5. What a restart carries. A fresh process has the real relay, which this
 // fixture's resolver refuses: the sheet that says so proves the link arrived.
 const carried=makeHandoff();
 await launch('carried',[replacement,absent,'--blanc-handoff-link='+carried.link]);
 const s=await shown(s=>!!s.error,'the sheet for a carried link');assert.deepEqual(s.rows,[]);
 await launch('carried-junk',[replacement,absent,'--blanc-handoff-link=https://example.test/']);
 await w.waitFor(()=>w.native('profileImportState'),m=>m.firstLaunch==='no-source','no source recorded');await pause(2000);
 assert.equal(await sheet(),null);assert.ok(!(await w.snapshot()).tabs.some(t=>t.url.includes('example.test')));
 result.checks.push('a link carried through a restart shows at the next start, and anything else given there is ignored');

 // 6. Windows and Linux: the link that starts Blanc for the first time.
 if(process.platform!=='darwin'){
  await launch('cold',[replacement,source,running,makeHandoff().link]);await row('running');
  await pause(2000);assert.equal(await sheet(),null);await closeSettings();await shown(s=>!!s.error,'the sheet for the link that started Blanc');
  result.checks.push('a link that starts Blanc for the first time waits for the import and shows when Settings closes');
 }
 await close();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 try{await close();}catch(error){result.exitError=String(error.stack);result.result='fail';process.exitCode=1;}
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
