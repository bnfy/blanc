// Blanc 1.x to 2.0: website sign-ins and sites' own storage (owner,
// 2026-12-18). Cookies are written as Electron 45 writes them, sealed under an
// invented password; the sites' storage is made by a first run of the
// candidate on this test's own local server. No real profile, Keychain item or
// network is touched.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {makeImportSource,digestTree,writeElectronCookies} from './lib/profile-import-fixture.mjs';
const NAMED='profile_22222222222242228222222222222222';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-profile-import-sign-ins-'));
const password=crypto.randomBytes(16).toString('base64');
// One site for the whole test, so its address is the same in every browser.
// It remembers the cookies each page was asked for with.
const seen=new Map();
const site=http.createServer((q,r)=>{seen.set(q.url,q.headers.cookie??'');
 r.writeHead(200,{'content-type':'text/html',...(q.url==='/own'?{'set-cookie':'session=new; Max-Age=3600; Path=/'}:{})});r.end('<title>Local site</title><p>Local synthetic page</p>');});
await new Promise((resolve,reject)=>{site.once('error',reject);site.listen(0,'127.0.0.1',resolve);});
const port=site.address().port,base=`http://127.0.0.1:${port}`;
const pages={base,close:async()=>{}};
let f=null;
const open=async(name,flags=[])=>{f=new NativeFixture();f.extraArgs=flags;const w=createWorld(f);
 await f.launch(config,path.join(parent,name),{testHooks:true,diskAssets:false,pages});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));return w;};
const closed=async()=>{const current=f;f=null;const exit=await current.close();
 const log=path.join(current.directory,'browser.log');if(fs.existsSync(log))fs.copyFileSync(log,path.join(out,path.basename(current.directory)+'.log'));
 assert.equal(exit?.code,0,'expected the browser to close cleanly');};
const page=async(w,url)=>{const cdp=await f.connectTarget(await w.waitFor(async()=>(await f.targets()).find(t=>t.type==='page'&&t.url===url),Boolean,'the page '+url,20000));
 // A tab has its address before its page, and only the page has storage.
 await w.waitFor(()=>cdp.eval(`location.href+document.readyState`).catch(()=>''),x=>x===url+'complete','the page loaded '+url,20000);return cdp;};
// What the site finds of its own in a browser.
const stored=cdp=>cdp.eval(`(async()=>{const db=await new Promise((ok,no)=>{const q=indexedDB.open('site',1);q.onupgradeneeded=()=>q.result.createObjectStore('notes');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
 const note=await new Promise((ok,no)=>{const q=db.transaction('notes').objectStore('notes').get('one');q.onsuccess=()=>ok(q.result??null);q.onerror=()=>no(q.error);});db.close();
 return {theme:localStorage.getItem('theme'),note,cookie:document.cookie};})()`,undefined,15000);
