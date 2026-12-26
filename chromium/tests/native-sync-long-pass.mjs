// A Sync pass that takes long is not a Sync that has stopped. Blanc Beta gave
// every pass four minutes, and none at all when a request was out at the
// moment it looked: with five shared Spaces, Settings said "Could not check
// sync" about a pass that was only waiting its turn (2026-12-25).
//   node chromium/tests/native-sync-long-pass.mjs CONFIG OUT [--stuck-only]
// Local Worker; no production endpoint. About ten minutes: the last part
// waits out the runner's real request window.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver,nativeCall} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {inSettings} from './adapters/commands.mjs';
const require=createRequire(import.meta.url);
const {createSyncFixture}=require('../../test/desktop/support/sync-fixture.js');
const [configFile,out,mode]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// What the page shows, without its text: that could hold a code.
const shown=value=>value&&{...value,pageText:undefined};
async function until(read,accepts,label,timeout=120000,interval=1000){
 const end=Date.now()+timeout;let value;
 do{value=await read();if(accepts(value))return value;await sleep(interval);}while(Date.now()<end);
 throw Error(`${label}: not reached in ${timeout/1000}s; last ${JSON.stringify(shown(value))?.slice(0,600)}`);
}
let fixture,worker,w;
const rpc=(method,args)=>nativeCall(fixture.host,'desktopSyncCall',args?[method,args]:[method],null,1500000);
const dom=()=>w.call('settingsSyncPairingDom');
const act=async action=>assert.equal(await w.call('settingsSyncPairingAct',action),true,action);
const state=()=>rpc('desktop.spaces.snapshotForTest');
// One pass, how long it took, and every error the page showed meanwhile.
const pass=async()=>{
 const started=Date.now(),errors=new Set();let settled=false;
 const call=rpc('sync.syncNow').then(value=>({value}),error=>({error:/runner-timeout|desktop-sync-unavailable/.exec(error.message)?.[0]??error.message.slice(0,200)})).finally(()=>{settled=true;});
 while(!settled){const now=await dom();if(now?.error)errors.add(now.error);await sleep(1000);}
 return {...await call,seconds:Math.round((Date.now()-started)/1000),errors:[...errors]};
};
const free=()=>rpc('sync.resetRequestWindowForTest');
// The next download of |store| is answered only after |ms|; |out| is when it was asked for.
const hold=(store,ms)=>{const held={out:0};worker.inject({type:'hook',method:'GET',store,before:()=>{held.out=Date.now();return sleep(ms);}});return held;};
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-long-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();
 const page=async()=>{
  if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
  await inSettings(w,'sync',()=>({value:true}));await until(dom,Boolean,'Sync page');
 };
 const names=['One','Two','Three','Four','Five'];
 for(const name of names){
  const id=await w.call('openNewWindow');await w.call('openTabInWindow',id,`${fixture.base}/${name.toLowerCase()}`);
  const saved=await w.call('workspaceActionInWindow',id,'save',name);assert.equal(saved.ok,true);
 }
 await page();await free();await act('turn-on');
 await until(dom,s=>s?.syncOn&&!s.busy,'Sync on');
 await until(state,s=>s.rows?.length===5,'the Spaces known to Sync');
 const reply=await rpc('desktop.spaces.apply',[{enabled:true,selections:(await state()).rows.map(row=>({id:row.id,mode:'copy'}))}]);
 assert.equal(reply.ok,true,JSON.stringify(reply));
 await until(async()=>{await free();return state();},s=>Object.keys(s.shared.index.spaces).length===5,'five shared Spaces');
 // The setup's own pass doesn't wait for the window.
 let ready=false;const freeing=(async()=>{while(!ready){await free().catch(()=>{});await sleep(250);}})();
 try{await pass();}finally{ready=true;await freeing;}
 // Setup used up what the server takes in a minute; its refusals would make a
 // pass wait for another reason.
 await sleep(65000);await free();

 if(mode!=='--stuck-only'){
 // 1. A slow request, wherever in the pass it goes out.
 await page();const late=hold('settings',42000);
 const slow=await pass();result.slow=slow;assert.ok(late.out,'the slow request was sent');
 assert.equal(slow.error,undefined,'a slow request is not a stopped Sync');assert.ok(slow.seconds>=40);
 assert.deepEqual(slow.errors,[]);
 result.checks.push('a pass with a slow request in it is waited for, and the page shows no error');
 }

 // 2. One that does not come back is given up, and Sync works again after it.
 await free();const lost=hold('settings',150000);
 const stuck=await pass();stuck.afterRequest=Math.round((Date.now()-lost.out)/1000);result.stuck=stuck;assert.ok(lost.out,'the stuck request was sent');
 assert.equal(stuck.error,'runner-timeout','a stuck request is reported');
 assert.ok(stuck.afterRequest>=55&&stuck.afterRequest<=100,`a minute or so after it went out, not ${stuck.afterRequest} s`);
 // The page says so, and stops saying it once Sync has finished a pass again.
 await until(dom,s=>s?.error==='Could not check sync. Try again.','the error on the page',30000);
 // Until the lost request is over, Sync turns every call away.
 await until(async()=>{await free().catch(()=>{});return pass();},v=>!v.error,'Sync working again',240000,5000);
 await until(dom,s=>s&&!s.error,'the error gone from the page',30000);
 result.checks.push('a request that never returns ends in the error within two minutes, and the error goes once Sync recovers');

 if(mode!=='--stuck-only'){
 // 3. A pass longer than four minutes: a slow connection, 22 seconds for every
 // download, and the runner's real limit of a few requests a minute.
 await free();
 for(const store of ['bookmarks','settings','session','icons','sends','spaces','closed','shared'])hold(store,22000);
 for(const id of Object.keys((await state()).shared.index.spaces))hold('space-'+id,22000);
 await page();assert.equal((await dom()).error,'','no error to begin with');
 const long=await pass();result.long=long;
 assert.equal(long.error,undefined,'a pass that waits its turn and gets on is not given up');assert.deepEqual(long.errors,[]);
 assert.equal(long.value?.ok,true,JSON.stringify(long.value));
 assert.ok(long.seconds>245,`long enough to outlast the old limit: ${long.seconds} s`);
 result.checks.push('a pass of more than four minutes ends well, and the page shows no error');
 }
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;
 try{result.dom=shown(await dom());}catch(e){result.dom='unreadable: '+e.message;}
 result.requests=worker?.requests.map(item=>[Math.round((item.at-worker.requests[0].at)/1000),item.method,item.store?.replace(/^space-.*/,'space')??'-',item.status].join(' '));
}
finally{
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
