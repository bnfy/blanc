// A pass of Favorites, both ways. Blanc Beta, December 2026: the desktop
// service published one address per pass and took one in per pass. On the Mac
// Studio that was 0.11 s for each Favorite taken in and 0.19 s for each one
// published (150 took 16.7 s and 32.9 s), so a few hundred took minutes.
//   node chromium/tests/native-sync-favorites-batch.mjs CONFIG OUT
// Local Worker and an independent bundle peer; no production endpoint. The
// peer joins with the recovery code, which goes to the test launch's
// in-memory clipboard and is never written to the result or a log.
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
const {quietMinute}=require('./android/support/fork-favorites.cjs');
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
// More than one pass holds (kFavoritesPerPass is 100), so the second pass is
// exercised too. One per pass, 150 took 16.7 s in and 32.9 s out; in
// passes of a hundred, a few seconds. LIMIT is between.
const COUNT=150,LIMIT=Number(process.env.BLANC_FAVORITES_BATCH_LIMIT??8);
const result={candidate:config.candidate,count:COUNT,limitSeconds:LIMIT,seconds:{},requests:{},checks:[]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(read,accepts,label,timeout=240000,interval=500){
 const end=Date.now()+timeout;let value;
 do{value=await read();if(accepts(value))return value;await sleep(interval);}while(Date.now()<end);
 throw Error(`${label}: not reached in ${timeout/1000}s; last ${JSON.stringify(value)?.slice(0,300)}`);
}
let fixture,worker,w,device;
const rpc=method=>nativeCall(fixture.host,'desktopSyncCall',[method],null,270000);
const dom=()=>w.call('settingsSyncPairingDom');
const act=async action=>assert.equal(await w.call('settingsSyncPairingAct',action),true,action);
const mac=()=>w.api('listFavorites');
const books=()=>device.module('bookmarks');
const url=i=>`https://batch-${String(i).padStart(3,'0')}.example/`;
const all=Array.from({length:COUNT},(_,i)=>url(i));
// The Worker allows a device so many requests a minute, and waiting for a change here spends them:
// the peer's next upload was refused, and what it said never left it.
const peerPass=async()=>{quietMinute(worker);await device.sync.resetRequestWindowForTest();await device.sync.syncNow(['bookmarks','settings']);};
const macPass=async()=>{quietMinute(worker);await rpc('sync.resetRequestWindowForTest');await rpc('sync.syncNow');};
// How long the Mac takes to hold `accepts`, from the moment its pull returns.
const timed=async(name,read,accepts)=>{
 const started=Date.now();
 await until(read,accepts,name);
 const seconds=(Date.now()-started)/1000;result.seconds[name]=Math.round(seconds*10)/10;
 // What the Mac and the peer asked the Worker meanwhile: each publishing pass ends in a sync.
 const asked=worker.requests.filter(r=>r.at>=started);
 result.requests[name]={all:asked.length,writes:asked.filter(r=>r.method!=='GET').length};
 return seconds;
};
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-batch-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();

 // Sync on, and a second device in the same account.
 if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
 await inSettings(w,'sync',()=>({value:true}));await until(dom,Boolean,'Sync page');
 await rpc('sync.resetRequestWindowForTest');await act('turn-on');
 await until(dom,s=>s?.syncOn&&s.recoveryPromptVisible,'Sync on');
 await act('recovery-copy');await until(dom,s=>s?.recoveryDialogOpen,'the confirmation');
 await act('recovery-confirm');await until(dom,s=>s?.recoveryNote,'the copied note');
 device=peer('Batch peer',worker.url,{platform:'ios'});
 await device.sync.resetRequestWindowForTest();
 assert.equal((await device.sync.joinWithCode(await w.call('readClipboardText'))).ok,true,'the peer joins');
 await w.call('setClipboardText','');

 // 1. All Favorites saved on the other device, a third of them in folders.
 all.forEach((address,i)=>books().saveFavorite(address,`Peer ${i}`,null,i%3===0?`Batch › F${i%2}`:undefined));
 await peerPass();await macPass();
 const taken=await timed('take in all',mac,rows=>all.every(a=>rows.some(r=>r.url===a)));
 const held=await mac();
 assert.equal(held.find(r=>r.url===url(0)).folder,'Batch › F0','a folder path arrives whole');
 assert.equal(held.find(r=>r.url===url(1)).title,'Peer 1');
 assert.ok(taken<LIMIT,`all Favorites from the account took ${taken.toFixed(1)} s; a pass of them takes under ${LIMIT}`);
 result.checks.push('all Favorites saved on another device arrive in a pass or two');

 // 2. All renamed here: every one reaches the account, then the other device.
 for(const [i,address] of all.entries())await w.native('desktopSyncRenameFavorite',[address,`Mac ${i}`]);
 const renamed=rows=>all.every((a,i)=>rows.some(r=>r.url===a&&r.title===`Mac ${i}`));
 const sent=await timed('publish all',async()=>(await rpc('bookmarks.exportForSync')).items,renamed);
 assert.ok(sent<LIMIT,`all Favorites changed here took ${sent.toFixed(1)} s to reach the runner; a pass of them takes under ${LIMIT}`);
 await macPass();await peerPass();
 await until(async()=>{await peerPass();return books().listBookmarks();},rows=>renamed([...rows]),'the renames on the other device',120000,3000);
 assert.equal(books().listBookmarks().find(r=>r.url===url(0)).folder,'Batch › F0','a rename keeps the folder');
 result.checks.push('all Favorites renamed here reach the account in a pass or two, and the other device');

 // 3. Half removed on the other device, the rest left alone.
 const gone=all.filter((_,i)=>i%2===0),kept=all.filter((_,i)=>i%2===1);
 books().mergeFromSync({items:[],tombstones:gone.map(address=>({url:address,deletedAt:Date.now()}))});
 await peerPass();await macPass();
 const removed=await timed('remove half',mac,rows=>gone.every(a=>!rows.some(r=>r.url===a)));
 assert.ok(removed<LIMIT,`half removals took ${removed.toFixed(1)} s`);
 const left=await mac();
 assert.deepEqual(left.map(r=>r.url).filter(a=>all.includes(a)).sort(),kept,'every Favorite that was not removed is still here');
 assert.ok(kept.every((a,i)=>left.find(r=>r.url===a).title===`Mac ${i*2+1}`),'and keeps its name');
 result.checks.push('half removed on another device go in one pass; the others are untouched');

 // 4. Nothing was reported, nothing is waiting, and both devices agree.
 await sleep(3000);
 const page=await dom();assert.equal(page.error??'','','no error on the Sync page');
 await macPass();await peerPass();
 const there=[...books().listBookmarks()].filter(r=>all.includes(r.url)).map(r=>`${r.url} ${r.title}`).sort();
 const here=(await mac()).filter(r=>all.includes(r.url)).map(r=>`${r.url} ${r.title}`).sort();
 const only=(a,b)=>a.filter(x=>!b.includes(x));
 assert.deepEqual({onlyHere:only(here,there),onlyThere:only(there,here)},{onlyHere:[],onlyThere:[]},'the two devices hold the same Favorites');
 assert.equal(here.length,kept.length);
 result.checks.push('both devices end with the same half Favorites and no error');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;
 try{const page=await dom();result.dom={error:page?.error,syncOn:page?.syncOn};}catch(e){result.dom='unreadable: '+e.message;}
 try{result.macCount=(await mac()).length;}catch{}
}
finally{
 try{await device?.sync.disable();}catch{}
 result.refused=worker?.requests.filter(r=>r.status===429).length;
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
