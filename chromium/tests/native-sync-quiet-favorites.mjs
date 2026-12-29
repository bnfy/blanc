// Favorites that did not change are not uploaded. Every upload makes the
// account's other open devices download them, and they used to upload in turn,
// for as long as two were on (bnfy/blanc#2185, 2026-12-25).
//   node chromium/tests/native-sync-quiet-favorites.mjs CONFIG OUT
// Local Worker and one bundle peer; no production endpoint. No code is written
// to the result or a log. About two minutes.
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
const shown=value=>value&&{...value,pageText:undefined};
async function until(read,accepts,label,timeout=120000,interval=1000){
 const end=Date.now()+timeout;let value;
 do{value=await read();if(accepts(value))return value;await sleep(interval);}while(Date.now()<end);
 throw Error(`${label}: not reached in ${timeout/1000}s; last ${JSON.stringify(shown(value))?.slice(0,600)}`);
}
let fixture,worker,w,home;
const rpc=method=>nativeCall(fixture.host,'desktopSyncCall',[method],null,270000);
const dom=()=>w.call('settingsSyncPairingDom');
const act=async action=>assert.equal(await w.call('settingsSyncPairingAct',action),true,action);
const here=async()=>[...await w.api('listFavorites')].map(row=>row.url);
const there=()=>[...home.module('bookmarks').listBookmarks()].map(row=>row.url);
// The Worker allows an account 30 reads a minute; this stands in for waiting one out.
const quietMinute=()=>{for(const key of [...worker.env.records.keys()])if(/^(rl|ip):/.test(key))worker.env.records.delete(key);};
const round=async()=>{quietMinute();await rpc('sync.resetRequestWindowForTest');await rpc('sync.syncNow');home.sync.resetRequestWindowForTest();await home.sync.syncNow(['bookmarks']);};
// Uploads of Favorites since |from|, and by whom.
const uploads=from=>worker.requests.slice(from).filter(r=>r.method==='PUT'&&r.store==='bookmarks').map(r=>r.client??'browser');
const ONE='https://quiet-one.example/',TWO='https://quiet-two.example/',THREE='https://quiet-three.example/';
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-quiet-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();
 await w.call('seedFavorite',ONE,'One');await w.call('seedFavorite',TWO,'Two');
 if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
 await inSettings(w,'sync',()=>({value:true}));await until(dom,Boolean,'Sync page');
 await rpc('sync.resetRequestWindowForTest');await act('turn-on');
 await until(dom,s=>s?.syncOn&&s.recoveryPromptVisible&&!s.busy,'Sync on');
 await act('recovery-copy');await until(dom,s=>s?.recoveryDialogOpen,'the confirmation');
 await act('recovery-confirm');await until(dom,s=>s?.recoveryNote,'the copied note');
 const recovery=await w.call('readClipboardText');await w.call('setClipboardText','');
 home=peer('Home peer',await worker.clientEndpoint('home'));assert.equal((await home.sync.joinWithCode(recovery)).ok,true,'the home device joins');
 // Favorites from before Sync was on wait for Continue.
 await until(dom,s=>s?.pendingFirstUpload?.includes('2'),'the question about two Favorites');await act('upload-continue');
 await until(async()=>{await round();return there();},urls=>urls.includes(ONE)&&urls.includes(TWO),'both Favorites on the home device');
 await round();

 // 1. Nothing edited: two passes each, then the browser's own timer for a while.
 let from=worker.requests.length;
 await round();await round();await sleep(45000);await home.sync.syncNow(['bookmarks']);
 result.quiet=uploads(from);assert.deepEqual(result.quiet,[],'nothing changed, nothing uploaded');
 assert.ok(worker.requests.slice(from).some(r=>r.method==='GET'&&r.store==='bookmarks'),'the passes did read them');
 result.checks.push('two devices with nothing new upload no Favorites');

 // 2. A new one goes up once and arrives.
 from=worker.requests.length;await w.call('seedFavorite',THREE,'Three');
 await until(async()=>{await round();return there();},urls=>urls.includes(THREE),'the new Favorite on the home device');
 await round();result.added=uploads(from);assert.equal(result.added.length,1,JSON.stringify(result.added));
 result.checks.push('a new Favorite goes up once and reaches the other device');

 // 3. A delete on the other device reaches this one, in one upload.
 from=worker.requests.length;const books=home.module('bookmarks');books.removeBookmark([...books.listBookmarks()].find(row=>row.url===TWO).id);
 await until(async()=>{await round();return here();},urls=>!urls.includes(TWO),'the delete here');
 await round();result.removed=uploads(from);assert.equal(result.removed.length,1,JSON.stringify(result.removed));
 assert.deepEqual((await here()).filter(url=>[ONE,TWO,THREE].includes(url)).sort(),[ONE,THREE].sort());
 result.checks.push('a delete on the other device reaches this one in one upload, and the rest stay');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;
 try{result.dom=shown(await dom());}catch(e){result.dom='unreadable: '+e.message;}
}
finally{
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
