// The Mac: a link another app opens while Blanc is closed starts Blanc, brings
// back the last session and opens the link beside it. The session restore used
// to run before the app had launched, so macOS found nothing of Blanc's to take
// the link and passed it to the default browser (patch 0167). The system
// delivers the link, so each launch goes through `open`, as a click does. On a
// build with that fault the links open in this Mac's default browser instead.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {NativeFixture} from './lib/fixture.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {connect,pause,waitFor} from './lib/cdp.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[]},parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-startup-link-'));
const f=new NativeFixture(),app=config.executable.slice(0,config.executable.indexOf('.app/')+4);
const browsers=()=>execFileSync('ps',['-axww','-o','pid=,command='],{encoding:'utf8',maxBuffer:1<<26}).split('\n')
 .filter(l=>l.includes('--user-data-dir='+f.profile)&&l.trim().replace(/^\d+ /,'').startsWith(config.executable)&&!l.includes('--type=')).map(l=>parseInt(l,10));
// Opened by the system, the browser is not this process's child.
async function open(...links){
 const file=path.join(f.profile,'DevToolsActivePort');fs.rmSync(file,{force:true});
 execFileSync('/usr/bin/open',['-n','-a',app,...links,'--args',...f.flags]);
 await waitFor(async()=>{try{f.port=+fs.readFileSync(file,'utf8').split('\n')[0];return (await fetch(`http://127.0.0.1:${f.port}/json/version`)).ok;}catch{return false;}},Boolean,'the debug port',30000);
 f.targets=()=>fetch(`http://127.0.0.1:${f.port}/json/list`).then(r=>r.json());
 f.browser=await connect(await (await fetch(`http://127.0.0.1:${f.port}/json/version`)).json());f.connections.push(f.browser);
 // The links open and the restored tabs settle; then nothing more may go.
 await waitFor(f.targets,ts=>ts.some(t=>t.url.includes('/host.html')),'the Island',30000);await pause(3000);
 const hosts=(await f.targets()).filter(t=>t.url.includes('/host.html')),windows=[];
 for(const target of hosts){const host=await connect(target);f.connections.push(host);f.host=host;
  windows.push((await host.eval('window.BlancPrototypeHost.api.getAllTabs()')));}
 return windows.map(s=>({urls:s.tabs.map(t=>t.url.replace(f.base,'').replace(/^file:.*\//,'file:')),active:s.tabs.find(t=>t.id===s.activeTabId)?.url.replace(f.base,'').replace(/^file:.*\//,'file:')}));
}
async function quit(){
 if(f.process&&!f.exit){await f.stop();return;}
 try{await f.browser?.send('Browser.close');}catch{}
 for(let i=0;i<80&&browsers().length;i++)await pause(250);
 for(const pid of browsers()){result.leftRunning=true;process.kill(pid,'SIGKILL');}
 for(const c of f.connections)try{c.close();}catch{}
 f.connections=[];f.browser=null;
}
const check=async(name,links,expected)=>{const windows=await open(...links);result.last={name,windows};assert.deepEqual(windows,[expected],name);result.checks.push(name);};
// Several links given to an app that is not running arrive in either order.
const checkPair=async(name,saved,links)=>{
 const windows=await open(...links.map(l=>f.base+l));result.last={name,windows};assert.equal(windows.length,1,name);
 const [{urls,active}]=windows;assert.deepEqual(urls.slice(0,saved.length),saved,name);
 assert.deepEqual(urls.slice(saved.length).sort(),[...links].sort(),name);assert.ok(links.includes(active),name);
 result.checks.push(name);return urls;
};
try{
 if(process.platform!=='darwin')throw Object.assign(Error('only the Mac takes links from the system after startup'),{code:'BLANC_ENVIRONMENT_STOP'});
 const page=path.join(parent,'saved page.html');fs.writeFileSync(page,'<title>Saved page</title>');
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await assertRendering(e=>f.host.eval(e));
 await quit();
 await check('a web link opens beside the last session',[f.base+'/one'],{urls:['/initial','/one'],active:'/one'});
 await quit();
 const tabs=await checkPair('two links open beside a session of two tabs',['/initial','/one'],['/two','/three']);
 await quit();
 await check('a local HTML file opens beside the last session',[page],{urls:[...tabs,'file:saved%20page.html'],active:'file:saved%20page.html'});
 await quit();
 await check('a start without a link only brings the last session back',[],{urls:[...tabs,'file:saved%20page.html'],active:'file:saved%20page.html'});
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 if(f.profile)await quit().catch(e=>{result.quit=String(e);});
 if(result.leftRunning&&result.result==='pass'){result.result='fail';process.exitCode=1;}
 f.exit??={code:null};if(f.connections)await f.close();
 fs.rmSync(parent,{recursive:true,force:true,maxRetries:10,retryDelay:300});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
