// Bring Your Tabs and the Favorites import from browsers that are really
// installed as Flatpaks and Snaps. The other import tests seed the folders
// these browsers use; here each browser runs, opens three local pages, and
// Blanc reads what it wrote while it is open, after it is killed, and after
// it quits normally. It uses the account's own HOME, so it runs only on a
// disposable machine that already has the browsers, wmctrl, xdotool and a
// window manager:
//
//   BLANC_DISPOSABLE_MACHINE=1 BLANC_INSTALLED_BROWSERS=com.google.Chrome,com.opera.Opera \
//     node chromium/tests/native-import-installed.mjs RUNTIME_CONFIG RESULTS_FOLDER
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {pause} from './lib/cdp.mjs';
import {importSheet} from './adapters/import.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {tabPage} from './adapters/core.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[],observed:{}};
const finish=()=>{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,1));};
// `program`: where the browser's own process runs from, as /proc shows it.
// `window`: its window class, for wmctrl.
const KNOWN={
 'com.google.Chrome':{name:'Google Chrome (Flatpak)',folder:'.var/app/com.google.Chrome/config/google-chrome',program:/^\/app\/.*\/chrome$/,window:/google-chrome/i},
 'com.opera.Opera':{name:'Opera (Flatpak)',folder:'.var/app/com.opera.Opera/config/opera',program:/^\/app\/.*\/opera$/,window:/opera/i},
 'snap:chromium':{name:'Chromium (Snap)',folder:'snap/chromium/common/chromium',program:/^\/snap\/chromium\/.*\/chrome$/,window:/chromium/i},
 'snap:brave':{name:'Brave (Snap)',folder:'snap/brave/current/.config/BraveSoftware/Brave-Browser',program:/^\/snap\/brave\/.*\/brave$/,window:/brave/i},
};
const wanted=(process.env.BLANC_INSTALLED_BROWSERS??'').split(',').filter(Boolean);
if(process.platform!=='linux'||process.env.BLANC_DISPOSABLE_MACHINE!=='1'||!wanted.length||wanted.some(id=>!KNOWN[id])){
 result.result='blocked-environment';result.reason='needs a disposable Linux machine and BLANC_INSTALLED_BROWSERS naming '+Object.keys(KNOWN).join(', ');finish();process.exit(1);}
