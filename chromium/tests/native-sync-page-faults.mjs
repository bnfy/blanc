// The Sync page's recovery code, and turning Sync off and straight on again.
// Blanc Beta, December 2026:
//  - a sync started without a passphrase said "Recovery-code export is not
//    available in this preview": the code could not be saved and the card
//    could not be closed;
//  - turning Sync off and on again within a minute said "Could not check
//    sync" although Sync came on half a minute later.
//   node chromium/tests/native-sync-page-faults.mjs CONFIG OUT
// Local Worker and an independent bundle peer; no production endpoint. The
// code goes to the test launch's in-memory clipboard, never the Mac's own,
// and is never written to the result or a log.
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
let fixture,worker,w,device;
const rpc=method=>nativeCall(fixture.host,'desktopSyncCall',[method],null,270000);
const dom=()=>w.call('settingsSyncPairingDom');
const board=()=>w.call('readClipboardText');
const openSync=async()=>{
 if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
 await inSettings(w,'sync',()=>({value:true}));
 await until(dom,Boolean,'Sync page');
};
const act=async action=>assert.equal(await w.call('settingsSyncPairingAct',action),true,action);
// Turn Sync on from off and say how long it took. The page must never show an
// error on the way: before the fix it said "Could not check sync" at 30 s.
const turnOnWatched=async label=>{
 const started=Date.now();await act('turn-on');
 for(;;){
  const now=await dom();
  assert.equal(now?.error??'','',`${label}: the page showed an error ${Math.round((Date.now()-started)/1000)} s in`);
  if(now?.syncOn)return (Date.now()-started)/1000;
  assert.ok(Date.now()-started<200000,`${label}: Sync did not come on in 200 s`);
  await sleep(1000);
 }
};
const turnOff=async()=>{
 await act('turn-off');
 await until(dom,s=>s?.turnOnVisible&&!s.syncOn,'Sync off');
};
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-page-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();

 // 1. Copy recovery code asks first; Cancel copies nothing; Copy puts the
 // code on the clipboard, says so, and closes the card. The page never
 // holds the code.
 await openSync();await rpc('sync.resetRequestWindowForTest');await act('turn-on');
 await until(dom,s=>s?.syncOn&&s.recoveryPromptVisible,'Sync on, with the recovery card');
 await w.call('setClipboardText','before');
 await act('recovery-copy');await until(dom,s=>s?.recoveryDialogOpen,'the confirmation');
 await act('recovery-cancel');await until(dom,s=>s&&!s.recoveryDialogOpen,'the confirmation closed');
 await sleep(1500);
 assert.equal(await board(),'before','Cancel copies nothing');
 assert.equal((await dom()).recoveryPromptVisible,true,'Cancel leaves the card');
 await act('recovery-copy');await until(dom,s=>s?.recoveryDialogOpen,'the confirmation again');
 await act('recovery-confirm');
 const copied=await until(dom,s=>s?.recoveryNote,'the copied note');
 assert.equal(copied.recoveryNote,'Copied. Paste it into your password manager.');
 assert.equal(copied.error,'');
 const code=await board();
 assert.ok(typeof code==='string'&&code!=='before'&&code.length>=24,'a recovery code is on the clipboard');
 const after=await until(dom,s=>s&&!s.recoveryPromptVisible&&!s.busy,'the card closed');
 assert.equal(after.pageText.includes(code),false,'the page never holds the code');
 result.checks.push('Copy recovery code asks first, copies after Copy to Clipboard, and closes the card');

 // 2. That code alone brings another device into the same account.
 device=peer('Recovery peer',worker.url,{platform:'ios'});
 await device.sync.resetRequestWindowForTest();
 const joined=await device.sync.joinWithCode(code);
 assert.equal(joined.ok,true,`a device joins with the code: ${joined.error??''}`);
 assert.equal(device.sync.status().handle,(await rpc('sync.status')).handle,'the same account');
 result.checks.push('a device with nothing but the code joins the account');

 // 3. The code stays available under More options.
 await w.call('setClipboardText','cleared');
 await act('recovery-row-copy');await until(dom,s=>s?.recoveryDialogOpen,'the confirmation from More options');
 await act('recovery-confirm');
 await until(dom,s=>s?.recoveryNote,'the copied note again');
 assert.equal(await board(),code,'the same code from More options');
 result.checks.push('More options keeps Copy for the recovery code');

 // 4. Off, then straight on again, twice: the second time the runner's
 // request window is spent, so Turn on Sync waits for it. No error either
 // time, and Sync comes on.
 await turnOff();
 const first=await turnOnWatched('first off-and-on');
 await turnOff();
 const second=await turnOnWatched('second off-and-on');
 result.offOnSeconds=[Math.round(first),Math.round(second)];
 assert.ok(Math.max(first,second)>31,`neither turn-on waited past the old 30 s limit (${result.offOnSeconds} s): the wait was not exercised`);
 result.checks.push('turning Sync off and straight on again shows no error and comes on');

 // 5. The new account shows its card again; Not now closes it for good.
 await until(dom,s=>s?.recoveryPromptVisible&&!s.busy,'the new account\'s recovery card');
 await act('recovery-not-now');
 await until(dom,s=>s&&!s.recoveryPromptVisible&&!s.busy,'the card closed by Not now');
 assert.equal((await rpc('sync.status')).recoveryPromptDismissed,true,'dismissed in the account\'s state');
 await sleep(3000);assert.equal((await dom()).recoveryPromptVisible,false,'still closed');
 result.checks.push('Not now closes the recovery card for good');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;
 try{result.dom=shown(await dom());}catch(e){result.dom='unreadable: '+e.message;}
 try{const status=await rpc('sync.status');result.macStatus={enabled:status.enabled,lastError:status.lastError,origin:status.origin,recoveryPromptDismissed:status.recoveryPromptDismissed};}catch(e){result.macStatus='unreadable: '+e.message;}
}
finally{
 try{await device?.sync.disable();}catch{}
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
