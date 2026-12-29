// Reading Mode in the fork is Chromium's own (owner, 2026-11-02). F58's check
// opens it with /reader; this checks the rest: the page's right-click item
// (and, recorded, the app menu's, which Windows and Linux open from the
// Island's menu button) opens it, its own controls are there, and a page with
// no article opens it with what text that page has, and closes again.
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
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-reading-mode-'));
const HEADING='An article about foxes';
const activeTab=async()=>{const s=await w.snapshot();return s.tabs.find(t=>String(t.id)===String(s.activeTabId));};
const toggle=()=>w.hostEval('window.BlancPrototypeHost.api.toggleReaderMode().then(()=>true)');
// Reading Mode's document: its text and its labeled controls, through shadow roots.
const reader=async()=>{
 // Each tab that opened Reading Mode keeps a document; only one is on screen.
 for(const target of (await f.targets()).filter(t=>t.url.startsWith('chrome-untrusted://read-anything-side-panel.top-chrome'))){
  const cdp=await f.connectTarget(target);
  const doc=await cdp.eval(`(()=>{const text=[],controls=[];const walk=n=>{if(n.nodeType===1&&(n.tagName==='STYLE'||n.tagName==='SCRIPT'))return;if(n.nodeType===3)text.push(n.textContent);
   if(n.nodeType===1){const role=n.getAttribute('role');const label=n.getAttribute('aria-label')||n.getAttribute('title');
    if(label&&(n.tagName==='BUTTON'||n.tagName==='CR-ICON-BUTTON'||role==='button'||role==='menuitem'||n.tagName==='SELECT'))
     controls.push(label);}
   for(const c of n.childNodes??[])walk(c);if(n.shadowRoot)walk(n.shadowRoot);};walk(document);
  return {text:text.join(' ').replace(/\\s+/g,' ').trim(),controls:[...new Set(controls)],shown:document.visibilityState==='visible'};})()`).catch(()=>null);
  if(doc?.shown)return doc;
 }
 return null;
};
const closed=async kind=>{
 await w.waitFor(activeTab,t=>t?.readerActive===false,`${kind}: Reading Mode closed`,8000);
 await w.waitFor(reader,r=>r===null||r.shown===false,`${kind}: Reading Mode leaves the screen`,8000);
};
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const paragraph='The quick brown fox jumps over the lazy dog near the quiet river bank at dawn. '.repeat(12);
 f.server.removeAllListeners('request');f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});
  r.end(q.url.startsWith('/empty')?`<title>Buttons only</title><nav><a href="/a">Home</a> <a href="/b">About</a></nav><button>OK</button>`
   :`<title>An article</title><article><h1>${HEADING}</h1>${('<p>'+paragraph+'</p>').repeat(8)}</article>`);});
 await w.call('openTab',f.base+'/article');
 await w.waitFor(activeTab,t=>t?.url?.endsWith('/article')&&!t.loading,'the article loaded',10000);
 const entries=await w.native('readingModeEntries',[false]);
 result.entries=entries;
 assert.ok(entries.context&&entries.context.enabled&&entries.context.visible,`expected the page's right-click menu to offer Reading Mode; found ${JSON.stringify(entries.context)}`);
 await w.native('readingModeEntries',[true]);
 await w.waitFor(activeTab,t=>t?.readerActive===true,'the Island reports Reading Mode open from the right-click item',8000);
 const view=await w.waitFor(reader,r=>r?.shown===true&&r.text.includes(HEADING),'Reading Mode shows the article',15000);
 result.controls=view.controls;
 assert.ok(view.controls.length>=3,`expected Reading Mode's own controls; found ${JSON.stringify(view.controls)}`);
 result.checks.push(`the page's right-click item "${entries.context.label}" opens Reading Mode with the article and ${view.controls.length} labeled controls`);
 const again=await w.native('readingModeEntries',[false]);
 assert.equal(again.context,null,'while Reading Mode is open the right-click menu no longer offers it');
 await toggle();await closed('after the right-click open');
 result.checks.push('/reader closes Reading Mode opened from the right-click item');
 await w.call('openTab',f.base+'/empty');
 await w.waitFor(activeTab,t=>t?.url?.endsWith('/empty')&&!t.loading,'the page with no article loaded',10000);
 await toggle();
 await w.waitFor(activeTab,t=>t?.readerActive===true,'the Island reports Reading Mode open on a page with no article',8000);
 const empty=await w.waitFor(reader,r=>r?.shown===true&&r.text.includes('Home'),'Reading Mode shows the page\'s text on a page with no article',15000);
 result.emptyText=empty.text.slice(0,400);
 assert.ok(!empty.text.includes(HEADING),'the empty page shows no earlier article');
 result.checks.push(`a page with no article opens Reading Mode showing: ${JSON.stringify(empty.text.slice(0,160))}`);
 await toggle();await closed('the page with no article');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