const home=os.homedir(),started=[];
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-import-installed-'));
const browsers=wanted.map(id=>({id,snap:id.startsWith('snap:'),tag:id.replace(/^.*[:.]/,'').toLowerCase(),...KNOWN[id]})).map(b=>({...b,at:path.join(home,b.folder)}));
const server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>Page ${q.headers.host.split('.localhost')[0]}</title><p>Local synthetic page</p>`);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const port=server.address().port;
const until=async(read,what,seconds=40)=>{for(let i=0;i<seconds*4;i++){const value=await read();if(value)return value;await pause(250);}throw Error('Timeout waiting for '+what);};
// The browser's own processes: helpers name a --type.
const processes=b=>fs.readdirSync('/proc').filter(p=>/^\d+$/.test(p)).filter(pid=>{
 try{const line=fs.readFileSync(`/proc/${pid}/cmdline`,'utf8');return b.program.test(line.split(/[\0 ]/)[0])&&!line.includes('--type=');}catch{return false;}}).map(Number);
const lock=b=>{try{return fs.readlinkSync(path.join(b.at,'SingletonLock'));}catch{return null;}};
const sessions=b=>{try{return fs.readdirSync(path.join(b.at,'Default','Sessions')).filter(n=>n.startsWith('Session_')).sort();}catch{return [];}};
const holds=(b,url)=>sessions(b).some(n=>fs.readFileSync(path.join(b.at,'Default','Sessions',n)).includes(url));
function open(b,urls){
 const env={...process.env};
 // A Snap asks the machine's own session manager for its scope, not this test's bus.
 if(b.snap&&'BLANC_OUTER_BUS' in process.env){if(process.env.BLANC_OUTER_BUS)env.DBUS_SESSION_BUS_ADDRESS=process.env.BLANC_OUTER_BUS;else delete env.DBUS_SESSION_BUS_ADDRESS;}
 const flags=['--no-first-run','--no-default-browser-check','--password-store=basic',...urls];
 const log=fs.openSync(path.join(out,b.tag+'.log'),'a');
 const child=b.snap?spawn('snap',['run',b.id.slice(5),...flags],{env,stdio:['ignore',log,log]}):spawn('flatpak',['--user','run',b.id,...flags],{env,stdio:['ignore',log,log]});
 fs.closeSync(log);started.push(child);
}
const gone=b=>until(()=>!processes(b).length,b.name+' to exit',20);
const windows=b=>execFileSync('wmctrl',['-lx'],{encoding:'utf8'}).split('\n').map(l=>l.split(/\s+/)).filter(c=>b.window.test(c[2]??'')).map(c=>c[0]);
// Closes the browser's windows, as a person does. A SIGTERM ends these
// browsers at once and leaves their lock behind, so it is no normal quit.
async function quit(b){
 let answered=0;
 for(let i=0;i<8&&processes(b).length;i++){
  const open=windows(b);
  if(i&&open.length){execFileSync('xdotool',['key','Return']);answered++;await pause(1000);} // "Close all tabs?", on Brave and Opera.
  for(const id of windows(b))try{execFileSync('wmctrl',['-i','-c',id]);}catch{}
  for(let n=0;n<10&&processes(b).length;n++)await pause(250);
 }
 if(answered)seen(b,'pressed Return while closing',answered);
 await gone(b);await until(()=>!lock(b),b.name+' to remove its lock',10);
}
async function kill(b){
 if(b.snap)for(const pid of processes(b))try{process.kill(pid,'SIGKILL');}catch{}
 else execFileSync('flatpak',['kill',b.id]);
 await gone(b);
}
const mine=(b,run)=>['one','two','three'].map(n=>({host:`${n}.${run}.${b.tag}.localhost`,url:`http://${n}.${run}.${b.tag}.localhost:${port}/`,title:`Page ${n}.${run}.${b.tag}`}));
const f=new NativeFixture(),w=createWorld(f),page=body=>importSheet(w,`async()=>{${body}}`);
// Opens Bring Your Tabs afresh and picks the browser, as a person would.
async function read(b,{afterQuit=false}={}){
 if(!afterQuit){
  await w.call('closeUtilitySurface').catch(()=>{});
  await w.api('openPage',['tab-import']);
  await w.waitFor(()=>page('return document.readyState==="complete"&&document.querySelectorAll(".tab-import-browser-btn").length>0;'),Boolean,'the browser cards',15000);
  const card=b.name.replace(/ \(.*/,'');
  await page(`[...document.querySelectorAll('.tab-import-browser-btn')].find(e=>e.textContent.includes(${JSON.stringify(card)})).click();return true;`);
  await w.waitFor(()=>page(`return [...document.querySelectorAll('.tab-import-source-btn')].length;`),n=>n===1,b.name+'\'s one profile',10000);
  await page(`document.querySelector('.tab-import-source-btn').click();return true;`);
 }else await page(`document.querySelector('#tabImportSourceRecovery button').click();return true;`);
 return w.waitFor(()=>page(`
  if(document.querySelector('[data-step-panel="tabs"]')?.hidden===false&&!document.getElementById('tabImportContinueToOrganize').disabled)
   return {tabs:[...document.querySelectorAll('#tabImportTabsList .title')].map(el=>el.textContent)};
  const s=document.getElementById('tabImportStatus').textContent,gate=document.getElementById('tabImportSourceRecovery');
  if(!gate.hidden&&!${afterQuit})return {gate:gate.textContent};
  return s&&!s.endsWith('…')?{status:s}:null;`),Boolean,'an answer about '+b.name,20000);
}
const seen=(b,state,value)=>{(result.observed[b.name]??={})[state]=value;};
// A browser saves an open tab's address at once and its title later, often not
// before it quits; until then Blanc names the tab by its site. So each page
// has a site of its own.
const expectTabs=(b,run,answer)=>assert.deepEqual(mine(b,run).filter(r=>!answer.tabs?.includes(r.title)&&!answer.tabs?.includes(r.host)),[],`${b.name} ${run}: ${JSON.stringify(answer)}`);
try{
 // Each browser's first run makes its profile; its bookmarks go in while it is closed.
 for(const b of browsers){
  assert.deepEqual(processes(b),[],b.name+' is already running');
  open(b,['about:blank']);
  await until(()=>['Local State','Default/Preferences'].every(file=>fs.existsSync(path.join(b.at,file))),b.name+'\'s profile in '+b.folder);
  await until(()=>sessions(b).length&&processes(b).length,b.name+'\'s session');await pause(3000);await quit(b);
  fs.writeFileSync(path.join(b.at,'Default','Bookmarks'),JSON.stringify({version:1,roots:{
   bookmark_bar:{type:'folder',name:'Bookmarks bar',children:[{type:'url',name:'Bar '+b.tag,url:`https://${b.tag}-bar.example/`},{type:'folder',name:'Reading',children:[{type:'url',name:'Nested '+b.tag,url:`https://${b.tag}-nested.example/`}]}]},
   other:{type:'folder',name:'Other bookmarks',children:[]},synced:{type:'folder',name:'Mobile bookmarks',children:[]}}}));
  open(b,mine(b,'first').map(r=>r.url));
 }
 for(const b of browsers)await until(()=>mine(b,'first').every(r=>holds(b,r.url)),b.name+' to save its three tabs');

 // Blanc runs as a person's would: the account's own home, no stand-in.
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false,personHome:{home,config:path.join(home,'.config')}});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();

 // 1. Open.
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page('return document.readyState==="complete"&&!!window.bowserPages?.tabImport;'),Boolean,'the Bring Your Tabs sheet',10000);
 const listed=await page('return window.bowserPages.tabImport.sources();');result.observed.listed=listed;
 for(const b of browsers)assert.equal(listed.sources.filter(s=>s.browser===b.name).length,1,b.name+' in '+JSON.stringify(listed));
 for(const b of browsers){
  assert.ok(processes(b).length&&lock(b),b.name+' should be open');
  const answer=await read(b);seen(b,'open',{...answer,lock:lock(b)});expectTabs(b,'first',answer);
 }
 result.checks.push('Bring Your Tabs lists '+browsers.map(b=>b.name).join(' and ')+' and reads the tabs each has open while it runs');

 // 2. Killed: the finished session is still read. With a newer one cut short,
 // a Snap is known to be gone, and a Flatpak, whose lock cannot be checked
 // from outside its sandbox, is asked to quit.
 for(const b of browsers){
  await kill(b);
  const answer=await read(b);seen(b,'killed',{...answer,lock:lock(b)});expectTabs(b,'first',answer);
  const newest=sessions(b).at(-1),next=path.join(b.at,'Default','Sessions','Session_'+(BigInt(newest.slice(8))+1n));
  fs.writeFileSync(next,fs.readFileSync(path.join(b.at,'Default','Sessions',newest)).subarray(0,64));
  const cut=await read(b);seen(b,'killed, newest session cut short',{...cut,sessions:sessions(b).length});
  if(b.snap)assert.ok(cut.status&&!cut.gate,JSON.stringify(cut));else assert.ok(cut.gate?.includes(b.name.replace(/ \(.*/,'')),JSON.stringify(cut));
  if(cut.gate)seen(b,'killed, after choosing the prompt\'s button',await read(b,{afterQuit:true}));
 }
 result.checks.push('after a kill the last finished session is read; with a newer one cut short, '+(browsers.some(b=>b.snap)?'a Snap is known to be gone and its unfinished session is reported':'a Flatpak, whose leftover lock cannot be checked, asks for the browser to be quit'));

 // 3. Opened again and quit normally.
 // After a crash Chromium saves nothing until the person closes its restore
 // prompt or opens a window (ExitTypeService), so this opens one and closes it.
 for(const b of browsers){
  open(b,mine(b,'second').map(r=>r.url));
  const [id]=await until(()=>{const ids=windows(b);return ids.length&&ids;},b.name+'\'s window');await pause(3000);
  for(let i=0;i<3&&!mine(b,'second').every(r=>holds(b,r.url));i++){execFileSync('wmctrl',['-i','-a',id]);await pause(500);
   execFileSync('xdotool',['key','ctrl+n']);await pause(2500);if(windows(b).length>1)execFileSync('xdotool',['key','ctrl+w']);await pause(3500);}
  await until(()=>mine(b,'second').every(r=>holds(b,r.url)),b.name+' to save its new tabs');await pause(1000);await quit(b);
  const answer=await read(b);seen(b,'quit',{...answer,lock:lock(b)});expectTabs(b,'second',answer);
 }
 result.checks.push('opened again and quit normally, each browser leaves no lock and its last tabs are read');
 await w.call('closeUtilitySurface').catch(()=>{});

 // 4. Favorites, from the Bookmarks file each browser has read back.
 const before=(await w.snapshot()).tabs.length;
 assert.equal(await w.native('previewPageCommand',['bookmarks']),true);
 const state=await w.waitForState(x=>x.tabs.length===before+1&&x.tabs.find(t=>t.id===x.activeTabId)?.url==='blanc://bookmarks/',{timeout:10000});
 await w.waitFor(()=>w.call('favoritesPageReady'),Boolean,'the Favorites tab to load',10000);
 const favorites=await tabPage(w,String(state.activeTabId));
 const offered=await favorites.evalExpression('window.bowserPages.bookmarks.browserSources()');
 for(const b of browsers){
  seen(b,'rewrote its bookmarks',!!JSON.parse(fs.readFileSync(path.join(b.at,'Default','Bookmarks'),'utf8')).checksum);
  const source=offered.sources.filter(s=>s.browser===b.name);assert.equal(source.length,1,JSON.stringify(offered));
  const imported=await favorites.evalExpression(`window.bowserPages.bookmarks.importBrowser(${JSON.stringify(source[0].id)})`);
  assert.equal(imported.error,undefined,JSON.stringify(imported));
  const saved=(await w.api('listFavorites')).filter(i=>i.url.includes(b.tag+'-')).map(i=>[i.url,i.folder??null]);
  seen(b,'favorites',saved);
  assert.deepEqual(saved.map(([url])=>url).sort(),[`https://${b.tag}-bar.example/`,`https://${b.tag}-nested.example/`],JSON.stringify(imported));
 }
 result.checks.push('the Favorites import offers each one and brings its two bookmarks');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result='fail';result.error=String(error.stack).slice(0,4000);process.exitCode=1;
 try{result.windows=execFileSync('wmctrl',['-lx'],{encoding:'utf8'}).split('\n');}catch{}
 for(const b of browsers)seen(b,'at the failure',{processes:processes(b).length,lock:lock(b),sessions:sessions(b)});
}
finally{
 for(const b of browsers)for(const pid of processes(b))try{process.kill(pid,'SIGKILL');}catch{}
 for(const child of started)child.kill('SIGKILL');
 server.closeAllConnections();server.close();
 const exit=await f.close().catch(error=>({code:String(error)}));if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});finish();
}
