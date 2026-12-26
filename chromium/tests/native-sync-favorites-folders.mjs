// The order inside a Favorites folder, and folders that hold nothing, both ways between this
// browser and shipping's own code in the same account. The rules are tested in Node
// (tools/favorites-mirror.test.mjs); this is the desktop service that carries them out, in
// Chromium's bookmark model, a killed browser included.
//   node chromium/tests/native-sync-favorites-folders.mjs CONFIG OUT
// Local Worker and an independent bundle peer; no production endpoint. The
// peer joins with the recovery code, which goes to the test launch's
// in-memory clipboard and is never written to the result or a log.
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

 await check('no folder name leaves this computer before the first upload is agreed to',async()=>{
  await openFavorites();
  assert.equal((await call('createFolder',null,'Before the answer')).ok,true);
  for(let i=0;i<4;i++){await exchange();await sleep(700);}
  assert.deepEqual(other.paths(),[]);assert.equal(other.item('kept'),undefined);
 });
 await openSync();await act('upload-continue');
 await until(()=>Boolean(other.item('kept')),Boolean,'the agreed Favorite on the peer');
 await openFavorites();

 for(const name of ['a','b','c','d'])other.save(name,'Reading');
 await until(()=>here('Reading'),names=>names?.length===4,'the folder from the other device');
 await sleep(1500);
 await check('an order dragged here shows on the other device',async()=>{
  await drag('Reading','c','a','d','b');
  await until(()=>there('Reading'),same(['c','a','d','b']),'the dragged order there');
  assert.deepEqual(await here('Reading'),['c','a','d','b']);
 });
 await check('an order chosen on the other device shows here',async()=>{
  other.arrange('Reading','b','d','c','a');
  await until(()=>here('Reading'),same(['b','d','c','a']),'the chosen order here');
 });
 await check('an empty folder made on either device reaches the other',async()=>{
  other.makeFolder('Made there');assert.equal((await call('createFolder',null,'Made here')).ok,true);
  await until(async()=>({mac:await here('Made there'),peer:there('Made here')}),v=>v.mac?.length===0&&v.peer?.length===0,'both empty folders');
 });
 await check('an empty folder removed on either device goes from the other',async()=>{
  other.dropFolder('Made here');assert.equal((await call('removeFolder','Made there')).ok,true);
  await until(async()=>({mac:await here('Made here'),peer:there('Made there')}),v=>v.mac===null&&v.peer===null,'both removals');
  assert.equal(await here('Made there'),null);assert.equal(there('Made here'),null);
 });
 await check('a folder renamed here keeps its order there, and leaves no old folder',async()=>{
  const order=await here('Reading');
  assert.equal((await call('renameFolder','Reading','Articles')).ok,true);
  await until(()=>there('Articles'),same(order),'the renamed folder there');
  assert.equal(there('Reading'),null);assert.deepEqual(await here('Articles'),order);
 });
 await check('a browser killed before Chromium saved an order ends on it again, and publishes nothing',async()=>{
  // Chromium writes its bookmarks a couple of seconds after a change. Rounds, in case one lands.
  const orders=[['a','c','b','d'],['d','a','c','b'],['c','d','b','a']];let lost=false;
  for(const order of orders){
   await sleep(4000);
   const before=savedBookmarks();
   other.arrange('Articles',...order);await other.pass();
   const clock=other.clock();
   quietMinute(worker);await rpc('sync.resetRequestWindowForTest');await rpc('sync.syncNow');
   await w.waitFor(()=>here('Articles'),same(order),'the order applied here',20000);
   // The runner's own files are written off its thread; give them the moment they take.
   await sleep(400);
   await fixture.stop({crash:true});
   lost=savedBookmarks()===before;
   result.crash={...result.crash,rounds:(result.crash?.rounds??0)+1,lost};
   await fixture.start(fixture.base+'/initial');await installDriver(fixture.host);w=createWorld(fixture);
   await openFavorites();
   for(let i=0;i<4;i++){await exchange();await sleep(700);}
   assert.deepEqual({mac:await here('Articles'),peer:there('Articles')},{mac:order,peer:order});
   assert.equal(other.clock(),clock,'nothing was published over the order');
   if(lost)break;
  }
  assert.equal(lost,true,'no round killed the browser before Chromium saved');
 });
 await check('a folder deleted there stays deleted when the browser is killed before Chromium saved it',async()=>{
  let lost=false;
  for(const name of ['One','Two','Three']){
   other.makeFolder(name);await until(()=>here(name),same([]),`${name} here`);
   await sleep(4000);
   const before=savedBookmarks();
   other.dropFolder(name);await other.pass();
   quietMinute(worker);await rpc('sync.resetRequestWindowForTest');await rpc('sync.syncNow');
   await w.waitFor(async()=>await here(name)===null,Boolean,`${name} gone here`,20000);
   await sleep(400);
   await fixture.stop({crash:true});
   lost=savedBookmarks()===before;
   result.removal={rounds:(result.removal?.rounds??0)+1,lost};
   await fixture.start(fixture.base+'/initial');await installDriver(fixture.host);w=createWorld(fixture);
   await openFavorites();
   for(let i=0;i<4;i++){await exchange();await sleep(700);}
   assert.deepEqual({mac:await here(name),peer:there(name)},{mac:null,peer:null});
   if(lost)break;
  }
  assert.equal(lost,true,'no round killed the browser before Chromium saved');
 });
 // Folder order travels with the settings. Shipping's Sync sends Favorites on every pass, changed
 // or not, so their store says nothing here.
 await check('devices at rest upload no folder order',async()=>{
  for(let i=0;i<3;i++){await exchange();await sleep(500);}
  const from=worker.requests.length,clocks=[other.clock()];
  for(let i=0;i<4;i++){await exchange();await sleep(700);}
  clocks.push(other.clock());
  const written=worker.requests.slice(from).filter(r=>['PUT','DELETE'].includes(r.method)&&r.store==='settings');
  assert.deepEqual(written.map(r=>r.store),[]);assert.equal(clocks[0],clocks[1]);
  assert.ok(worker.requests.slice(from).some(r=>r.store==='bookmarks'),'the passes did reach the Worker');
 });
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