const profile=async(w,key)=>(await w.native('profileImportState')).profiles?.[key];
try{
 // 1. The storage a site made in a 1.x profile, taken from a first run here.
 // Chromium's test configuration gives new profiles SQLite files; without it
 // they get the LevelDB folders Electron 45 makes.
 const older=['--disable-field-trial-config'];
 let w=await open('maker',older);
 const made=await page(w,base+'/initial');
 await made.eval(`(async()=>{localStorage.setItem('theme','from-1x');const db=await new Promise((ok,no)=>{const q=indexedDB.open('site',1);q.onupgradeneeded=()=>q.result.createObjectStore('notes');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
  await new Promise((ok,no)=>{const t=db.transaction('notes','readwrite');t.objectStore('notes').put('kept','one');t.oncomplete=ok;t.onerror=()=>no(t.error);});db.close();return true;})()`,undefined,15000);
 const storage=path.join(f.profile,'Default');await closed();
 const source=makeImportSource(parent,dir=>{
  const session=path.join(dir,'session.json');
  fs.writeFileSync(session,fs.readFileSync(session,'utf8').replaceAll('https://example.com/left',base+'/personal').replaceAll('https://named.example.com/page',base+'/named'));
  assert.ok(fs.existsSync(path.join(storage,'Local Storage','leveldb','CURRENT')),'expected storage in 1.x\'s format');
  for(const [folder,value] of [[dir,'personal'],[path.join(dir,'Partitions','blanc-profile-'+NAMED),'named']]){
   for(const name of ['Local Storage','IndexedDB'])fs.cpSync(path.join(storage,name),path.join(folder,name),{recursive:true});
   writeElectronCookies(folder,[{host:'127.0.0.1',name:'session',value,port},{host:'.example.org',name:'other',value:'kept'}],password);
  }},'1.56.1');
 const before=digestTree(source.userData);

 let r,windows;
 // 2. A first profile nobody has used: everything waits for one restart, then both profiles are signed in with their sites' data.
 // In both formats a new profile may start with.
 for(const [name,flags] of [['fresh',[]],['fresh-leveldb',older]]){
 w=await open(name,flags);assert.equal(fs.existsSync(path.join(f.profile,'Default','LocalStorage')),!flags.length,'expected the format this mode starts with');
 await w.native('setImportSafeStoragePassword',[password]);
 windows=(await w.native('profileImportWindows')).length;
 r=await w.native('profileImportRun',[source.userData]);
 assert.equal(r.ok,true,JSON.stringify(r).slice(0,400));assert.deepEqual(r.errors,[]);
 assert.deepEqual(r.siteData,{personal:'staged',[NAMED]:'staged'});assert.equal(r.restart,true);assert.ok(!r.signInsFailed);
 assert.deepEqual([r.profiles.personal.cookies,r.profiles[NAMED].cookies],[2,2]);
 assert.deepEqual([r.profiles.personal.downloads,r.profiles.personal.zoom],[1,1]);
 assert.equal((await w.native('profileImportWindows')).length,windows,'expected the saved windows to wait for the restart');
 assert.equal((await profile(w,'personal')).signIns,'done');
 assert.ok((await w.native('profileImportState')).startPage,'expected the wallpaper to wait for the restart too, or it would be replaced');
 assert.equal(digestTree(source.userData),before,'expected the released app\'s folder unchanged');
 await w.relaunch();await f.host.send('Page.bringToFront').catch(()=>{});
 const personal=await page(w,base+'/personal'),named=await page(w,base+'/named');
 assert.deepEqual(await stored(personal),{theme:'from-1x',note:'kept',cookie:'session=personal'});
 assert.deepEqual(await stored(named),{theme:'from-1x',note:'kept',cookie:'session=named'});
 assert.equal(seen.get('/personal'),'session=personal','expected the page asked for signed in');assert.equal(seen.get('/named'),'session=named');
 assert.equal((await w.native('profileImportState')).resume,undefined,'expected the result taken once');
 assert.ok(!fs.readdirSync(f.profile).some(x=>/^BlancSiteDataImport|^BlancImportedWindows/.test(x)),'expected nothing left over');
 assert.ok(!fs.existsSync(path.join(f.profile,'Default','BlancSiteDataImport')));
 result.checks.push('after one restart both profiles open their saved pages signed in, with the sites\' Local Storage and IndexedDB ('+name+')');
 await closed();
 }

 // 3. The key refused: the rest comes across, the sign-ins are owed, and another try brings only them.
 w=await open('refused');
 r=await w.native('profileImportRun',[source.userData]);
 assert.equal(r.ok,true);assert.equal(r.signInsFailed,true);assert.equal(r.profiles.personal.favorites,2);assert.equal(r.profiles.personal.cookies,0);
 assert.deepEqual([(await profile(w,'personal')).signIns,(await profile(w,NAMED)).signIns],['failed','failed']);
 await w.relaunch();await w.native('setImportSafeStoragePassword',[password]);
 const count=(await w.native('profileImportWindows')).length;
 r=await w.native('profileImportRun',[source.userData]);
 assert.deepEqual(r.profiles,{});assert.equal(r.signInsRetried,true);assert.ok(!r.signInsFailed);
 assert.deepEqual([(await profile(w,'personal')).signIns,(await profile(w,NAMED)).signIns],['done','done']);
 assert.equal((await w.api('listFavorites')).length,2,'expected nothing imported twice');
 assert.equal((await w.native('profileImportWindows')).length,count,'expected no window opened twice');
 await w.native('createTab',[base+'/retried']);
 assert.equal((await stored(await page(w,base+'/retried'))).cookie,'session=personal');
 result.checks.push('with the key refused the rest imports, and the next try brings the sign-ins alone');
 await closed();

 // 4. A first profile already in use keeps its own sign-in and storage, and needs no restart.
 w=await open('used');await w.native('setImportSafeStoragePassword',[password]);
 await w.native('createTab',[base+'/own']);const own=await page(w,base+'/own');await own.eval(`localStorage.setItem('theme','mine')`);
 r=await w.native('profileImportRun',[source.userData]);
 assert.equal(r.restart,undefined);assert.equal(r.siteData.personal,'none');assert.equal(r.profiles.personal.cookies,1,'expected only the site it had no cookie for');
 await w.native('createTab',[base+'/after']);const after=await stored(await page(w,base+'/after'));
 assert.deepEqual([after.theme,after.cookie],['mine','session=new']);
 assert.equal((await stored(await page(w,base+'/named'))).cookie,'session=named','expected the named profile signed in at once');
 result.checks.push('a first profile in use keeps its own sign-ins and storage and gets only the sites it lacked');
 assert.equal(digestTree(source.userData),before);
 await closed();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 if(f)try{await closed();}catch(error){result.exitError=String(error);result.result='fail';process.exitCode=1;}
 site.close();site.closeAllConnections();
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
