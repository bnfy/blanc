// Shipping's shortcuts that Chromium has no key for (replacement spec §5.3;
// docs/superpowers/plans/2026-12-10-fork-keyboard-shortcuts.md). Each key is
// the running platform's own (⇧⌘C on the Mac, Ctrl+Shift+C on Windows and
// Linux), posted to the app's own queue for its window (postShortcutKey) as
// an NSEvent or an aura KeyEvent, so Blanc's key layer runs ahead of
// Chromium's accelerators, the menu and the page. Nothing leaves the process;
// the clipboard is --blanc-test's in-memory board.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-shortcuts-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mac=process.platform==='darwin';
const press=async id=>assert.equal(await w.native('postShortcutKey',[id]),true,'postShortcutKey '+id);
const active=async()=>String((await w.snapshot()).activeTabId);
const until=(read,ok,what)=>w.waitFor(read,ok,what,5000);
const check=what=>result.checks.push(what);
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();
 f.server.removeAllListeners('request');f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>${q.url.slice(1)}</title><p>${q.url}</p>`);});
 const ids={};
 for(const name of ['a','b','c','d','e'])ids[name]=String(await w.call('openTab',f.base+'/'+name+'?utm_source=x&keep=1'));
 const use=async name=>{await w.call('activateTab',ids[name]);await until(active,id=>id===ids[name],'tab '+name+' current');await sleep(60);};

 // ⌥⌘Z (Mac only): back to the tab used before, and again to return.
 if(mac){
  await use('a');await use('c');
  await press('switch-last-active-tab');await until(active,id=>id===ids.a,'the key returns to the tab used before');
  await press('switch-last-active-tab');await until(active,id=>id===ids.c,'and back again');
  check('⌥⌘Z switches to the tab used before and back');
 }else assert.equal(await w.native('postShortcutKey',['switch-last-active-tab']),false,'Ctrl+Alt+Z is AltGr: no key off the Mac');

 // Groups: b and c in "one", d in "two"; a and e loose around them.
 await w.call('groupTabByName',ids.b,'one');await w.call('groupTabByName',ids.c,'one');await w.call('groupTabByName',ids.d,'two');
 await use('b');
 await press('next-tab-in-group');await until(active,id=>id===ids.c,'the next tab in the group');
 await press('next-tab-in-group');await until(active,id=>id===ids.b,'wrapping inside the group');
 await press('previous-tab-in-group');await until(active,id=>id===ids.c,'the previous tab in the group, wrapping');
 check('the tab-in-group keys step through the active tab\'s group, wrapping');
 await use('d');await use('c');
 await press('next-group');await until(active,id=>id===ids.d,'the next group');
 await press('previous-group');await until(active,id=>id===ids.c,'the previous group lands on its last used tab');
 check('the group keys move between groups, landing on each group\'s last used tab');

 // Copy Link and Copy Clean Link: the page's address, then without tracking.
 await use('e');
 await w.native('setTestClipboard',['untouched']);
 await press('copy-link');
 await until(()=>w.native('testClipboard',[]),v=>v===f.base+'/e?utm_source=x&keep=1','the address on the clipboard');
 check('Copy Link puts the page\'s address on the clipboard');
 if(mac){
  await press('copy-clean-link');
  await until(()=>w.native('testClipboard',[]),v=>v===f.base+'/e?keep=1','the address without utm_ parameters');
  check('⌥⇧⌘C puts the address without tracking parameters on the clipboard');
 }

 // Vertical tabs and Auto-hide toggle, and toggle back.
 const layout=async()=>(await w.snapshot()).tabLayout;
 const before=await layout();
 await press('toggle-vertical-tabs');await until(layout,v=>v!==before,'the tab layout changes');
 await press('toggle-vertical-tabs');await until(layout,v=>v===before,'and changes back');
 check('the vertical tabs key toggles the side list');
 const hidden=async()=>(await w.native('autoHideState')).enabled;
 const was=await hidden();
 await press('toggle-island-autohide');await until(hidden,v=>v===!was,'Auto-hide turns '+(was?'off':'on'));
 await press('toggle-island-autohide');await until(hidden,v=>v===was,'and back');
 check('the Auto-hide key turns Auto-hide on and off');

 // The shortcuts sheet, then Settings and Downloads (Windows and Linux).
 const sheet=()=>w.hostEval('window.BlancPrototypeHost.sheetState()');
 await press('show-shortcuts');await until(sheet,s=>s?.visible&&s.ready&&s.url==='blanc://shortcuts/','the shortcuts sheet');
 const rows=await w.hostEval(`(async()=>{const frame=document.getElementById('sheet');
  for(let i=0;i<50&&!frame?.contentDocument?.querySelector('kbd');i++)await new Promise(r=>setTimeout(r,100));
  return [...(frame?.contentDocument?.querySelectorAll('kbd')??[])].map(k=>k.textContent);})()`);
 assert.ok(rows.includes(mac?'⇧⌘B':'Ctrl+Alt+B'),'expected the Auto-hide key on the sheet, got '+JSON.stringify(rows));
 assert.ok(rows.includes(mac?'⌘/':'Ctrl+/'),'expected the sheet\'s own key on it');
 check('the shortcuts key opens the Keyboard Shortcuts sheet, listing this platform\'s keys');
 const {data}=await f.host.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'shortcuts-sheet.png'),Buffer.from(data,'base64'));
 await w.hostEval('window.BlancPrototypeHost.closeSheet()');
 await until(sheet,s=>!s?.visible,'the shortcuts sheet closes');

 // The menus that list the keys: Help → Keyboard Shortcuts in the Mac menu
 // bar, the Island's own menu on Windows and Linux (patch 0146). Reference
 // rows stay enabled; the last row opens the same sheet as the key.
 if(mac){
  const help=await w.native('helpMenuItems');result.helpMenu=help;
  assert.equal(help.filter(t=>t==='Keyboard Shortcuts').length,1,'one Keyboard Shortcuts submenu in Help: '+JSON.stringify(help));
  const rows=help.slice(help.indexOf('Keyboard Shortcuts')+1).filter(t=>t.startsWith('  '));
  assert.equal(rows.length,21,'19 reference rows, a separator and Show All: '+JSON.stringify(rows));
  assert.ok(rows.includes('  Switch to Last Active Tab — ⌥⌘Z'),'the Mac-only ⌥⌘Z row');
  assert.ok(!rows.some(r=>/\(disabled\)/.test(r)),'no row is dimmed');
  assert.equal(rows.at(-1),'  Show All Shortcuts… [⌘/]');
  assert.equal(await w.native('clickShowAllShortcuts'),true);
 }else{
  const menu=await w.native('islandMenuShortcuts',[false]);result.islandMenu=menu;
  const at=menu.top.indexOf('Keyboard Shortcuts');
  assert.ok(at>=0&&/^About/.test(menu.top[at+1]),'Keyboard Shortcuts directly above About: '+JSON.stringify(menu.top));
  assert.equal(menu.shortcuts.length,19,'17 reference rows, a separator and Show All: '+JSON.stringify(menu.shortcuts));
  assert.ok(!menu.shortcuts.some(r=>/\(disabled\)/.test(r)),'no row is disabled');
  assert.match(menu.shortcuts.at(-1),/^Show All Shortcuts… \[Ctrl\+/);
  await w.native('islandMenuShortcuts',[true]);
 }
 await until(sheet,s=>s?.visible&&s.url==='blanc://shortcuts/','Show All Shortcuts… opens the sheet');
 await w.hostEval('window.BlancPrototypeHost.closeSheet()');
 check(mac?'Help → Keyboard Shortcuts lists the keys and Show All Shortcuts… (⌘/) opens the sheet'
  :'the Island menu\'s Keyboard Shortcuts sits above About, lists the keys and Show All Shortcuts… opens the sheet');
 if(!mac){
  await press('settings');await until(sheet,s=>s?.visible&&s.url==='blanc://settings/','the Settings sheet from Ctrl+,');
  await w.hostEval('window.BlancPrototypeHost.closeSheet()');
  await press('downloads');await until(sheet,s=>s?.visible&&s.url==='blanc://downloads/','Downloads from Ctrl+Shift+J');
  await w.hostEval('window.BlancPrototypeHost.closeSheet()');
  check('Ctrl+, opens Settings and Ctrl+Shift+J opens Downloads');
 }
 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
