// N20 across Blanc's own restart: a blanc-import: link that waits for the
// first launch's import goes to the relaunched browser. Here Settings'
// relaunch stands in for the import's (a test launch's import never restarts
// by itself); both carry the link and restart the same way, through each
// system's own relauncher. The relaunched browser has the real relay, which
// this fixture's resolver refuses, so its sheet says so.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {readSettings} from './adapters/commands.mjs';
import {makeHandoff} from './lib/handoff-fixture.mjs';
import {makeImportSource} from './lib/profile-import-fixture.mjs';
import {connect,pause,waitFor} from './lib/cdp.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[]},parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-handoff-restart-'));
const strings=JSON.parse(fs.readFileSync(new URL('../blanc/fork-strings.json',import.meta.url)));
const {userData}=makeImportSource(parent,folder=>fs.unlinkSync(path.join(folder,'session.json')));
const f=new NativeFixture(),w=createWorld(f);
// The browser processes on this profile, with their command lines (no helpers).
const browsers=()=>execFileSync('ps',['-axww','-o','pid=,command='],{encoding:'utf8',maxBuffer:1<<26}).split('\n')
 .filter(l=>l.includes('--user-data-dir='+f.profile)&&l.trim().replace(/^\d+ /,'').startsWith(config.executable)&&!l.includes('--type='))
 .map(l=>({pid:parseInt(l,10),line:l}));
const row=()=>w.waitFor(()=>readSettings(w,(_,d)=>{const s=d.find('#blancImportStatus');return s?.getBoundingClientRect().height?s.textContent.trim():null;}),
 t=>t===strings['settings.profileImport.running'].en,'the import row',45000);
const sheet=()=>f.host.eval(`(()=>{const frame=[...document.querySelectorAll('iframe')].find(f=>!f.hidden&&/pages\\/tab-handoff\\.html/.test(f.src));
 const d=frame?.contentDocument,e=d?.getElementById('error');return d?.readyState==='complete'&&e&&!e.hidden?e.textContent.trim():null;})()`);
const relaunch=()=>readSettings(w,()=>{chrome.send('blancSettingsRelaunch',['handoff-restart']);return true;});
async function attach(before){
 const file=path.join(f.profile,'DevToolsActivePort');
 await waitFor(async()=>f.exit&&browsers().some(b=>b.pid!==before),Boolean,'the browser to come back',45000);
 await waitFor(async()=>{try{f.port=+fs.readFileSync(file,'utf8').split('\n')[0];return (await fetch(`http://127.0.0.1:${f.port}/json/version`)).ok;}catch{return false;}},Boolean,'its debug port',30000);
 const api=`http://127.0.0.1:${f.port}/json/`;f.targets=()=>fetch(api+'list').then(r=>r.json());
 f.browser=await connect(await (await fetch(api+'version')).json());f.connections.push(f.browser);
 const host=(await waitFor(f.targets,ts=>ts.some(t=>t.url.includes('/host.html')),'the Island',30000)).find(t=>t.url.includes('/host.html'));
 f.host=await connect(host);f.connections.push(f.host);
 f.snapshot=()=>f.host.eval('window.BlancPrototypeHost.api.getAllTabs()');
 await waitFor(f.snapshot,s=>s.blockerHealth==='ready','blocker');await installDriver(f.host);
}
// A relaunched browser is not this process's child: ask it to quit, then stop only it.
async function quit(){
 try{await f.browser?.send('Browser.close');}catch{}
 for(let i=0;i<80&&browsers().length;i++)await pause(250);
 for(const b of browsers()){result.leftRunning=true;process.kill(b.pid,'SIGKILL');}
 for(const c of f.connections)try{c.close();}catch{}
 f.connections=[];f.browser=null;
}
let second=null;
try{
 if(process.platform==='win32')throw Object.assign(Error('windows-handoff-registration.mjs checks the restart on Windows'),{code:'BLANC_ENVIRONMENT_STOP'});
 f.extraArgs=['--blanc-test-replacement-import','--blanc-test-import-running','--blanc-test-import-source='+userData];
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));
 await row();
 const h=makeHandoff();assert.equal(await w.native('queueTabHandoff',[h.link,f.base]),true);await pause(2000);assert.equal(await sheet(),null);
 const first=browsers();assert.equal(first.length,1,JSON.stringify(first));assert.ok(!first[0].line.includes('--blanc-handoff-link'));
 fs.rmSync(path.join(f.profile,'DevToolsActivePort'),{force:true});
 await relaunch();await attach(first[0].pid);
 second=browsers();assert.equal(second.length,1,JSON.stringify(second));
 assert.ok(second[0].line.includes('--blanc-handoff-link=blanc-import:')&&second[0].line.includes('id='+h.id),'expected the link on the relaunched browser');
 result.checks.push('the relaunched browser is given the waiting link');
 await row();await pause(2000);assert.equal(await sheet(),null,'expected the link to wait for the import again');
 await f.host.eval(`document.getElementById('settingsSheetClose').click()`);
 result.message=await w.waitFor(sheet,Boolean,'the sheet after the restart',20000);
 assert.ok(!(await w.snapshot()).tabs.some(t=>t.url.startsWith('blanc-import')));
 result.checks.push('the link shows after the restart, once the import\'s Settings sheet closes');

 // The link was used: another restart must not repeat it.
 await f.host.eval(`window.BlancPrototypeHost.closeSheet()`);await pause(500);
 await f.host.eval(`window.BlancPrototypeHost.api.openPage('settings')`);
 await w.waitFor(()=>readSettings(w,()=>true),Boolean,'Settings to open again',15000);
 const exits=second[0].pid;fs.rmSync(path.join(f.profile,'DevToolsActivePort'),{force:true});
 await relaunch();
 await waitFor(async()=>browsers().length===1&&browsers()[0].pid!==exits,Boolean,'the second restart',45000);
 assert.ok(!browsers()[0].line.includes('--blanc-handoff-link'),'expected the used link not to be carried again');
 result.checks.push('a later restart does not carry the used link again');
 await attach(exits);await assertRendering(e=>f.host.eval(e));

 // The Mac gets a link from the system, not as an argument: with Blanc
 // closed, ask the system to open one in this app.
 if(process.platform==='darwin'){
  await quit();fs.rmSync(path.join(f.profile,'DevToolsActivePort'),{force:true});
  const cold=makeHandoff(),app=config.executable.slice(0,config.executable.indexOf('.app/')+4);
  execFileSync('/usr/bin/open',['-n','-a',app,cold.link,'--args',...f.flags,...f.extraArgs]);
  await attach(0);assert.ok(!browsers()[0].line.includes('blanc-import'),'expected the link from the system, not the command line');
  await row();await pause(2000);assert.equal(await sheet(),null,'expected the link to wait for the import');
  await f.host.eval(`document.getElementById('settingsSheetClose').click()`);
  await w.waitFor(sheet,Boolean,'the sheet for the link the system opened',20000);
  result.checks.push('a link the Mac opens Blanc with waits for the import and shows when Settings closes');
 }
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 if(f.profile){
  await quit();
  if(result.leftRunning&&result.result==='pass'){result.result='fail';process.exitCode=1;}
  const log=path.join(f.directory??'','browser.log');if(f.directory&&fs.existsSync(log))fs.copyFileSync(log,path.join(out,'browser.log'));
 }
 f.exit??={code:null};if(f.connections)await f.close();
 fs.rmSync(parent,{recursive:true,force:true,maxRetries:10,retryDelay:300});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
