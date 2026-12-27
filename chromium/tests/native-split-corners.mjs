// Split View's corner labels follow the focused pane: the focused pane's corner
// holds only its × and the other one names its site, both ways and back again.
// Chromium moves its active pane without a new layout, and the corners' sizes
// come from that layout, so they once kept the first pane's sizes for good.
//   node chromium/tests/native-split-corners.mjs <runtime-config.json> <out>
// CAPTURE=1 pictures the window with each pane focused (screencapture, so on
// the Mac it needs a Terminal session, not plain SSH).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
import {windowRect,captureRect} from './lib/screen-capture.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[],states:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-split-corners-'));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// The focused corner (blanc_prototype_ui.cc AdjustSplitLayout).
const FOCUSED=37;
const loaded=async name=>{const id=await w.call('openTab',f.base+'/'+name);
 await w.waitForState(s=>s.tabs.some(t=>t.id===id&&!t.loading));return id;};
const corners=()=>w.hostEval(`[...document.querySelectorAll('#splitHeaders .split-pane-header')].map(pane=>{
 const title=pane.querySelector('.split-pane-title'),label=title.querySelector('span')??title,r=pane.getBoundingClientRect();
 return {width:Math.round(r.width),active:pane.dataset.active==='true',site:title.hidden?'':title.textContent.trim(),
  whole:title.hidden||label.scrollWidth<=label.clientWidth};})`);
const placed=(list,at)=>list.length===2&&list.every((c,i)=>c.active===(i===at)&&(i===at?c.width===FOCUSED&&!c.site:c.width>FOCUSED&&!!c.site&&c.whole));
async function picture(name){
 if(process.env.CAPTURE!=='1')return;
 const file=path.join(out,name+'.png');
 if(process.platform!=='darwin')return captureRect(await windowRect(f),file);
 const scale=await f.host.eval('devicePixelRatio'),r=await windowRect(f);
 execFileSync('/usr/sbin/screencapture',['-x','-R',[r.left,r.top,r.width,r.height].map(n=>Math.round(n/scale)).join(','),file]);
}
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==='1'});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const a=await loaded('split-a'),b=await loaded('split-b');
 assert.ok(await w.call('makeSplit',a,[b]));await w.call('activateTab',a);
 await w.waitForState(s=>s.activeTabId===a&&s.splits.some(x=>x.tabIds.join()===[a,b].join()));
 await (await tabPage(w,a)).bringToFront();
 for(const [name,at] of [['first-focused',0],['second-focused',1],['first-again',0]]){
  const started=Date.now();
  await w.native('switchTab',[Number([a,b][at])]);
  await w.waitForState(s=>s.activeTabId===[a,b][at]);
  let list=await corners();
  while(!placed(list,at)&&Date.now()-started<3000){await pause(16);list=await corners();}
  const state={name,ok:placed(list,at),ms:Date.now()-started,corners:list};result.states.push(state);
  await pause(400);await picture(name);
 }
 for(const {name,ok,corners:list} of result.states)assert.ok(ok,`${name}: ${JSON.stringify(list)}`);
 result.checks.push('the focused corner shows only its × and the other names its whole site, with the first, the second and the first pane focused again');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
