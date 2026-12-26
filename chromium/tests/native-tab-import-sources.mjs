// Bring Your Tabs and the Favorites import, browsers beyond the ordinary
// installs: a release channel (Beta, Canary, Nightly, Snapshot) and, on
// Linux, a Flatpak or Snap keep the same files in a folder of their own
// (first_run.inc kBrowsers). Each is offered under its browser's card with
// its channel or packaging named, read from its own folder, and never mixed
// up with the ordinary install's "Default". The folders are this test's own,
// under the fixture's stand-in home.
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
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tab-import-sources-'));
const page=body=>importSheet(w,`async()=>{${body}}`);
// What this test seeds, per platform: [family, name shown, folder, variant, profile name in Local State].
const mac='Library/Application Support/';
const INSTALLS={
 darwin:[
  ['chrome','Google Chrome',mac+'Google/Chrome','',''],
  ['chrome','Google Chrome Beta',mac+'Google/Chrome Beta','Beta','Work'],
  ['edge','Microsoft Edge Canary',mac+'Microsoft Edge Canary','Canary',''],
  ['brave','Brave Nightly',mac+'BraveSoftware/Brave-Browser-Nightly','Nightly',''],
  ['vivaldi','Vivaldi Snapshot',mac+'Vivaldi Snapshot','Snapshot','']],
 win32:[
  ['chrome','Google Chrome','Google/Chrome/User Data','',''],
  ['chrome','Google Chrome Beta','Google/Chrome Beta/User Data','Beta','Work'],
  ['edge','Microsoft Edge Canary','Microsoft/Edge SxS/User Data','Canary',''],
  ['brave','Brave Nightly','BraveSoftware/Brave-Browser-Nightly/User Data','Nightly','']],
 linux:[
  ['chrome','Google Chrome','.config/google-chrome','',''],
  ['chrome','Google Chrome Beta','.config/google-chrome-beta','Beta','Work'],
  ['chrome','Google Chrome (Flatpak)','.var/app/com.google.Chrome/config/google-chrome','Flatpak',''],
  ['chrome','Google Chrome Dev (Flatpak)','.var/app/com.google.ChromeDev/config/google-chrome-unstable','Dev, Flatpak',''],
  ['edge','Microsoft Edge Dev','.config/microsoft-edge-dev','Dev',''],
  ['edge','Microsoft Edge Dev (Flatpak)','.var/app/com.microsoft.EdgeDev/config/microsoft-edge-dev','Dev, Flatpak',''],
  ['brave','Brave Nightly','.config/BraveSoftware/Brave-Browser-Nightly','Nightly',''],
  ['opera','Opera GX','.config/opera-gx','GX',''],
  ['opera','Opera GX (Flatpak)','.var/app/com.opera.opera-gx/config/opera-gx','GX, Flatpak',''],
  ['opera','Opera Developer (Snap)','snap/opera-developer/current/.config/opera-developer','Developer, Snap',''],
  ['opera','Opera GX (Snap)','snap/opera-gx/current/.config/opera-gx','GX, Snap',''],
  ['chromium','Chromium (Snap)','snap/chromium/common/chromium','Snap',''],
  ['vivaldi','Vivaldi (Snap)','snap/vivaldi/current/.config/vivaldi','Snap',''],
  ['vivaldi','Vivaldi Snapshot','.config/vivaldi-snapshot','Snapshot','']],
}[process.platform];
const slug=name=>name.toLowerCase().replace(/[^a-z]+/g,'-');
const bookmarks=url=>JSON.stringify({version:1,roots:{bookmark_bar:{type:'folder',name:'Bookmarks bar',children:[{type:'url',name:'From '+url,url}]},other:{type:'folder',name:'Other',children:[]},synced:{type:'folder',name:'Mobile',children:[]}}});
try{
 assert.ok(INSTALLS,'no installs listed for '+process.platform);
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const home=f.browserHome;
 for(const [,name,folder,,profileName] of INSTALLS){
  const root=path.join(home,...folder.split('/')),profile=path.join(root,'Default');
  // The fixture's own Chrome (two named profiles) makes way for this test's.
  fs.rmSync(root,{recursive:true,force:true});
  fs.mkdirSync(path.join(profile,'Sessions'),{recursive:true});
  // Each install's tab and favorite carry its own name, so a read from the wrong folder shows.
  fs.writeFileSync(path.join(profile,'Sessions','Session_100'),sessionBytes([
   {url:f.base+'/tab-'+slug(name),title:'Tab in '+name},{url:f.base+'/other-'+slug(name),title:'Other in '+name}]));
  fs.writeFileSync(path.join(profile,'Bookmarks'),bookmarks('https://'+slug(name)+'.example/'));
  if(profileName)fs.writeFileSync(path.join(root,'Local State'),JSON.stringify({profile:{info_cache:{Default:{name:profileName}}}}));
 }
 const shownProfile=([,,,variant,profileName])=>(profileName||'Default')+(variant?` (${variant})`:'');

 // 1. Bring Your Tabs is told of every install, each under its family.
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page('return document.readyState==="complete"&&!!window.bowserPages?.tabImport;'),Boolean,'the Bring Your Tabs sheet',10000);
 const listed=await page('return window.bowserPages.tabImport.sources();');
 const row=s=>[s.browserId,s.browser,s.profile,s.variant??'',s.label];
 const byLabel=(a,b)=>a[4].localeCompare(b[4]);
 assert.deepEqual(listed.sources.map(row).sort(byLabel),
  INSTALLS.map(([id,name,,variant,profileName])=>[id,name,profileName||'Default',variant,name+' — '+(profileName||'Default')]).sort(byLabel));
 assert.deepEqual(listed.unavailable,[]);
 assert.equal(new Set(listed.sources.map(s=>s.id)).size,INSTALLS.length,'expected an id apiece');
 assert.ok(!JSON.stringify(listed).includes(home),'expected no path in the reply');
 result.checks.push('Bring Your Tabs lists each channel and packaging under its browser, with the profile\'s name and no path');

 // 2. One card per browser; Chrome's lists every install of it, named.
 const cards=await w.waitFor(()=>page(`return [...document.querySelectorAll('.tab-import-browser-btn')].map(card=>card.querySelector('.tab-import-browser-name')?.textContent);`),
  names=>names.length>0,'the browser cards',10000);
 const families={chrome:'Google Chrome',edge:'Microsoft Edge',brave:'Brave',chromium:'Chromium',opera:'Opera',vivaldi:'Vivaldi'};
 assert.deepEqual([...cards].sort(),[...new Set(INSTALLS.map(([id])=>families[id]))].sort());
 await page(`[...document.querySelectorAll('.tab-import-browser-btn')].find(card=>card.querySelector('.tab-import-browser-name')?.textContent==='Google Chrome').click();`);
 const chrome=INSTALLS.filter(([id])=>id==='chrome');
 const profiles=await w.waitFor(()=>page(`return [...document.querySelectorAll('.tab-import-source-name')].map(el=>el.textContent);`),
  names=>names.length===chrome.length,'Chrome\'s installs',10000);
 assert.deepEqual([...profiles].sort(),chrome.map(shownProfile).sort());
 result.checks.push('the page shows one card per browser, and Chrome\'s card names each install beside its profile: '+[...profiles].sort().join(', '));

 // 3. Choosing the Beta install reads the Beta folder's tabs.
 const beta=INSTALLS.find(([,name])=>name==='Google Chrome Beta');
 await page(`[...document.querySelectorAll('.tab-import-source-btn')].find(button=>button.querySelector('.tab-import-source-name')?.textContent===${JSON.stringify(shownProfile(beta))}).click();`);
 await w.waitFor(()=>page(`return document.querySelector('[data-step-panel="tabs"]')?.hidden===false&&!document.getElementById('tabImportContinueToOrganize').disabled;`),Boolean,'the Beta install\'s tabs',15000);
 const titles=await page(`return [...document.querySelectorAll('#tabImportTabsList .title')].map(el=>el.textContent);`);
 assert.deepEqual([...titles].sort(),['Other in Google Chrome Beta','Tab in Google Chrome Beta'],'expected the Beta folder\'s two tabs: '+JSON.stringify(titles));
 result.checks.push('choosing Chrome Beta reads the tabs saved in Chrome Beta\'s own folder');
 await w.call('closeUtilitySurface').catch(()=>{});

 // 4. The Favorites import offers the same installs and reads each one's own file.
 const before=(await w.snapshot()).tabs.length;
 assert.equal(await w.native('previewPageCommand',['bookmarks']),true);
 const state=await w.waitForState(x=>x.tabs.length===before+1&&x.tabs.find(t=>t.id===x.activeTabId)?.url==='blanc://bookmarks/',{timeout:10000});
 await w.waitFor(()=>w.call('favoritesPageReady'),Boolean,'the Favorites tab to load',10000);
 const favorites=await tabPage(w,String(state.activeTabId));
 const offered=await favorites.evalExpression('window.bowserPages.bookmarks.browserSources()');
 const label=([,name,,,profileName])=>profileName?name+' — '+profileName:name;
 assert.deepEqual(offered.sources.map(s=>s.label).sort(),INSTALLS.map(label).sort());
 assert.equal(new Set(offered.sources.map(s=>s.id)).size,INSTALLS.length,'expected an id apiece, though every profile folder is "Default"');
 const betaSource=offered.sources.find(s=>s.label===label(beta));
 const imported=await favorites.evalExpression(`window.bowserPages.bookmarks.importBrowser(${JSON.stringify(betaSource.id)})`);
 assert.equal(imported.error,undefined,JSON.stringify(imported));
 const saved=(await w.api('listFavorites')).map(item=>item.url);
 assert.deepEqual(saved,['https://google-chrome-beta.example/'],'expected only Chrome Beta\'s favorite: '+JSON.stringify(saved));
 result.checks.push('the Favorites import offers the same installs, each with its own id, and Chrome Beta\'s brings Chrome Beta\'s favorite, not Chrome\'s');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result='fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
