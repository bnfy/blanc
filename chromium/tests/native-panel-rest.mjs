// The ⌘L panel holds still under a resting pointer. Blanc Beta 2.0.0-beta.14
// rebuilt every row of the open panel about once a second: each Shared Spaces
// pass (DesktopSpaces::Library) saved and announced the Spaces list whether
// or not it had changed, and the panel rebuilt its rows for each announcement,
// so the row under the pointer was replaced and its highlight flickered.
//   node chromium/tests/native-panel-rest.mjs <runtime-config.json> <out>
// Checks, over four seconds with the pointer resting on a grouped tab row:
// the row under the pointer is never replaced, and an unchanged Spaces list
// is never announced. Moves are simulated (the Studio's SSH session may not
// post real events); a real mouse moving over the test window meanwhile
// sends its own, so the window is moved clear of the real pointer first.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {avoidRealPointer} from './lib/real-pointer.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-panel-rest-'));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const REST_MS=4000;
const OV="document.getElementById('overlay').contentDocument";
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==="1"});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 f.server.removeAllListeners('request');
 f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>Rest ${q.url.slice(1)}</title><body></body>`);});
 const ids=[];for(const p of ['a','b','c','d'])ids.push(await w.call('openTab',f.base+'/'+p));
 for(const id of ids.slice(0,2))await w.call('groupTabByName',id,'Work');
 await (await tabPage(w,ids.at(-1))).bringToFront();
 await w.waitFor(()=>w.snapshot(),s=>s.windowActive===true,'the test window in front',4000);
 result.realPointer=await avoidRealPointer(f);
 await w.hostEval('window.BlancPrototypeHost.api.openIsland()');
 const row=await w.waitFor(()=>w.hostEval(`(()=>{const d=${OV},fr=document.getElementById('overlay').getBoundingClientRect();
  const row=[...(d?.querySelectorAll('#islandList .island-group-band .island-row.tab-row')??[])].find(r=>r.textContent.includes('Rest b'));
  if(!row)return null;const b=row.getBoundingClientRect();return {x:fr.x+b.x+b.width*0.35,y:fr.y+b.y+b.height/2};})()`),Boolean,'the grouped row',4000);
 const move=(x,y)=>f.host.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:Math.round(x),y:Math.round(y),button:'none',buttons:0});
 await move(row.x-40,row.y);await move(row.x,row.y);
 await w.waitFor(()=>w.hostEval(`!!${OV}.querySelector('.island-row:hover')?.textContent.includes('Rest b')`),Boolean,'the row\'s hover',2000);
 // Let the panel's own opening data land, then watch.
 await pause(800);
 await w.hostEval(`(()=>{const d=${OV},win=d.defaultView,log=win.__panelRest={replaced:0,rebuilds:0,announced:0,unhovered:0};
  log.row=d.querySelector('.island-row:hover');log.events=[];const t0=performance.now(),at=()=>Math.round(performance.now()-t0);
  for(const name of ['onTabsUpdated','onRemoteTabsUpdated','onSentToThisDeviceUpdated','onBangsChanged','onWorkspacesUpdated'])win.browserAPI[name](()=>{if(!log.done)log.events.push([name,at()]);});
  new win.MutationObserver(m=>{const n=m.filter(r=>r.target.id==='islandList'&&r.removedNodes.length).length;if(n)log.events.push(['rebuild',at()]);log.rebuilds+=n;}).observe(d.getElementById('islandList'),{childList:true});
  const host=window.BlancPrototypeHost,announce=host.spacesChanged;log.restore=()=>{host.spacesChanged=announce;};
  host.spacesChanged=(...a)=>{log.announced++;return announce(...a);};
  const tick=()=>{if(log.done)return;const now=d.querySelector('.island-row:hover');if(!now)log.unhovered++;else if(now!==log.row){log.replaced++;log.row=now;}win.requestAnimationFrame(tick);};tick();})()`);
 const spaces=()=>w.hostEval('window.BlancPrototypeHost.api.listWorkspaces().then(p=>JSON.stringify(p))').catch(()=>null);
 const before=await spaces();
 await pause(REST_MS);
 const log=await w.hostEval(`(()=>{const l=${OV}.defaultView.__panelRest;l.done=true;l.restore();return {replaced:l.replaced,rebuilds:l.rebuilds,announced:l.announced,unhovered:l.unhovered,events:l.events};})()`);
 const after=await spaces();
 result.rest={ms:REST_MS,...log,spacesUnchanged:before!==null&&before===after};
 const shot=await f.host.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'rest.png'),Buffer.from(shot.data,'base64'));
 assert.equal(log.rebuilds,0,`the panel's rows were rebuilt ${log.rebuilds} times while nothing changed`);
 assert.equal(log.replaced,0,`the row under the pointer was replaced ${log.replaced} times`);
 assert.equal(log.unhovered,0,`the row lost its hover in ${log.unhovered} frames`);
 result.checks.push(`the row under a resting pointer stayed the same, hovered element for ${REST_MS / 1000} s`);
 assert.ok(result.rest.spacesUnchanged,'the Spaces list did not change during the rest');
 assert.equal(log.announced,0,`an unchanged Spaces list was announced ${log.announced} times`);
 result.checks.push('an unchanged Spaces list was not announced');
 // After resting on a tab, typing must hand selection back to the keyboard.
 // Exercise the real overlay and scroll port, including a wrap past the fold.
 const input=w.frame('overlay').locator('#addressInput');
 await input.evaluate(e=>{e.focus();e.select();});
 await f.host.send('Input.insertText',{text:'/'});
 const selection=()=>w.hostEval(`(()=>{const d=${OV},list=d.getElementById('islandList');
  const rows=[...list.querySelectorAll('.command-row')],active=rows.find(r=>r.classList.contains('active'));
  if(!active)return null;
  const r=active.getBoundingClientRect(),port=list.getBoundingClientRect();
  return {index:rows.indexOf(active),count:rows.length,visible:r.top>=port.top-1&&r.bottom<=port.bottom+1,
    target:list.querySelectorAll('.row-enter').length===1&&!!active.querySelector('.row-enter'),
    focused:d.activeElement.id==='addressInput'};})()`);
 const chosen=async index=>w.waitFor(selection,s=>s&&s.index===(index<0?s.count-1:index)&&s.visible&&s.target&&s.focused,
   'command '+index+' visible with the Enter indicator and address focus',3000);
 await chosen(0);
 const widths=await w.frame('overlay').locator('.command-row .row-cmd').evaluateAll(
   pills=>pills.map(pill=>pill.getBoundingClientRect().width));
 assert.ok(new Set(widths).size>2,'command pills fit their individual labels');
 await input.press('ArrowUp');await chosen(-1);
 await input.press('ArrowDown');await chosen(0);
 await input.press('ArrowDown');await chosen(1);
 await f.host.send('Input.insertText',{text:'s'});await chosen(0);
 result.checks.push('commands wrap, scroll into view and reset on edits without moving focus');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
