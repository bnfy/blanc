// The Island's Extensions button (patch 0124, owner 2026-11-30): the plain
// puzzle piece everywhere, dimmed where no extension may run (chrome:// pages,
// Blanc's own pages) and at full ink on an ordinary site. Chromium counts
// nothing as restricted with no extension installed, so the test extension is
// loaded from the command line. Captures the Island in light and dark.
// Captures the browser window by its id, so it needs no focus. WINID is
// tests/lib/window-id.swift built with swiftc. Over SSH screencapture can't
// read the screen (no Screen Recording), so run it from a logged-in session.
//   swiftc -O -o /tmp/window-id chromium/tests/lib/window-id.swift
//   WINID=/tmp/window-id node chromium/tests/native-extensions-icon-dim.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const extension=path.join(path.dirname(fileURLToPath(import.meta.url)),'fixtures','open-popup-extension');
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,shots:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-extensions-icon-'));
const WINID=process.env.WINID;assert.ok(WINID,'WINID names the window-id helper');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
f.extraArgs=[`--load-extension=${extension}`,'--disable-features=DisableLoadExtensionCommandLineSwitch'];
const PAGES=[['site',()=>f.base+'/plain'],['chrome-version',()=>'chrome://version/'],['start-page',()=>'blanc://newtab/']];
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==='1'});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 await w.waitFor(async()=>(await f.targets()).find(t=>t.type==='service_worker'&&/^chrome-extension:\/\/[a-p]{32}\//.test(t.url)),Boolean,'the test extension',15000);
 const tab=await w.call('openTab',f.base+'/plain');
 for(const theme of ['light','dark']){
  const set=await w.call('setAppearance',theme);result[theme]=set;
  for(const [name,url] of PAGES){
   await w.call('activateTab',tab);await w.call('navigateTab',tab,url());await w.call('focusWindow');await pause(1200);
   const file=`${theme}-${name}.png`,id=execFileSync(WINID,[String(f.process.pid)],{encoding:'utf8'}).trim();
   assert.ok(Number(id)>0,'the browser window\'s id');
   execFileSync('screencapture',['-x','-o',`-l${id}`,path.join(out,file)]);
   result.shots.push(file);console.log('captured',file);
  }
 }
 result.result='captured';
}catch(error){result.result='fail';result.error=String(error?.stack??error);process.exitCode=1;console.error(error);}
finally{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');await f.close?.().catch(()=>0);fs.rmSync(parent,{recursive:true,force:true});}
