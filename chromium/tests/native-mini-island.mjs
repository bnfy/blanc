// A mini window opens with its Island closed (owner, December 19, 2026): on
// its Start Page, where the first character typed opens the search with it,
// and on a link from another app.
//   node chromium/tests/native-mini-island.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver,nativeCall} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
import {runtimes} from './adapters/tabs.mjs';
import {checkLedger} from './lib/check-ledger.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const passed=checkLedger(result,['closed','focus','typing','early open','link']);
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-mini-island-'));
const snap=r=>nativeCall(r.cdp,'snapshot');
const runtimeOf=async id=>(await runtimes(w)).find(r=>r.id===id);
const island=r=>r.cdp.eval(`(()=>{const o=document.querySelector('#overlay'),input=o?.contentDocument?.getElementById('addressInput');
 return {ready:typeof window.BlancPrototypeHost?.open==='function'&&!!input,open:!!o&&!o.hidden,mode:o?.dataset.mode||null,typed:input?.value??null};})()`);
const ready=r=>w.waitFor(()=>island(r),state=>state.ready,'the mini window\'s Island');
// The old host opened the panel 50 ms after the panel page listened.
async function staysClosed(r,ms=3000){
 await ready(r);
 for(const end=Date.now()+ms;Date.now()<end;){const state=await island(r);assert.equal(state.open,false,'the Island opened by itself: '+JSON.stringify(state));await new Promise(resolve=>setTimeout(resolve,50));}
}
const closeWindow=r=>nativeCall(r.cdp,'previewPageCommand',['closeWindow'],null,1000).catch(e=>{if(!/closed|timed out/i.test(e.message))throw e;});
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:config.diskAssets!==false});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();

 const mini=await runtimeOf(await w.call('openMiniWindow'));
 await staysClosed(mini);
 passed('closed: a new mini window on its Start Page keeps its Island closed');
 const start=await tabPage(w,(await snap(mini)).tabs[0].id);
 result.focus=await start.evaluate(()=>({focused:document.hasFocus(),onBody:document.activeElement===document.body}));
 assert.deepEqual(result.focus,{focused:true,onBody:true});
 passed('focus: its Start Page has the keyboard');
 await start.keyboard.press('b');
 await w.waitFor(()=>island(mini),state=>state.open&&state.typed==='b','the search opened by typing');
 passed('typing: the first character typed opens the search with it');
 await closeWindow(mini);

 // Asked for as soon as the window exists, the panel still gets its lists.
 await w.call('openTab',f.base+'/mini-island-tab');
 const early=await runtimeOf(await w.call('openMiniWindow'));
 await w.waitFor(()=>early.cdp.eval("typeof window.BlancPrototypeHost?.open==='function'"),Boolean,'the mini window\'s host');
 await early.cdp.eval('Promise.resolve(window.BlancPrototypeHost.open(true)).then(()=>true)');
 await w.waitFor(()=>early.cdp.eval("document.querySelector('#overlay').contentDocument.querySelectorAll('.island-row').length"),count=>count>0,'the panel\'s rows');
 assert.equal((await island(early)).mode,'panel');
 passed('early open: the Island opened at once still lists its rows');
 await closeWindow(early);

 assert.equal(await w.native('setMiniWindowLinks',[true]),true);
 const url=f.base+'/mini-island-link';
 assert.equal(await w.native(process.platform==='darwin'?'systemOpenURL':'externalLink',[url]),true);
 const holder=(await w.waitFor(()=>w.call('windowRuntimes'),rs=>rs.some(r=>r.mini&&r.tabs.some(t=>t.url===url&&!t.isLoading)),'the link to open')).find(r=>r.mini&&r.tabs.some(t=>t.url===url));
 await staysClosed(await runtimeOf(holder.id));
 passed('link: a link from another app opens in a mini window with its Island closed');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
