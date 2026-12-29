// N18: the Dock menu and the app menu's Check for Updates…. macOS lists the
// app's open windows above Blanc's Dock items by itself, so Blanc adds no
// current-tab row; shipping (src/main/dock-menu.js) draws one because AppKit
// doesn't list its frameless windows. Check for Updates… sits directly under
// About, as in shipping's main.js. The menus are read as AppController builds
// them, and items are sent their own actions.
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
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-dock-menu-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
const dock=()=>w.native('dockMenu');
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();
 f.server.removeAllListeners('request');f.server.on('request',(q,r)=>{
  r.writeHead(200,{'content-type':'text/html'});r.end('<title>Dock row fixture</title><p>page</p>');});
 await w.call('openTab',f.base+'/page');
 await w.waitFor(()=>w.native('focusedWindowTitle'),t=>t.includes('Dock row fixture'),'the fixture page is the current tab',8000);
 const menu=await dock();
 assert.deepEqual(menu.titles.slice(0,3),['New Window','New Mini Window','New Private Window'],`expected the Dock menu to start with its own items; found ${JSON.stringify(menu.titles)}`);
 assert.ok(!menu.titles.some(t=>t.includes('Dock row fixture')),`macOS lists the open windows itself, so expected no tab in Blanc's items; found ${JSON.stringify(menu.titles)}`);
 assert.equal(menu.badge,'','expected no badge on the Dock tile');
 result.checks.push("the Dock menu starts with New Window, New Mini Window and New Private Window, and leaves the open windows to macOS's own list; the tile carries no badge");

 const app=await w.native('appMenuItems');
 const about=app.findIndex(t=>/^About /.test(t));
 assert.ok(about>=0,`expected an About item; found ${JSON.stringify(app)}`);
 assert.equal(app[about+1],'Check for Updates…',`expected Check for Updates… directly under About; found ${JSON.stringify(app)}`);
 assert.equal(app.filter(t=>t==='Check for Updates…').length,1,`expected one Check for Updates…; found ${JSON.stringify(app)}`);
 result.checks.push('the application menu has Check for Updates… directly under About');

 // This build has no updater, so the item opens About (where the version is).
 const settings=async()=>(await f.targets()).some(t=>t.type==='page'&&t.url.startsWith('chrome://settings'));
 assert.equal(await settings(),false,'expected Settings closed before the click');
 assert.equal(await w.native('clickAppMenuCheckForUpdates'),true,'expected Check for Updates… to act');
 await w.waitFor(settings,Boolean,'Check for Updates… opens About in a build with no updater',8000);
 result.checks.push('in a build with no updater, Check for Updates… opens About');
 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
