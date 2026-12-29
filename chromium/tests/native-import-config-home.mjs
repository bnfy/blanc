// Bring Your Tabs and the Favorites import for a person whose XDG_CONFIG_HOME
// is not ~/.config. Linux browsers keep their data there (first_run.inc
// BrowserRoot follows them), so Blanc reads that folder and not a copy left
// behind in ~/.config; Flatpaks and Snaps stay under the home folder. The
// other import tests use a stand-in home, which skips this rule, so this one
// gives the browser a disposable HOME and XDG_CONFIG_HOME instead.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {sessionBytes} from './lib/import-fixture.mjs';
import {importSheet} from './adapters/import.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {tabPage} from './adapters/core.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const result={candidate:config.candidate,checks:[]};
const finish=()=>{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));};
if(process.platform!=='linux'){result.result='blocked-environment';result.reason='XDG_CONFIG_HOME is a Linux setting';finish();process.exit(1);}
const f=new NativeFixture(),w=createWorld(f);
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-config-home-')),home=path.join(parent,'home'),settings=path.join(parent,'elsewhere','settings');
const page=body=>importSheet(w,`async()=>{${body}}`);
// [name shown, folder, where it is]: `settings` is XDG_CONFIG_HOME.
const FOUND=[['Google Chrome',settings,'google-chrome','custom-chrome'],['Opera GX',settings,'opera-gx','custom-opera-gx'],
 ['Brave (Flatpak)',home,'.var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser','flatpak-brave'],
 ['Chromium (Snap)',home,'snap/chromium/common/chromium','snap-chromium']];
// Left in ~/.config, which these browsers no longer use.
const LEFT=[['Google Chrome',home,'.config/google-chrome','stale-chrome'],['Vivaldi',home,'.config/vivaldi','stale-vivaldi']];
const bookmarks=url=>JSON.stringify({version:1,roots:{bookmark_bar:{type:'folder',name:'Bookmarks bar',children:[{type:'url',name:'From '+url,url}]},other:{type:'folder',name:'Other',children:[]},synced:{type:'folder',name:'Mobile',children:[]}}});
try{
 for(const [,base,folder,tag] of [...FOUND,...LEFT]){
  const profile=path.join(base,...folder.split('/'),'Default');fs.mkdirSync(path.join(profile,'Sessions'),{recursive:true});
  fs.writeFileSync(path.join(profile,'Sessions','Session_100'),sessionBytes([{url:`https://${tag}.example/`,title:'Tab from '+tag}]));
  fs.writeFileSync(path.join(profile,'Bookmarks'),bookmarks(`https://${tag}.example/`));
 }
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false,personHome:{home,config:settings}});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 assert.equal(f.launchEnv.XDG_CONFIG_HOME,settings);

 // 1. Bring Your Tabs lists the browsers in the custom folder, and the Flatpak and Snap at home.
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page('return document.readyState==="complete"&&!!window.bowserPages?.tabImport;'),Boolean,'the Bring Your Tabs sheet',10000);
 const listed=await page('return window.bowserPages.tabImport.sources();');
 assert.deepEqual(listed.sources.map(s=>s.browser).sort(),FOUND.map(([name])=>name).sort(),JSON.stringify(listed));
 assert.deepEqual(listed.unavailable,[]);
 result.checks.push('Bring Your Tabs lists Chrome and Opera GX from XDG_CONFIG_HOME and the Flatpak and Snap from the home folder, and not the browser left in ~/.config');

 // 2. Chrome's tabs come from the custom folder, not the copy in ~/.config.
 const click=(selector,name)=>page(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.textContent.includes(${JSON.stringify(name)})).click();return true;`);
 await click('.tab-import-browser-btn','Google Chrome');
 await w.waitFor(()=>page(`return document.querySelectorAll('.tab-import-source-btn').length;`),n=>n===1,'Chrome\'s one install',10000);
 await click('.tab-import-source-btn','');
 await w.waitFor(()=>page(`return document.querySelector('[data-step-panel="tabs"]')?.hidden===false&&!document.getElementById('tabImportContinueToOrganize').disabled;`),Boolean,'Chrome\'s tabs',15000);
 assert.deepEqual(await page(`return [...document.querySelectorAll('#tabImportTabsList .title')].map(el=>el.textContent);`),['Tab from custom-chrome']);
 result.checks.push('Chrome\'s tabs are read from XDG_CONFIG_HOME, not from the copy left in ~/.config');
 await w.call('closeUtilitySurface').catch(()=>{});

 // 3. The Favorites import follows the same rule.
 const before=(await w.snapshot()).tabs.length;
 assert.equal(await w.native('previewPageCommand',['bookmarks']),true);
 const state=await w.waitForState(x=>x.tabs.length===before+1&&x.tabs.find(t=>t.id===x.activeTabId)?.url==='blanc://bookmarks/',{timeout:10000});
 await w.waitFor(()=>w.call('favoritesPageReady'),Boolean,'the Favorites tab to load',10000);
 const favorites=await tabPage(w,String(state.activeTabId));
 const offered=await favorites.evalExpression('window.bowserPages.bookmarks.browserSources()');
 assert.deepEqual(offered.sources.map(s=>s.label).sort(),FOUND.map(([name])=>name).sort(),JSON.stringify(offered));
 const chrome=offered.sources.find(s=>s.label==='Google Chrome');
 const imported=await favorites.evalExpression(`window.bowserPages.bookmarks.importBrowser(${JSON.stringify(chrome.id)})`);
 assert.equal(imported.error,undefined,JSON.stringify(imported));
 assert.deepEqual((await w.api('listFavorites')).map(item=>item.url),['https://custom-chrome.example/']);
 result.checks.push('the Favorites import offers the same four and brings Chrome\'s favorite from XDG_CONFIG_HOME');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result='fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close().catch(error=>({code:String(error)}));if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});finish();
}
