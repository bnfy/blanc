// Native mouse/trackpad input, Settings and navigation boundaries.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
import {inSettings} from './adapters/commands.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-mouse-gestures-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
try {
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();
 f.server.removeAllListeners('request');f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>Gesture fixture</title><button style="position:absolute;left:30px;top:60px;width:400px;height:300px">Native input target</button><script>
 sessionStorage.loads=String(Number(sessionStorage.loads||0)+1);window.events={down:0,up:0,click:0,menu:0};
 addEventListener('mousedown',()=>events.down++);addEventListener('mouseup',()=>events.up++);addEventListener('click',()=>events.click++);addEventListener('contextmenu',e=>{e.preventDefault();events.menu++});
 </script>`);});
 const id=await w.call('openTab',f.base+'/gesture-input');
 let page=await tabPage(w,id);await page.evalExpression('1');
 const settings=await inSettings(w,'appearance',async(a,d)=>{
  const enabled=d.find('#blancMouseGestures');if(!enabled)return {missing:'#blancMouseGestures'};
  const initial=enabled.checked;enabled.click();await new Promise(r=>setTimeout(r,250));
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  d.find('#blancGestureEdit').click();await wait(250);
  const select=d.all('select').find(e=>e.dataset.pattern==='R');
  if(!select)return {missing:'right gesture action'};
  const name=select.getAttribute('aria-label');select.value='reload';select.dispatchEvent(new Event('change',{bubbles:true}));await wait(250);
  // A new stroke from the keyboard: Down, then right.
  d.find('#blancGestureAdd').click();await wait(100);
  for(const key of ['ArrowDown','ArrowRight'])d.find('#pad').dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  await wait(100);d.find('#save').click();await wait(250);
  const added=d.all('select').find(e=>e.dataset.pattern==='DR');
  const names=[name,added?.getAttribute('aria-label')];
  d.find('#done').click();await wait(250);
  return {value:{initial,enabled:enabled.checked,action:select.value,names,open:!!enabled.getRootNode().querySelector('cr-dialog')}};
 });assert.deepEqual(settings,{initial:false,enabled:true,action:'reload',names:['Right','Down, then right'],open:false});
 // Forward has no gesture once Right reloads, so the new stroke starts with it.
 const edited=await w.call('setMouseGestures',true);assert.deepEqual(edited.mapping,{D:'closeTab',DR:'forward',L:'back',R:'reload',U:'newTab'});
 result.checks.push('Settings defaults off, enables gestures, edits the right stroke and adds one from the keyboard');
 page=await tabPage(w,id);await page.evalExpression('1');
 const send=(type,x,y,button='right',modifiers=0)=>page.cdp.send('Input.dispatchMouseEvent',{type,x,y,button,buttons:type==='mouseReleased'?0:button==='right'?2:1,clickCount:type==='mouseMoved'?0:1,modifiers});
 const gesture=async(button='right',modifiers=0)=>{await send('mousePressed',100,140,button,modifiers);await send('mouseMoved',170,140,button,modifiers);await send('mouseReleased',170,140,button,modifiers);};
 const loads=()=>page.evalExpression('Number(sessionStorage.loads)');
 let before=await loads();await gesture();await w.waitFor(loads,n=>n===before+1,'right gesture reload');
 result.checks.push('right drag reloads through native input interception');
 before=await loads();await gesture('left',1);await w.waitFor(loads,n=>n===before+1,'Option-left reload');
 assert.equal(await page.evalExpression('getSelection().toString()'),'');
 result.checks.push('Option-left drag reloads without selecting page text');
 await send('mousePressed',100,140);await send('mouseReleased',100,140);
 await w.waitFor(()=>page.evalExpression('events'),e=>e.down===1&&e.up===1&&e.menu===1,'ordinary context click replay');
 await send('mousePressed',100,140,'left',1);await send('mouseReleased',100,140,'left',1);
 await w.waitFor(()=>page.evalExpression('events'),e=>e.down===2&&e.up===2&&e.click===1,'ordinary Option-click replay');
 result.checks.push('a short right click and Option-click each replay their original press/release exactly once');
 await w.call('setMouseGestures',false);before=await loads();await gesture();await new Promise(r=>setTimeout(r,300));
 assert.equal(await loads(),before);assert.equal(await page.evalExpression('events.down'),3);
 result.checks.push('disabled gestures pass input through without running an action');
 await w.call('setMouseGestures',true,{R:'reload'});
 await send('mousePressed',100,140);await w.api('navigate',[String(id),f.base+'/gesture-next']);
 await w.waitFor(()=>w.snapshot(),s=>s.tabs.some(t=>String(t.id)===String(id)&&t.url.endsWith('/gesture-next')&&!t.loading),'new document');
 page=await tabPage(w,id);await page.evalExpression('1');before=await loads();await send('mouseMoved',170,140);await send('mouseReleased',170,140);await new Promise(r=>setTimeout(r,300));
 assert.equal(await loads(),before);result.checks.push('navigation cancels a held gesture before its release');
 const old=await w.call('setMouseGestures',true,{R:'reload'});assert.deepEqual(old.mapping,{R:'reload'});
 await assert.rejects(()=>w.call('setMouseGestures',true,{RR:'reload'}));
 const same=await w.call('setMouseGestures',true);assert.deepEqual(same.mapping,{R:'reload'});
 result.checks.push('invalid repeated-direction mappings are rejected atomically');
 // Every other action, through the same right-drag input path.
 const draw=async(action,tabId)=>{await w.call('setMouseGestures',true,{R:action});const p=await tabPage(w,tabId);await p.evalExpression('1');
  const s=(type,x)=>p.cdp.send('Input.dispatchMouseEvent',{type,x,y:140,button:'right',buttons:type==='mouseReleased'?0:2,clickCount:type==='mouseMoved'?0:1});
  await s('mousePressed',100);await s('mouseMoved',170);await s('mouseReleased',170);};
 const shot=()=>w.snapshot(),sid=v=>String(v);
 const urlOf=async tabId=>(await shot()).tabs.find(t=>sid(t.id)===sid(tabId))?.url;
 await draw('back',id);await w.waitFor(()=>urlOf(id),u=>u?.endsWith('/gesture-input'),'back gesture');
 await draw('forward',id);await w.waitFor(()=>urlOf(id),u=>u?.endsWith('/gesture-next'),'forward gesture');
 result.checks.push('Back and Forward gestures move through the tab history');
 const second=await w.call('openTab',f.base+'/gesture-second');
 await draw('previousTab',second);await w.waitFor(shot,s=>sid(s.activeTabId)===sid(id),'previous tab gesture');
 await draw('nextTab',id);await w.waitFor(shot,s=>sid(s.activeTabId)===sid(second),'next tab gesture');
 result.checks.push('Previous tab and Next tab gestures move the selection');
 let count=(await shot()).tabs.length;
 await draw('closeTab',second);await w.waitFor(shot,s=>s.tabs.length===count-1&&!s.tabs.some(t=>sid(t.id)===sid(second)),'close tab gesture');
 await w.call('activateTab',id);
 await draw('reopenTab',id);await w.waitFor(shot,s=>s.tabs.length===count&&s.tabs.some(t=>t.url.endsWith('/gesture-second')),'reopen tab gesture');
 result.checks.push('Close tab and Reopen tab gestures close the page and bring it back');
 await w.call('activateTab',id);count=(await shot()).tabs.length;
 await draw('newTab',id);const opened=await w.waitFor(shot,s=>s.tabs.length===count+1&&sid(s.activeTabId)!==sid(id),'new tab gesture');
 await w.call('closeTab',opened.activeTabId);await w.call('activateTab',id);
 result.checks.push('the New tab gesture opens a tab');
 const overlayOpen=()=>w.hostEval("!document.getElementById('overlay').hidden");
 await w.call('closeOverlay');await w.waitFor(overlayOpen,v=>v===false,'overlay closed before the Island gesture');
 await draw('island',id);await w.waitFor(overlayOpen,Boolean,'island gesture');
 result.checks.push('the Island gesture opens the command panel');
 await w.call('closeOverlay');
 await w.call('setMouseGestures',true,{R:'reload'});
 await w.relaunch();await visible();
 const persisted=await w.call('setMouseGestures',false);assert.equal(persisted.enabled,true);assert.deepEqual(persisted.mapping,{R:'reload'});
 result.checks.push('gesture preference and mapping survive native restart');
 await visible();result.result='pass';
} catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally {const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));}
