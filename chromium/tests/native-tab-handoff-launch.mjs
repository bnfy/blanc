// N20 on Windows and Linux: the Bring Your Tabs extension's blanc-import:
// link reaches Blanc as a launch argument, from the system's handler for the
// link type (patch 0120's HandOffTabLinks). Chromium's own command-line tabs
// drop it, so before this the launch just opened a window. The Mac receives
// the link from the system instead (native-tab-handoff.mjs covers the sheet).
// The relay is this test's own server on 127.0.0.1; nothing reaches the
// network.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {makeHandoff} from './lib/handoff-fixture.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tab-handoff-launch-'));
const relay={records:new Map(),log:[]};
const serve=(q,r)=>{
 const claim=/^\/v1\/handoffs\/([A-Za-z0-9_-]+)\/claim$/.exec(q.url);
 if(!claim){r.writeHead(200,{'content-type':'text/html'});r.end(`<title>${q.url.slice(1)}</title><p>${q.url}</p>`);return;}
 relay.log.push(claim[1]);
 const record=relay.records.get(claim[1]);
 if(q.method!=='POST'||!record){r.writeHead(404);r.end();return;}
 relay.records.delete(claim[1]);r.writeHead(200,{'content-type':'application/json'});r.end(record.reply);
};
const put=options=>{const h=makeHandoff(options);relay.records.set(h.id,{reply:h.reply});return h;};
const sheet=()=>f.host.eval(`(()=>{const frame=[...document.querySelectorAll('iframe')].find(f=>!f.hidden&&/pages\\/tab-handoff\\.html/.test(f.src));
 const d=frame?.contentDocument;if(!d||d.readyState!=='complete'||!d.getElementById('summary'))return null;
 const text=id=>{const e=d.getElementById(id);return e&&!e.hidden?e.textContent.trim():null;};
 return {error:text('error'),rows:d.getElementById('list').hidden?[]:[...d.querySelectorAll('.tab-handoff-row')].map(r=>r.querySelector('.title').textContent)};})()`);
const press=id=>w.hostEval(`(()=>{const frame=[...document.querySelectorAll('iframe')].find(f=>/pages\\/tab-handoff\\.html/.test(f.src));frame.contentDocument.getElementById(${jsLiteral(id)}).click();return true;})()`);
const shown=(ok,what)=>w.waitFor(sheet,s=>s&&ok(s),what,15000);
const gone=()=>w.waitFor(sheet,s=>s===null,'the handoff sheet to close',8000);
const windows=async()=>(await f.targets()).filter(t=>t.url.includes('/host.html')).length;
const urls=async()=>(await w.snapshot()).tabs.map(t=>t.url);
// A second launch on the running browser's profile, as the system's handler
// for the link type makes one: it hands its arguments over and exits.
const launchWith=(...given)=>new Promise((resolve,reject)=>{
 const child=spawn(config.executable,[...f.flags,...given],{stdio:'ignore',env:f.launchEnv});
 const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('the second launch did not exit'));},30000);
 child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);resolve(code);});
});
try{
 if(process.platform==='darwin')throw Object.assign(Error('the Mac receives the link from the system, not as a launch argument'),{code:'BLANC_ENVIRONMENT_STOP'});
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 f.server.removeAllListeners('request');f.server.on('request',serve);
 // Point this launch's handoff at the stand-in relay (the hook's only use here), and put that sheet away.
 const first=put({tabs:[{url:f.base+'/first',title:'First',active:true}]});
 assert.equal(await w.native('queueTabHandoff',[first.link,f.base]),true);
 await shown(s=>s.rows.length===1,'the first sheet');await press('cancel');await gone();

 // 1. Into a running Blanc: the sheet, and no other window or tab.
 const before={windows:await windows(),urls:await urls()};
 let h=put({tabs:[{url:f.base+'/from-launch',title:'From launch',active:true},{url:f.base+'/second',title:'Second'}]});
 await launchWith(h.link);
 let s=await shown(s=>s.rows.length===2,'the sheet for a link given to a second launch');
 assert.deepEqual(s.rows,['From launch','Second']);
 assert.equal(await windows(),before.windows,'expected no other window');
 assert.deepEqual(await urls(),before.urls,'expected nothing opened before the person chooses, and the link never a tab');
 assert.deepEqual(relay.log.filter(id=>id===h.id),[h.id],'expected one claim');
 await press('accept');await gone();
 await w.waitForState(x=>x.tabs.some(t=>t.url===f.base+'/from-launch')&&x.tabs.some(t=>t.url===f.base+'/second'),{timeout:10000});
 result.checks.push('a blanc-import: link given to a second launch shows the handoff sheet in the running Blanc, opens no other window, and its tabs open when accepted');

 // 2. Beside a web address: the address opens as it always did, and the sheet shows too.
 h=put({tabs:[{url:f.base+'/with-page',title:'With a page',active:true}]});
 await launchWith(h.link,f.base+'/beside');
 s=await shown(s=>s.rows.length===1&&s.rows[0]==='With a page','the sheet beside a web address');
 await w.waitForState(x=>x.tabs.some(t=>t.url===f.base+'/beside'),{timeout:10000});
 assert.ok(!(await urls()).some(url=>url.startsWith('blanc-import')),'expected the link never a tab');
 await press('cancel');await gone();
 result.checks.push('a launch that names the link and a web address opens the address and shows the sheet');

 // 3. A link that starts Blanc waits for the first window. A fresh process
 // has the real relay, which this fixture's resolver refuses, so the sheet
 // that proves the link arrived is the one saying the handoff is unavailable.
 h=put({tabs:[{url:f.base+'/cold',title:'Cold',active:true}]});
 await f.stop();f.extraArgs=[h.link];await f.start();f.extraArgs=[];await installDriver(f.host);
 s=await shown(s=>!!s.error,'the sheet for a link that started Blanc');
 assert.deepEqual(s.rows,[]);
 assert.ok(!relay.log.includes(h.id),'expected no claim at the stand-in: a fresh process uses the real relay');
 assert.ok(!(await urls()).some(url=>url.startsWith('blanc-import')),'expected the link never a tab');
 result.checks.push('a link that starts Blanc is kept until its first window opens, then shown');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0&&result.result!=='blocked-environment'){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
