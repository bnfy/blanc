// "Sync now" can wait a minute or more for the few requests Sync allows itself. Meanwhile this
// browser keeps comparing its Favorites and folders with the runner, so a folder renamed or
// deleted during the wait is recorded, survives a killed browser, and goes out whole.
//
//   node chromium/tests/native-sync-now-wait.mjs CONFIG OUT
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {installDriver,nativeCall} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
import {inSettings} from './adapters/commands.mjs';
const require=createRequire(import.meta.url);
const {createSyncFixture}=require('../../test/desktop/support/sync-fixture.js');
const {Desktop,quietMinute}=require('./android/support/fork-favorites.cjs');
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[],failed:[]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let fixture,worker,w,other,page;
const rpc=(method,...args)=>nativeCall(fixture.host,'desktopSyncCall',[method,...args],null,270000);
const dom=()=>w.call('settingsSyncPairingDom');
const act=async action=>assert.equal(await w.call('settingsSyncPairingAct',action),true,action);
const url=name=>`https://example.com/${name}`;
// One exchange: this browser sends and fetches, the other device does, this browser fetches.
async function exchange(){
 for(const side of ['here','there','here']){
  if(side==='there'){await other.pass();continue;}
  quietMinute(worker);await rpc('sync.resetRequestWindowForTest');await rpc('sync.syncNow');
 }
}
async function until(read,accepts,label,timeout=45000){
 const end=Date.now()+timeout;let value;
 do{await exchange();value=await read();if(accepts(value))return value;await sleep(400);}while(Date.now()<end);
 throw Error(`${label}: not reached in ${timeout/1000}s; last ${JSON.stringify(value)?.slice(0,300)}`);
}
const same=wanted=>value=>JSON.stringify(value)===JSON.stringify(wanted);
// The Favorites page's own calls, read from Chromium's bookmark model.
const call=(member,...args)=>page.evalExpression(`window.bowserPages.bookmarks.${member}(...${jsLiteral(args)})`);
async function openFavorites(){
 assert.equal(await w.native('previewPageCommand',['bookmarks']),true);
 const opened=await w.waitForState(x=>x.tabs.find(t=>t.id===x.activeTabId)?.url==='blanc://bookmarks/',{timeout:10000});
 await w.waitFor(()=>w.call('favoritesPageReady'),Boolean,'the Favorites page',10000);
 page=await tabPage(w,String(opened.activeTabId));
}
async function openSync(){
 if(!(await w.native('settingsSheetState',[]))?.attached)await w.api('openPage',['settings','sync']);
 await inSettings(w,'sync',()=>({value:true}));await w.waitFor(dom,Boolean,'the Sync page',10000);
}
const nameOf=child=>child.kind==='folder'?child.folder.name:child.item.title;
const folderHere=async name=>{const tree=await call('tree');return name?tree.children.find(c=>c.kind==='folder'&&c.folder.name===name)?.folder:tree;};
const here=async name=>(await folderHere(name))?.children.map(nameOf)??null;
const there=name=>other.names(name);
async function drag(name,...order){
 const {children}=await folderHere(name);
 assert.deepEqual(await call('reorder',name,order.map(each=>children.find(c=>nameOf(c)===each).key)),{ok:true});
 assert.deepEqual(await here(name),order,'the drag itself');
}
// What Chromium has saved, which is all a killed browser leaves. It is encrypted since 161, so
// this says only whether it was written again. One of the two must be there.
function savedBookmarks(){
 const files=['Bookmarks','EncryptedBookmarks2'].map(name=>path.join(fixture.profile,'Default',name)).filter(file=>fs.existsSync(file));
 assert.ok(files.length,'Chromium has saved its bookmarks somewhere known');
 return files.map(file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')).join();
}
// Each check runs even when an earlier one failed, so one run says all that is wrong.
async function check(name,run){
 try{await run();result.checks.push(name);console.log('ok',name);}
 catch(error){
  if(error.code==='BLANC_ENVIRONMENT_STOP')throw error;
  result.failed.push({name,error:String(error.message).slice(0,600)});console.log('not ok',name,'-',String(error.message).slice(0,300));
 }
}
try{
 worker=await createSyncFixture();assert.equal(new URL(worker.url).hostname,'127.0.0.1');
 fixture=new NativeFixture();fixture.extraArgs=[`--blanc-sync-endpoint=${worker.url}`];
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-folders-'));
 await fixture.launch(config,path.join(parent,'browser'),{testHooks:true,diskAssets:false});
 await assertRendering(e=>fixture.host.eval(e));
 await installDriver(fixture.host);w=createWorld(fixture);await w.reset();

 // A Favorite from before Sync, so turning Sync on asks before uploading.
 await w.call('seedFavorite',url('kept'),'kept');
 await openSync();
 await rpc('sync.resetRequestWindowForTest');await act('turn-on');
 await w.waitFor(dom,s=>s?.syncOn&&s.recoveryPromptVisible,'Sync on',60000);
 await act('recovery-copy');await w.waitFor(dom,s=>s?.recoveryDialogOpen,'the confirmation',10000);
 await act('recovery-confirm');await w.waitFor(dom,s=>s?.recoveryNote,'the copied note',10000);
 other=new Desktop('Folders peer',worker);
 await other.device.sync.resetRequestWindowForTest();
 assert.equal((await other.device.sync.joinWithCode(await w.call('readClipboardText'))).ok,true,'the peer joins');
 await w.call('setClipboardText','');
 await until(dom,s=>s?.pendingFirstUpload?.includes('1'),'the first-upload question');

 await openSync();await act('upload-continue');
 await until(()=>Boolean(other.item('kept')),Boolean,'the agreed Favorite on the peer');
 await openFavorites();
 for(const name of ['a','b','c','d'])other.save(name,'Reading');
 await until(()=>here('Reading'),names=>names?.length===4,'the folder from the other device');
 other.arrange('Reading','b','d','c','a');
 await until(()=>here('Reading'),same(['b','d','c','a']),'the chosen order here');
 for(let i=0;i<2;i++){await exchange();await sleep(700);}

 // The runner's own copy, as it is on disk.
 const recorded=name=>{
  const find=at=>fs.readdirSync(at,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==='BlancSync'?[path.join(at,e.name)]:find(path.join(at,e.name))):[]);
  const read=file=>{try{return JSON.parse(fs.readFileSync(path.join(find(path.join(fixture.profile,'Default'))[0],file),'utf8'));}catch{return null;}};
  const entry=Object.values(read('favorites-layout.json')?.layout?.folders??{}).find(each=>each.path===name);
  return entry&&{gone:!!entry.gone,order:entry.order.length};
 };
 // Presses "Sync now" until one has to wait for the request window.
 async function waiting(){
  const calls=[];let open=0;
  for(let i=0;i<4;i++){open++;calls.push(rpc('sync.syncNow').then(value=>({value}),error=>({error:String(error.message)})).finally(()=>{open--;}));}
  await sleep(3000);assert.ok(open>0,'a Sync now is waiting for the request window');
  return {still:()=>open>0,done:async()=>{const end=Date.now()+60000;let all;const settled=Promise.all(calls).then(v=>{all=v;});
   while(!all&&Date.now()<end){quietMinute(worker);await rpc('sync.resetRequestWindowForTest');await Promise.race([settled,sleep(500)]);}
   assert.ok(all,'every Sync now ended');for(const each of all)assert.equal(each.error,undefined);}};
 }
 await check('a folder renamed while Sync now waits is recorded at once, and arrives with its order',async()=>{
  const wait=await waiting(),began=Date.now();
  assert.equal((await call('renameFolder','Reading','Articles')).ok,true);
  await w.waitFor(()=>recorded('Articles'),r=>r?.order===4&&!r.gone,'the renamed folder in the runner',10000);
  result.recordedMs=Date.now()-began;assert.ok(wait.still(),'while Sync now was still waiting');
  await wait.done();
  await until(()=>there('Articles'),same(['b','d','c','a']),'the renamed folder there',20000);
  assert.equal(there('Reading'),null);
 });
 await check('a folder deleted while Sync now waits stays deleted when the browser is killed',async()=>{
  assert.equal((await call('createFolder',null,'Passing')).ok,true);
  await until(()=>there('Passing'),same([]),'the empty folder there');await sleep(4000);
  const wait=await waiting();
  assert.equal((await call('removeFolder','Passing')).ok,true);
  await w.waitFor(()=>recorded('Passing'),r=>r?.gone,'the deletion in the runner',10000);
  assert.ok(wait.still(),'while Sync now was still waiting');
  await fixture.stop({crash:true});
  await fixture.start(fixture.base+'/initial');await installDriver(fixture.host);w=createWorld(fixture);await openFavorites();
  await until(async()=>[await here('Passing'),there('Passing')],same([null,null]),'gone on both',30000);
  for(let i=0;i<3;i++){await exchange();await sleep(500);}
  assert.deepEqual([await here('Passing'),there('Passing')],[null,null]);
 });
 // Chromium saves a couple of seconds late, so the rename may be lost. Which name stands is not
 // the point: both devices must agree, with one folder in its order.
 await check('a folder renamed just before the browser is killed ends the same on both devices',async()=>{
  const from=(await here('Articles'))?'Articles':'Reading',order=await here(from);assert.equal(order?.length,4);
  assert.equal((await call('renameFolder',from,'Papers')).ok,true);
  await w.waitFor(()=>recorded('Papers'),r=>r?.order===4&&!r.gone,'the new name in the runner',10000);
  await fixture.stop({crash:true});
  await fixture.start(fixture.base+'/initial');await installDriver(fixture.host);w=createWorld(fixture);await openFavorites();
  for(let i=0;i<4;i++){await exchange();await sleep(700);}
  const names=['Papers',from],mac=[];for(const name of names)mac.push(await here(name));
  const peer=names.map(name=>there(name));result.renameKill={mac,peer};
  assert.deepEqual(mac,peer);assert.deepEqual(mac.filter(Boolean),[order]);
 });
 await check('Sync now still answers, and leaves no error',async()=>{assert.equal((await rpc('sync.syncNow')).ok,true);});
 await openSync();assert.equal((await dom()).error??'','','no error on the Sync page');
 result.result=result.failed.length?'fail':'pass';if(result.failed.length)process.exitCode=1;
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 try{await other?.device.sync.disable();}catch{}
 const exit=fixture?await fixture.close():null;if(exit&&exit.code!==0){result.exit=exit;}
 if(fixture?.directory&&fs.existsSync(path.join(fixture.directory,'browser.log')))fs.copyFileSync(path.join(fixture.directory,'browser.log'),path.join(out,'browser.log'));
 try{await worker?.close?.();}catch{}
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exit(process.exitCode??0);
}
