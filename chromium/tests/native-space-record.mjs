// A closed Space keeps what only its saved record holds. The Shared Spaces
// pass rewrites every closed Space's record about a second after it closes,
// with Sync on or off, and through 2.0.0-beta.25 it dropped a pinned tab's
// home address and an imported tab's title.
//   node chromium/tests/native-space-record.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver,nativeCall} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {runtimes} from './adapters/tabs.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {checkLedger} from './lib/check-ledger.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const passed=checkLedger(result,['closed record','reopened']);
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-space-record-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
const snap=r=>nativeCall(r.cdp,'snapshot');
const record=async id=>{const store=await w.native('importDebug',['records']);assert.equal(store.error,undefined);return store.records[id];};
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:config.diskAssets!==false});
 await installDriver(f.host);await visible();await w.reset();
 const home=f.base+'/space-record-home',away=f.base+'/space-record-away';
 const other=await w.call('openNewWindow'),id=await w.call('openTabInWindow',other,home);
 const r=(await runtimes(w)).find(x=>x.id===other);
 const api=(method,...args)=>r.cdp.eval(`window.BlancPrototypeHost.api[${jsLiteral(method)}](...${jsLiteral(args)})`);
 await nativeCall(r.cdp,'togglePinned',[Number(id)]);await api('setPinnedHome',String(id));
 await api('navigate',String(id),away);
 await w.waitFor(async()=>(await snap(r)).tabs.find(t=>String(t.id)===String(id)),t=>t?.url===away&&!t.isLoading&&t.pinned&&t.pinnedHomeUrl===home,'a pinned tab away from its home address');
 const saved=await w.call('workspaceActionInWindow',other,'save','Homes');assert.equal(saved.ok,true);
 const pinned=async()=>(await record(saved.workspaceId))?.tabs.find(t=>t.url===away);
 assert.equal((await pinned()).pinnedHomeUrl,home,'saved with its home address');
 await w.call('closeWindowRuntime',other);
 // Passes run about once a second; watch the record through several of them.
 const states=new Set();
 for(const end=Date.now()+8000;Date.now()<end;await new Promise(done=>setTimeout(done,100)))states.add((await pinned())?.pinnedHomeUrl??null);
 assert.deepEqual([...states],[home],'the home address stays while the Space is closed');
 assert.ok((await record(saved.workspaceId)).sharedCapture,'expected a Shared Spaces pass over the closed Space');
 passed('closed record: a closed Space keeps its pinned tab\'s home address through the Shared Spaces pass');

 const host=(await runtimes(w))[0];
 const opened=await host.cdp.eval(`window.BlancPrototypeHost.api.openWorkspace(${jsLiteral(saved.workspaceId)},{})`);
 assert.equal(opened?.ok,true,JSON.stringify(opened));
 const back=await w.waitFor(async()=>{for(const x of await runtimes(w)){const s=await snap(x);if(s.spaceName===saved.workspaceId)return s.tabs.find(t=>t.url===away)??null;}return null;},Boolean,'the Space reopened');
 assert.deepEqual([back.pinned,back.pinnedHomeUrl],[true,home]);
 passed('reopened: the pinned tab still returns to its home address');
 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
