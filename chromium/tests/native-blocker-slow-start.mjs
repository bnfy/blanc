// The blocker's engine starting slowly, ending, and ending again and again.
//
// On December 28, 2026 Blanc's first start on a busy Windows 11 on Arm machine
// left every page "blocked" for good: the engine had not started within 30
// seconds, and desktop builds then gave up until Blanc was reopened. Here the
// engine's process is frozen as it starts (SIGSTOP; on Windows, suspended by
// lib/windows-freeze.mjs), which is what a machine
// with no time to give it looks like, for longer than one 30-second start and
// longer than a request's own 35-second limit. This checks that
// - pages opened meanwhile wait: no part of them is fetched from the server;
// - once the engine runs, they load by themselves, filtered, and nothing says
//   blocking is unavailable;
// - an engine that ends while Blanc is in use comes back for the next page;
// - one that keeps ending stops every page and says so.
//   node chromium/tests/native-blocker-slow-start.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {connect,pause,waitFor} from './lib/cdp.mjs';
import {listProcesses} from './lib/platform.mjs';
import {assertNodeRuntime} from './lib/render-guard.mjs';
import {freezeHelpers} from './lib/windows-freeze.mjs';

const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();
assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),result={candidate:config.candidate,frozenSeconds:0,checks:[],failures:[],timeline:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-slow-start-'));
const check=async(name,run)=>{
 try{await run();result.checks.push(name);}catch(error){result.failures.push(`${name}: ${error.message.split('\n')[0]}`);}
};
let began=Date.now();
const note=text=>result.timeline.push(`${((Date.now()-began)/1000).toFixed(1)} s ${text}`);

// EasyList blocks AD and hides .ad_728, though not on a bare IP address.
const AD='ad.doubleclick.net',SITE='animalfunfacts.net',FROZEN=40,PAGES=6;
f.extraArgs=[`--host-resolver-rules=MAP ${AD} 127.0.0.1, MAP ${SITE} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
 `--proxy-bypass-list=127.0.0.1;localhost;${AD};${SITE}`];
const ENGINE='blanc.mojom.Blocker';
const engines=()=>listProcesses().filter(p=>p.command.includes(ENGINE)&&p.command.includes(f.profile)).map(p=>p.pid);
const signal=(pid,name)=>{try{process.kill(pid,name);return true;}catch{return false;}};
// Freezes each engine process as soon as it exists, until |thaw|.
const freezeEngines=async()=>{
 const frozen=new Set(),add=pid=>{if(!frozen.has(pid)){frozen.add(pid);note(`froze engine process ${pid}`);}};
 let freezing=true,look,thaw;
 if(process.platform==='win32'){
  const freezer=await freezeHelpers({executable:config.executable,marker:ENGINE});
  look=()=>{const {frozen:held,refused}=freezer.report();assert.deepEqual(refused,[],'Windows refused to suspend an engine process');held.forEach(add);};
  thaw=()=>freezer.stop();
 }else{
  look=()=>{for(const pid of engines())if(!frozen.has(pid)&&signal(pid,'SIGSTOP'))add(pid);};
  thaw=()=>{for(const pid of frozen)signal(pid,'SIGCONT');};
 }
 let failure=null;
 const loop=(async()=>{while(freezing){try{look();}catch(error){failure??=error;}await pause(25);}})();
 return {frozen,thaw:async()=>{if(!freezing)return;freezing=false;await loop;await thaw();if(failure)throw failure;}};
};
let freezer=null;
const hits=[],adHits=[];
const serve=()=>{
 f.server.removeAllListeners('request');
 f.server.on('request',(q,r)=>{
  const host=(q.headers.host||'').split(':')[0];hits.push(host+q.url);if(host===AD)adHits.push(q.url);
  r.writeHead(200,{'content-type':'text/html'});
  r.end(`<!doctype html><title>page</title><p id="story">story</p><div class="ad_728">ad</div><script src="http://${AD}:${f.server.address().port}/tag.js"></script>`);
 });
};
const health=async()=>(await f.snapshot()).blockerHealth;
const at=name=>`http://${SITE}:${f.server.address().port}/${name}`;
const open=async name=>(await f.browser.send('Target.createTarget',{url:at(name)})).targetId;
const READ=`({url:location.href,story:document.querySelector('#story')?.textContent??'',ad:document.querySelector('.ad_728')?getComputedStyle(document.querySelector('.ad_728')).display:'missing'})`;
const read=async id=>{
 const target=(await f.targets()).find(t=>t.id===id);if(!target)return null;
 const page=await connect(target);try{return await page.eval(READ);}finally{page.close();}
};
const filtered=p=>p?.story==='story'&&p.ad==='none';
const loads=(id,label,ms=20000)=>waitFor(()=>read(id),filtered,label,ms);
const said=()=>f.host.eval(`(()=>{const b=document.querySelector('iframe')&&[...document.querySelectorAll('iframe')].map(i=>i.contentDocument?.getElementById('blockerRecovery')).find(Boolean);return b?!b.hidden:null;})()`);

try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});serve();
 await waitFor(async()=>engines(),e=>e.length===1,'one engine process');
 // The control: with the engine up, a page loads filtered.
 await check('control: a page loads filtered',async()=>{await loads(await open('control'),'the control page');});

 await f.stop();hits.length=0;
 freezer=await freezeEngines();const {frozen}=freezer;
 began=Date.now();await f.start(at('first'),{waitBlocker:false});
 // On a slow machine the window can be there before its page can answer.
 await waitFor(health,h=>typeof h==='string','the window to answer');
 const first=(await f.targets()).find(t=>t.url===at('first'))?.id;
 await waitFor(async()=>frozen.size,n=>n>0,'an engine process to freeze');
 const from=Date.now(),ids=[first];
 for(let i=1;i<PAGES;i++)ids.push(await open('held-'+i));
 let last='';
 while(Date.now()-from<FROZEN*1000){const now=await health();if(now!==last)note(`blocker ${last=now}`);await pause(250);}
 result.frozenSeconds=(Date.now()-from)/1000;result.enginesFrozen=frozen.size;
 const during={hits:[...hits],health:last};
 await freezer.thaw();note('let the engine run');
 await check('while the engine can\'t run, nothing is fetched',()=>assert.deepEqual(during.hits,[]));
 await check('a slow start isn\'t given up',async()=>{
  assert.notEqual(during.health,'unavailable',`"${during.health}" after ${result.frozenSeconds.toFixed(0)} s`);
  await waitFor(health,h=>h==='ready','the blocker to be ready',30000);note('blocker ready');});
 await Promise.all(ids.map((id,i)=>check(`page ${i+1} opened meanwhile loads by itself, filtered`,async()=>{await loads(id,'the page',8000);})));
 await check('nothing says blocking is unavailable',async()=>{assert.equal(await said(),false);});

 // Later endings. More than ten seconds after a start, one isn't a crash.
 await check('an engine that ends in use comes back for the next page',async()=>{
  await pause(11000);const before=engines();assert.equal(before.length,1,`${before.length} engine processes`);
  signal(before[0],'SIGKILL');await pause(500);
  await loads(await open('after-end'),'the next page');assert.notEqual(await health(),'unavailable');});
 await check('one that keeps ending stops every page and says so',async()=>{
  const until=Date.now()+60000;
  for(let i=0;await health()!=='unavailable';i++){
   assert.ok(Date.now()<until,'still trying after a minute of endings');
   await open('burst-'+i);for(const pid of engines())signal(pid,'SIGKILL');await pause(300);}
  hits.length=0;const id=await open('stopped');await pause(3000);
  assert.deepEqual(hits,[]);assert.notEqual((await read(id))?.story,'story');
  await waitFor(said,Boolean,'"Blocking unavailable"',5000);});
 await check('no request ever reached the ad host',()=>assert.deepEqual(adHits,[]));
 result.pass=result.failures.length===0;
}catch(error){result.pass=false;result.failures.push(error.stack);}
finally{
 try{await freezer?.thaw();}catch(error){result.failures.push('thaw: '+error.message);result.pass=false;}
 try{await f.close();}catch(error){result.failures.push('close: '+error.message);result.pass=false;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');
 console.log(JSON.stringify(result,null,1));process.exitCode=result.pass?0:1;
}
