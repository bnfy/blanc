// Settings → Sync → More options, on a computer that shares Spaces: moving it to
// another sync with a code, sharing the same Spaces there, and moving back.
// The first sync's Spaces must hear nothing more, and nothing that named them
// may follow this computer into the other one.
//   node chromium/tests/native-sync-switch-spaces.mjs CONFIG OUT
// Local Worker and two independent bundle peers, each with its own account; no
// production endpoint. No code is written to the result or a log.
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
import {runtimes} from './adapters/tabs.mjs';
const require=createRequire(import.meta.url);
const {createSyncFixture}=require('../../test/desktop/support/sync-fixture.js');
const {peer}=require('./android/support/sync-peer.cjs');
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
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
let fixture,worker,w,home,studio,unlimited;
const began=Date.now(),since=at=>Math.round((at-began)/100)/10;
const rpc=(method,args)=>nativeCall(fixture.host,'desktopSyncCall',args?[method,args]:[method],null,270000);
const dom=()=>w.call('settingsSyncPairingDom');
const act=async(action,text)=>assert.equal(await w.call('settingsSyncPairingAct',action,text),true,action);
const state=()=>rpc('desktop.spaces.snapshotForTest');
const row=async name=>(await state()).rows.find(item=>item.name===name);
const settled=async(label,accepts,timeout=270000)=>until(async()=>{
 const now=await dom();assert.equal(now?.error??'','',`${label}: the page showed an error`);return now;
},accepts,label,timeout);
const spaces=device=>device.module('shared-spaces').snapshot(device.sync.sharedContext());
const named=(shared,name)=>Object.entries(shared.index.spaces).filter(([,record])=>record.name.v===name&&!record.deleted.v).map(([id])=>id);
const live=blob=>Object.entries(blob?.tabs??{}).filter(([,tab])=>!tab.deleted.v);
const urls=(shared,name)=>named(shared,name).flatMap(id=>live(shared.blobs[id]?.blob).map(([,tab])=>tab.nav.v.url)).sort();
// The runner's own limit, about five requests a minute, is freed all through a
// pass, as shipping's settleRequestsForTest does: native-sync-long-pass.mjs
// covers the wait. With it, five Spaces take minutes a pass.
const freeing=async work=>{
 let done=false;const free=(async()=>{while(!done){await rpc('sync.resetRequestWindowForTest').catch(()=>{});await sleep(250);}})();
 try{return await work();}finally{done=true;await free;}
};
const macPass=()=>freeing(()=>rpc('sync.syncNow'));
// The peer reads the list first, then every Space the list names.
const peerPass=async device=>{
 const free=setInterval(()=>device.sync.resetRequestWindowForTest(),250);device.sync.resetRequestWindowForTest();
 try{
  await device.sync.syncNow(['spaces']);
  await device.sync.syncNow(['spaces',...Object.keys(spaces(device).index.spaces).map(id=>'space-'+id)]);
 }finally{clearInterval(free);}
};
const meet=async device=>{await macPass();await peerPass(device);};
// Shares every Space on this computer that isn't shared yet, as ticking them all does.
const share=async()=>{
 const rows=(await state()).rows.filter(item=>!item.sharedId&&!item.recoveredFrom);
 const reply=await rpc('desktop.spaces.apply',[{enabled:true,selections:rows.map(item=>({id:item.id,mode:'copy'}))}]);
 assert.equal(reply.ok,true,JSON.stringify(reply));return rows.map(item=>item.name).sort();
};
const openIn=async id=>{for(const runtime of await runtimes(w)){const snap=await nativeCall(runtime.cdp,'snapshot');if(snap.spaceName===id)return {runtime,tabs:snap.tabs.map(tab=>tab.url).filter(url=>url.startsWith('http')).sort()};}return null;};
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 // Three devices on one address: without this the Worker's per-minute limits,
 // not the switch, would decide how long this takes.
 unlimited=setInterval(()=>{for(const key of [...worker.env.records.keys()])if(/^(rl|ip|pairrl):/.test(key))worker.env.records.delete(key);},100);
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-switch-spaces-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();
 const u=name=>`${fixture.base}/${name}`;
 const OPEN=[u('open-1'),u('open-2')].sort(),CLOSED=[u('closed-1'),u('closed-2')].sort(),GONE=[u('gone-1')],ASIDE=[u('aside-1'),u('aside-2')].sort(),THEIRS='https://studio-space.example/';
 const page=async()=>{
  if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
  await inSettings(w,'sync',()=>({value:true}));await until(dom,Boolean,'Sync page');
 };
 const move=async(code,name)=>{
  await rpc('sync.resetRequestWindowForTest');await page();await act('switch-open');
  await until(dom,s=>s?.switchFormVisible,'the form for '+name);
  await act('type-switch-code',code);
  await freeing(async()=>{await act('switch-connect');await settled('the switch to '+name,s=>s?.handle===name&&!s.busy);});
 };
 const library=()=>w.api('listWorkspaces');
 const listed=async()=>(await library()).items.map(item=>item.name).sort();

 // Three Spaces shared with a second device: one open here, one that closes
 // after it was shared, and one deleted here after the move.
 for(const url of OPEN)await w.call('openTab',url);
 const open=await w.api('saveWorkspaceAs',['Open work']);assert.equal(open.ok,true);
 const window=async(name,list)=>{
  const id=await w.call('openNewWindow');for(const url of list)await w.call('openTabInWindow',id,url);
  const saved=await w.call('workspaceActionInWindow',id,'save',name);assert.equal(saved.ok,true);return {id,space:saved.workspaceId};
 };
 // A fourth is set aside in a window of its own, behind an empty Space.
 const aside=await window('Aside work',ASIDE);
 assert.equal((await w.call('workspaceActionInWindow',aside.id,'create','Front')).ok,true);
 const closed=await window('Closed work',CLOSED),gone=await window('Gone work',GONE);
 await page();await rpc('sync.resetRequestWindowForTest');await act('turn-on');
 await until(dom,s=>s?.syncOn&&s.recoveryPromptVisible&&!s.busy,'Sync on');
 await act('recovery-copy');await until(dom,s=>s?.recoveryDialogOpen,'the confirmation');
 await act('recovery-confirm');await until(dom,s=>s?.recoveryNote,'the copied note');
 const recovery=await w.call('readClipboardText');await w.call('setClipboardText','');
 home=peer('Home peer',await worker.clientEndpoint('home'));assert.equal((await home.sync.joinWithCode(recovery)).ok,true,'the home device joins');
 home.sync.setSyncSpaces(true);
 await until(state,s=>s.rows?.length===5,'the Spaces known to Sync');
 assert.deepEqual(await share(),['Aside work','Closed work','Front','Gone work','Open work']);
 const three=await until(async()=>{await meet(home);return spaces(home);},s=>urls(s,'Open work').length===2&&urls(s,'Closed work').length===2&&urls(s,'Gone work').length===1&&urls(s,'Aside work').length===2,'the Spaces on the home device',240000);
 assert.deepEqual([urls(three,'Open work'),urls(three,'Closed work'),urls(three,'Gone work')],[OPEN,CLOSED,GONE]);
 const oldIds=new Set(Object.values(three.blobs).flatMap(entry=>[...Object.keys(entry.blob.tabs),...Object.keys(entry.blob.groups)]));
 const oldSpaces=new Set(Object.keys(three.index.spaces));
 // Windows are named by their place, so the last one closes first.
 const openWindows=(await state()).windows.length;
 await w.call('closeWindowRuntime',gone.id);await w.call('closeWindowRuntime',closed.id);
 await until(async()=>(await state()).windows.length,n=>n===openWindows-2,'the two windows closed');

 // The other account, with a Space of its own.
 studio=peer('Studio peer',await worker.clientEndpoint('studio'));
 assert.equal((await studio.sync.startNew({handle:'Studio'})).ok,true,'the other account starts');
 studio.sync.setSyncSpaces(true);
 {
  const ctx=studio.sync.sharedContext(),crypto=await import('node:crypto'),plan=studio.module('shared-spaces-sharing').planSharing(spaces(studio).index,
   [{id:'theirs',name:'Studio space',color:null,symbol:null,urls:[THEIRS],tabIds:[null],meta:[{title:'Theirs',customTitle:''}],pinned:[false],groupIds:[null],groups:[],activeIndex:0}],
   [{id:'theirs',mode:'copy'}],{now:Date.now(),deviceId:ctx.deviceId,ids:()=>crypto.randomUUID().replace(/-/g,''),encryptFn:()=>''});
  assert.equal(plan.ok,true,JSON.stringify(plan));const [item]=plan.items,store=studio.module('shared-spaces');
  store.noteLocalSpace(item.spaceId,item.blob,item.edits,ctx);store.setIndex({v:1,spaces:{[item.spaceId]:item.index}},ctx);await peerPass(studio);
 }
 studio.sync.resetRequestWindowForTest();const {code}=await studio.sync.beginPairing();assert.ok(code,'the other account shows a code');

 // 1. Every Space stays here, linked to nothing, and sharing is off.
 await move(code,'Studio');
 const after=await until(state,s=>s.rows?.length===5&&s.rows.every(item=>!item.sharedId&&!item.sharedLink),'the Spaces unlinked');
 assert.equal(after.shared.enabled,false);assert.deepEqual(Object.keys(after.shared.index.spaces),[],'nothing of the old library');
 assert.deepEqual(await listed(),['Aside work','Closed work','Front','Gone work','Open work']);assert.equal((await library()).deleted.length,0);
 assert.deepEqual((await openIn(open.workspaceId))?.tabs,OPEN,'the open Space keeps its tabs');
 assert.deepEqual(after.rows.map(item=>[item.name,item.urls.filter(url=>url.startsWith('http')).sort()]).sort(),[['Aside work',ASIDE],['Closed work',CLOSED],['Front',[]],['Gone work',GONE],['Open work',OPEN]]);
 result.checks.push('moving keeps every Space and its tabs, unlinked, with sharing off');

 // 2. Changes made here from now on reach neither sync until sharing is on.
 await w.call('openTab',u('open-3'));OPEN.push(u('open-3'));OPEN.sort();
 assert.equal((await w.api('updateWorkspace',[closed.space,{name:'Closed renamed'}])).ok,true);
 assert.equal((await w.api('removeWorkspace',[gone.space])).ok,true);
 await until(state,s=>s.rows.length===4,'the deleted Space left the list');
 for(let n=0;n<2;n++){await macPass();await peerPass(home);await peerPass(studio);}
 const kept=spaces(home);
 assert.deepEqual([urls(kept,'Open work'),urls(kept,'Closed work'),urls(kept,'Gone work')],[[u('open-1'),u('open-2')],CLOSED,GONE],'the first sync is as it was left');
 assert.deepEqual(Object.values(spaces(studio).index.spaces).map(record=>record.name.v),['Studio space'],'the other sync was given nothing');
 assert.deepEqual(await listed(),['Aside work','Closed renamed','Front','Open work'],'nor did it add anything here');
 result.checks.push('a new tab, a rename and a delete after the move reach neither sync');

 // 3. Sharing them there. Each Space arrives once, with its own tabs and
 // identities that were never the first sync's.
 assert.deepEqual(await share(),['Aside work','Closed renamed','Front','Open work']);
 const joined=await until(async()=>{await meet(studio);return {there:spaces(studio),here:await listed()};},
  v=>urls(v.there,'Open work').length===3&&urls(v.there,'Closed renamed').length===2&&urls(v.there,'Aside work').length===2&&v.here.includes('Studio space'),'the Spaces in the other sync, and its own here',240000);
 assert.deepEqual([urls(joined.there,'Open work'),urls(joined.there,'Closed renamed')],[OPEN,CLOSED]);
 assert.deepEqual(joined.here,['Aside work','Closed renamed','Front','Open work','Studio space']);
 assert.deepEqual((await row('Studio space')).urls,[THEIRS]);
 const leaked=Object.entries(joined.there.blobs).flatMap(([id,entry])=>[id,...Object.keys(entry.blob.tabs),...Object.keys(entry.blob.groups)]).filter(id=>oldIds.has(id)||oldSpaces.has(id));
 assert.deepEqual(leaked,[],'no identity of the first sync in the other');
 result.checks.push('sharing them again gives the other sync each Space once, under new identities');

 // 4. What this computer holds agrees with that sync, and stays put. Passes
 // run about once a second.
 const seen=[];
 for(const end=Date.now()+8000;Date.now()<end;await sleep(500)){
  const now=await state(),stale=[];
  for(const item of now.rows){const blob=now.shared.blobs[item.sharedId]?.blob;for(const id of item.tabIds??[])if(id&&(oldIds.has(id)||!blob?.tabs[id]))stale.push(item.name);}
  seen.push(JSON.stringify(stale));
 }
 result.staleIdentities=[...new Set(seen)];
 assert.deepEqual(result.staleIdentities,['[]'],'every tab here is named as the other sync names it');
 result.checks.push('open and closed Spaces here use the other sync\'s identities');

 // 5. The closed one opens with its own tabs, once each, and an edit from the
 // other sync's device lands in it.
 const reopened=await w.api('openWorkspace',[closed.space,{newWindow:true}]);assert.equal(reopened?.ok,true,JSON.stringify(reopened));
 await until(()=>openIn(closed.space),v=>v?.tabs.length===2,'the closed Space open again');
 for(let n=0;n<3;n++){await meet(studio);await sleep(1500);}
 assert.deepEqual((await openIn(closed.space)).tabs,CLOSED,'its tabs, once each');
 assert.deepEqual(urls(spaces(studio),'Closed renamed'),CLOSED,'and the same in the other sync');
 {
  const model=studio.module('shared-spaces-model'),ctx=studio.sync.sharedContext(),shared=spaces(studio),id=named(shared,'Closed renamed')[0];
  const next=JSON.parse(JSON.stringify(shared.blobs[id].blob)),[tab]=live(next)[0],name=model.field('Named in Studio',Date.now()+1000,ctx.deviceId);
  next.tabs[tab].name=name;studio.module('shared-spaces').noteLocalSpace(id,next,{tabs:{[tab]:{name}}},ctx);
 }
 await until(async()=>{await peerPass(studio);await macPass();const now=await openIn(closed.space);return now&&(await nativeCall(now.runtime.cdp,'snapshot')).tabs.map(tab=>tab.title);},titles=>titles?.includes('Named in Studio'),'the other device\'s edit',180000,2000);
 assert.deepEqual((await openIn(closed.space)).tabs,CLOSED);
 // The one set aside, shown again in its window.
 assert.equal((await w.call('workspaceActionInWindow',aside.id,'open',aside.space)).ok,true);
 await until(()=>openIn(aside.space),v=>v?.tabs.length===2,'the Space set aside, shown again');
 for(let n=0;n<3;n++){await meet(studio);await sleep(1500);}
 assert.deepEqual((await openIn(aside.space)).tabs,ASIDE,'its tabs, once each');
 assert.deepEqual(urls(spaces(studio),'Aside work'),ASIDE,'and the same in the other sync');
 {
  const now=await state(),item=now.rows.find(entry=>entry.name==='Aside work'),blob=now.shared.blobs[item.sharedId].blob;
  assert.deepEqual(item.tabIds.filter(id=>id&&(oldIds.has(id)||!blob.tabs[id])),[],'named as the other sync names them');
 }
 result.checks.push('a closed Space and one set aside come back with their own tabs, and edits from the new sync land');

 // 6. Back with the recovery code: again everything stays, unlinked, and the
 // other sync keeps what it had.
 await move(recovery,'My Blanc');
 await until(state,s=>s.rows?.length===5&&s.rows.every(item=>!item.sharedId),'the Spaces unlinked again');
 assert.deepEqual(await listed(),['Aside work','Closed renamed','Front','Open work','Studio space']);
 await macPass();await peerPass(studio);await peerPass(home);
 assert.deepEqual([urls(spaces(studio),'Open work'),urls(spaces(studio),'Closed renamed'),urls(spaces(studio),'Studio space')],[OPEN,CLOSED,[THEIRS]]);
 assert.deepEqual([urls(spaces(home),'Open work'),urls(spaces(home),'Closed work'),urls(spaces(home),'Gone work')],[[u('open-1'),u('open-2')],CLOSED,GONE]);
 result.checks.push('moving back leaves both syncs as they were');

 // 7. After a restart: the same Spaces, still linked to nothing.
 await w.relaunch();
 await until(state,s=>s.rows?.length===5,'the Spaces after a restart');await sleep(3000);
 const again=await state();assert.ok(again.rows.every(item=>!item.sharedId),'nothing linked');
 assert.deepEqual(await listed(),['Aside work','Closed renamed','Front','Open work','Studio space']);
 result.checks.push('a restart brings the same Spaces back, unlinked');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;result.failedAt=since(Date.now());
 // Every request the Worker saw, by device: no id, code or content.
 result.requests=worker?.requests.map(item=>[since(item.at),item.client,item.method,item.store?.replace(/^space-.*/,'space')??'-',item.status].join(' '));
 try{result.dom=shown(await dom());}catch(e){result.dom='unreadable: '+e.message;}
 try{const now=await state();result.rows=now.rows?.map(item=>({name:item.name,shared:!!item.sharedId,link:item.sharedLink,tabs:item.urls,tabIds:item.tabIds}));result.library=Object.fromEntries(Object.entries(now.shared.blobs).map(([id,entry])=>[now.shared.index.spaces[id]?.name.v??id,Object.entries(entry.blob.tabs).map(([tab,value])=>[tab,value.nav.v.url,value.deleted.v])]));}catch(e){result.rows='unreadable: '+e.message;}
}
finally{
 clearInterval(unlimited);
 for(const device of [home,studio])try{await device?.sync.disable();}catch{}
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
