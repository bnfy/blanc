// Turning Sync on keeps this computer's settings.
// Blanc Beta, December 2026: with Sync just turned on, the service compared
// this computer's settings with the runner's and let the runner win, but a new
// runner holds only shipping's defaults. Theme went back to System, search to
// DuckDuckGo, the blocker switch to on, and allowed sites and custom bangs
// were emptied. desktop-sync.mjs changes settings only after Sync is on, so
// it never showed this.
//   node chromium/tests/native-sync-turn-on-settings.mjs CONFIG OUT
// Local Worker and an independent bundle peer; no production endpoint.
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
async function until(read,accepts,label,timeout=120000,interval=1000){
 const end=Date.now()+timeout;let value;
 do{value=await read();if(accepts(value))return value;await sleep(interval);}while(Date.now()<end);
 throw Error(`${label}: not reached in ${timeout/1000}s; last ${JSON.stringify(value)?.slice(0,600)}`);
}
let fixture,worker,w,device;
const rpc=method=>nativeCall(fixture.host,'desktopSyncCall',[method],null,270000);
const openSync=async()=>{
 if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
 await inSettings(w,'sync',()=>({value:true}));
 await until(()=>w.call('settingsSyncPairingDom'),Boolean,'Sync page');
};
const act=async action=>assert.equal(await w.call('settingsSyncPairingAct',action),true,action);
const matches=(actual,expected)=>Object.keys(expected).every(k=>JSON.stringify(actual?.[k])===JSON.stringify(expected[k]));
const native=()=>w.native('desktopSyncSettings');
const choose=async settings=>{
 await w.native('desktopSyncApplySettings',[settings]);
 await until(native,v=>matches(v,settings),'this computer\'s settings set');
};
// The service reconciles every 30 s and after each change; a reset shows
// within a pass or two. Read for longer than that before calling it kept.
const stays=async(settings,label)=>{
 const end=Date.now()+75000;
 do{assert.ok(matches(await native(),settings),`${label}: ${JSON.stringify(await native())}`);await sleep(3000);}while(Date.now()<end);
};
// The Worker allows 30 account GETs a minute and a pull is four.
const onPeer=async()=>{
 await device.sync.resetRequestWindowForTest();await device.sync.syncNow(['settings']);
 return device.module('settings').exportForSync().values;
};
const turnOn=async()=>{
 await openSync();await rpc('sync.resetRequestWindowForTest');await act('turn-on');
 await until(()=>w.call('settingsSyncPairingDom'),s=>s?.syncOn,'Sync on');
};
const join=async()=>{
 await rpc('sync.resetRequestWindowForTest');await act('add-device');
 await until(()=>w.call('settingsSyncPairingDom'),s=>s?.sheetCodeValid,'pairing code');
 assert.equal((await device.sync.joinWithCode(await w.call('settingsSyncPairingCode'))).ok,true,'peer joined');
 await device.pass();await act('pair-cancel').catch(()=>{});
};
const mine={theme:'dark',adblockEnabled:false,adblockExceptions:['kept.example'],searchEngine:'custom',
 searchEngineTemplate:'https://kept-search.example/?q=%s',bangsEnabled:false,
 customBangs:[{code:'kept',name:'Kept bang',template:'https://kept-bang.example/?q=%s'}]};
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-turn-on-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();
 // 1. Settings chosen before Sync was ever on survive turning it on.
 await choose(mine);
 await turnOn();
 await stays(mine,'after turning Sync on');
 result.checks.push('settings chosen before Sync was on are kept when it is turned on');
 // 2. And they are what the account holds: a device that joins receives them.
 device=peer('Turn-on peer',worker.url,{platform:'ios'});
 await join();
 result.peer=await until(onPeer,v=>matches(v,mine),'this computer\'s settings on the peer',150000,15000);
 assert.ok(matches(await native(),mine),'still this computer\'s after the peer joined');
 result.checks.push('a device that joins receives them');
 // 3. A setting changed while Sync is off is kept when Sync is turned on
 // again. The runner still holds the earlier values, with their clocks.
 await openSync();await act('turn-off');
 await until(()=>w.call('settingsSyncPairingDom'),s=>s?.turnOnVisible&&!s.syncOn,'Sync off');
 const later={...mine,theme:'light',adblockExceptions:['kept.example','added-while-off.example']};
 await choose(later);
 await turnOn();
 await stays(later,'after turning Sync on again');
 result.checks.push('a setting changed while Sync was off is kept when it is turned on again');
 // 4. Joining an account still takes what its devices chose.
 await openSync();await act('turn-off');
 await until(()=>w.call('settingsSyncPairingDom'),s=>s?.turnOnVisible&&!s.syncOn,'Sync off again');
 const theirs={theme:'dark',adblockEnabled:true};
 device.module('settings').setSettings(theirs);
 await device.sync.resetRequestWindowForTest();await device.sync.syncNow(['settings']);
 await device.sync.resetRequestWindowForTest();const code=await device.sync.beginPairing();
 await act('choose-code');assert.equal(await w.call('settingsSyncPairingAct','type-code',code.code),true);await act('connect-code');
 await until(()=>w.call('settingsSyncPairingDom'),s=>s?.syncOn,'joined the peer\'s account');
 result.joined=await until(native,v=>matches(v,theirs),'the account\'s settings on this computer',150000,3000);
 result.checks.push('joining an account takes the settings its devices chose');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;
 try{result.native=await native();}catch(e){result.native='unreadable: '+e.message;}
 try{result.macStatus=await rpc('sync.status');}catch(e){result.macStatus='unreadable: '+e.message;}
 try{result.workerRequests=worker.requests.slice(-25).map(r=>`${r.method} ${r.path??r.url??''}`);}catch{}
}
finally{
 try{await device?.sync.disable();}catch{}
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
