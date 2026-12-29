// Settings → Sync → More options: moving this computer to another sync with a
// code, and back. The runner leaves one account and joins the next in one
// call, so the browser never sees Sync off between them: nothing agreed with
// the old account may be read as agreed with the new one.
//   node chromium/tests/native-sync-switch-account.mjs CONFIG OUT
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
let fixture,worker,w,home,studio,twin;
const rpc=method=>nativeCall(fixture.host,'desktopSyncCall',[method],null,270000);
const dom=()=>w.call('settingsSyncPairingDom');
const act=async(action,text)=>assert.equal(await w.call('settingsSyncPairingAct',action,text),true,action);
const mac=()=>w.api('listFavorites');
const has=(rows,url)=>[...rows].some(row=>row.url===url);
const books=device=>device.module('bookmarks').listBookmarks();
const macPass=async()=>{await rpc('sync.resetRequestWindowForTest');await rpc('sync.syncNow');};
const both=async device=>{await macPass();await device.pass();await macPass();};
const MINE='https://mac-one.example/',THEIRS='https://studio-one.example/',LATER='https://mac-later.example/';
// Any error the page shows on the way counts, not only the one left at the end.
const settled=async(label,accepts,timeout=270000)=>until(async()=>{
 const now=await dom();assert.equal(now?.error??'','',`${label}: the page showed an error`);return now;
},accepts,label,timeout);
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-switch-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();
 const page=async()=>{
  if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
  await inSettings(w,'sync',()=>({value:true}));await until(dom,Boolean,'Sync page');
 };

 const move=async(code,name)=>{
  await rpc('sync.resetRequestWindowForTest');await page();await act('switch-open');
  await until(dom,s=>s?.switchFormVisible,'the form for '+name);
  await act('type-switch-code',code);await act('switch-connect');
  await settled('the switch to '+name,s=>s?.handle===name&&!s.busy);
 };

 // This computer's own account, with a second device in it, and another
 // account that only the Studio device is in.
 await w.call('seedFavorite',MINE,'Mine');
 await page();await rpc('sync.resetRequestWindowForTest');await act('turn-on');
 await until(dom,s=>s?.syncOn&&s.recoveryPromptVisible&&!s.busy,'Sync on');
 await act('recovery-copy');await until(dom,s=>s?.recoveryDialogOpen,'the confirmation');
 await act('recovery-confirm');await until(dom,s=>s?.recoveryNote,'the copied note');
 const recovery=await w.call('readClipboardText');await w.call('setClipboardText','');
 home=peer('Home peer',worker.url);assert.equal((await home.sync.joinWithCode(recovery)).ok,true,'the home device joins');

 // 1. A question about uploading Favorites belongs to the account it was asked
 // for. One that already holds them has nothing to ask, and the page stops.
 await until(dom,s=>s?.pendingFirstUpload,'the upload question');
 twin=peer('Twin peer',worker.url);assert.equal((await twin.sync.startNew({handle:'Twin'})).ok,true);
 twin.module('bookmarks').saveFavorite(MINE,'Mine');await twin.pass();
 twin.sync.resetRequestWindowForTest();const shown=await twin.sync.beginPairing();assert.ok(shown.code,'the twin shows a code');
 await move(shown.code,'Twin');await macPass();await sleep(3000);
 assert.equal((await dom()).pendingFirstUpload,null,'the old question is gone');
 await home.pass();assert.equal(has(books(home),MINE),false,'nothing went to the account it was asked for');
 result.checks.push('an unanswered upload question ends with the account it was for');
 await move(recovery,'My Blanc');
 await until(async()=>{
  if((await dom())?.pendingFirstUpload)await act('upload-continue');
  await both(home);return books(home);
 },rows=>has(rows,MINE),'this computer\'s Favorite in its first account',120000,2000);
 studio=peer('Studio peer',worker.url);
 assert.equal((await studio.sync.startNew({handle:'Studio'})).ok,true,'the other account starts');
 studio.module('bookmarks').saveFavorite(THEIRS,'Theirs');await studio.pass();

 // 2. The form names the sync that would be left. A code nobody holds
 // changes nothing.
 await page();await act('switch-open');
 const form=await until(dom,s=>s?.switchFormVisible,'the switch form');
 assert.equal(form.switchTitle,'This device will leave its current sync, “My Blanc”.');
 assert.equal(form.switchConnectDisabled,true,'nothing to connect with yet');
 await rpc('sync.resetRequestWindowForTest');
 await act('type-switch-code','ABCD-EFGH');await act('switch-connect');
 const refused=await until(dom,s=>s?.error&&!s.busy,'the refusal');
 assert.match(refused.error,/code/i);assert.equal(refused.handle,'My Blanc');assert.equal(refused.switchFormVisible,true);
 assert.equal(refused.switchCodeLength,0,'the refused code is not kept');
 assert.equal((await rpc('sync.status')).handle,'My Blanc');
 result.checks.push('a code that is not known leaves this computer in its sync and says so');

 // 3. A sync that runs while the code is typed leaves it in the field; the
 // code then moves this computer, and the page says where.
 await studio.sync.resetRequestWindowForTest();
 const {code}=await studio.sync.beginPairing();assert.ok(code,'the other account shows a code');
 await act('type-switch-code',code);await macPass();await sleep(2000);
 // The field groups a pairing code as ABCD-EFGH.
 const grouped=`${code.slice(0,4)}-${code.slice(4)}`;
 assert.equal((await dom()).switchCodeLength,grouped.length,'the typed code survives a sync');
 await act('switch-connect');
 const moved=await settled('the switch',s=>s?.handle==='Studio'&&!s.busy);
 assert.match(moved.connectedNote,/^Connected to “Studio”\./);
 assert.equal(moved.switchFormVisible,false);assert.equal(moved.switchCodeLength,0);
 assert.equal(moved.pageText.includes(code)||moved.pageText.includes(grouped),false,'the page keeps no code');
 result.checks.push('a code moves this computer to the other sync, and the page names it');

 // 4. The other account's Favorite arrives, this computer keeps its own and
 // shares it, and nothing is taken for a removal.
 const merged=await until(async()=>{
  if((await dom())?.pendingFirstUpload)await act('upload-continue');
  await both(studio);return {mac:await mac(),studio:[...books(studio)]};
 },v=>has(v.mac,THEIRS)&&has(v.studio,MINE),'both Favorites on both devices',180000,2000);
 assert.ok(has(merged.mac,MINE)&&has(merged.studio,THEIRS),'nothing is lost');
 result.checks.push('the two sets of Favorites come together, with nothing removed');

 // 5. From here on the first account hears nothing, and keeps what it had.
 await w.call('seedFavorite',LATER,'Later');
 await until(async()=>{await both(studio);return books(studio);},rows=>has(rows,LATER),'a new Favorite in the new account',120000,2000);
 studio.module('bookmarks').mergeFromSync({items:[],tombstones:[{url:THEIRS,deletedAt:Date.now()}]});
 await until(async()=>{await both(studio);return mac();},rows=>!has(rows,THEIRS),'a removal in the new account',120000,2000);
 assert.ok(has(await mac(),MINE));
 await home.pass();const left=books(home);
 assert.deepEqual([has(left,MINE),has(left,THEIRS),has(left,LATER)],[true,false,false],'the first account is untouched');
 result.checks.push('later changes reach only the new account; the first keeps what it had');

 // 6. Straight back with the recovery code, the runner's requests spent: no
 // error however long it waits for more.
 for(let n=0;n<4;n++)await rpc('sync.syncNow').catch(()=>{});
 await page();await act('switch-open');await until(dom,s=>s?.switchFormVisible,'the form again');
 await act('type-switch-code',recovery);const started=Date.now();await act('switch-connect');
 await settled('the switch back',s=>s?.handle==='My Blanc'&&!s.busy);
 result.switchBackSeconds=Math.round((Date.now()-started)/1000);
 await until(async()=>{
  if((await dom())?.pendingFirstUpload)await act('upload-continue');
  await both(home);return books(home);
 },rows=>has(rows,LATER)&&has(rows,MINE),'the first account catches up',180000,2000);
 assert.ok(has(await mac(),MINE)&&has(await mac(),LATER));
 assert.equal((await dom()).error,'');
 result.checks.push('a recovery code moves it back, and the first account catches up');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;
 try{result.dom=shown(await dom());}catch(e){result.dom='unreadable: '+e.message;}
 try{const status=await rpc('sync.status');result.macStatus={enabled:status.enabled,handle:status.handle,lastError:status.lastError,lastSyncedAt:status.lastSyncedAt};}catch(e){result.macStatus='unreadable: '+e.message;}
}
finally{
 for(const device of [home,studio,twin])try{await device?.sync.disable();}catch{}
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
