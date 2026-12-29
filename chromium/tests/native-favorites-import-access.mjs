// Favorites import, browsers Blanc may not read: a browser whose folder the
// system refuses to list or to look at is offered as needing access, with
// shipping's advice (browser-data-import.js discover's `unavailable`), never
// left out as if it weren't installed. A blocked bookmarks file was already
// reported; a blocked folder read as an empty one. The folders are this
// test's own, under the fixture's stand-in home.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {tabPage} from './adapters/core.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-favorites-import-access-'));
const here=path.dirname(fileURLToPath(import.meta.url));
const messages=JSON.parse(fs.readFileSync(path.join(here,'../../copy/messages/en.json'),'utf8'));
const say=(key,values={})=>Object.entries(values).reduce((text,[k,v])=>text.replaceAll('{'+k+'}',String(v)),messages[key].message);
const mac=process.platform==='darwin',lib=mac?['Library','Application Support']:['.config'];
// first_run.inc kBrowsers, under the stand-in home.
const roots=mac?{chrome:[...lib,'Google','Chrome'],edge:[...lib,'Microsoft Edge'],brave:[...lib,'BraveSoftware','Brave-Browser'],vivaldi:[...lib,'Vivaldi']}
 :{chrome:[...lib,'google-chrome'],edge:[...lib,'microsoft-edge'],brave:[...lib,'BraveSoftware','Brave-Browser'],vivaldi:[...lib,'vivaldi']};
const bookmarks=JSON.stringify({version:1,roots:{bookmark_bar:{type:'folder',name:'Bookmarks bar',children:[{type:'url',name:'Example',url:'https://example.com/'}]},other:{type:'folder',name:'Other',children:[]},synced:{type:'folder',name:'Mobile',children:[]}}});
const locked=[];
const lock=target=>{fs.chmodSync(target,0o000);locked.push(target);};
try{
 // Folder modes mean nothing on Windows or to root: there is nothing to refuse.
 if(process.platform==='win32'||process.getuid?.()===0)throw Object.assign(Error('folder modes cannot refuse this user'),{code:'BLANC_ENVIRONMENT_STOP'});
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const home=f.browserHome,profile=(browser,...rest)=>path.join(home,...roots[browser],'Default',...rest);
 const seed=browser=>{fs.mkdirSync(profile(browser),{recursive:true});fs.writeFileSync(profile(browser,'Bookmarks'),bookmarks);};
 // Edge can be read. Chrome's folder can't be listed, Brave's can't even be
 // looked at, and Vivaldi's bookmarks file can't be opened (the case that
 // was already reported). Chromium isn't installed.
 seed('edge');
 seed('chrome');lock(path.join(home,...roots.chrome));
 seed('brave');lock(path.dirname(path.join(home,...roots.brave)));
 seed('vivaldi');lock(profile('vivaldi','Bookmarks'));
 const before=(await w.snapshot()).tabs.length;
 assert.equal(await w.native('previewPageCommand',['bookmarks']),true);
 const state=await w.waitForState(x=>x.tabs.length===before+1&&x.tabs.find(t=>t.id===x.activeTabId)?.url==='blanc://bookmarks/',{timeout:10000});
 await w.waitFor(()=>w.call('favoritesPageReady'),Boolean,'the Favorites tab to load',10000);
 const page=await tabPage(w,String(state.activeTabId));

 // 1. What the page is told.
 const listed=await page.evalExpression('window.bowserPages.bookmarks.browserSources()');
 assert.deepEqual(listed.sources.map(s=>s.browser),['Microsoft Edge'],'expected only the readable browser offered: '+JSON.stringify(listed.sources));
 const blocked=[...listed.unavailable].sort((a,b)=>a.browser.localeCompare(b.browser));
 assert.deepEqual(blocked.map(b=>[b.browser,b.label,b.reason]),[['Brave','Brave','permission'],['Google Chrome','Google Chrome','permission'],['Vivaldi','Vivaldi','permission']]);
 for(const b of blocked)assert.equal(b.guidance,messages['import.permissionGuidance'].message,'expected shipping\'s advice');
 assert.ok(!JSON.stringify(listed).includes(home),'expected no path in the reply');
 result.checks.push('a browser folder that cannot be listed, one that cannot be looked at and a bookmarks file that cannot be opened are each reported with shipping\'s advice, beside the readable browser');

 // 2. What a person reads in the import dialog.
 await page.evalExpression(`document.getElementById('importMenuBtn').click()`);
 const dialog=await w.waitFor(()=>page.evalExpression(`(()=>{const d=document.getElementById('importDialog'),s=document.getElementById('browserSource'),g=document.getElementById('browserImportGuidance');
  if(!d?.open||!s||[...s.options].some(o=>o.text===${JSON.stringify(messages['favorites.import.looking'].message)}))return null;
  return {options:[...s.options].map(o=>({text:o.text,disabled:o.disabled})),guidance:g.hidden?null:g.textContent};})()`),Boolean,'the import dialog\'s browser list',10000);
 const needs=name=>say('favorites.import.permissionNeeded',{source:name});
 for(const name of ['Google Chrome','Brave','Vivaldi'])assert.ok(dialog.options.some(o=>o.text===needs(name)&&o.disabled),'expected "'+needs(name)+'" listed and not selectable: '+JSON.stringify(dialog.options));
 assert.ok(dialog.options.some(o=>o.text==='Microsoft Edge'&&!o.disabled),'expected Edge selectable: '+JSON.stringify(dialog.options));
 assert.equal(dialog.guidance,messages['import.permissionGuidance'].message,'expected the advice shown once');
 result.checks.push('the import dialog lists each unreadable browser as needing access, not selectable, with the advice shown once');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 for(const target of locked.reverse())try{fs.chmodSync(target,0o700);}catch{}
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
