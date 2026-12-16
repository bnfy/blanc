// Installing an extension from the real Chrome Web Store, as a person would:
// open 1Password's listing (the extension Blanc 2.0 points password-manager
// users to), click its install button by trusted input, Add in Chromium's
// install dialog, and see the extension in the Island's Extensions list. Needs
// the internet; the profile is thrown away afterwards.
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
const ID='aeblfdkhhhdcdjpifhhbdiojplfjncoa';
const LISTING=`https://chromewebstore.google.com/detail/${ID}`;
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-webstore-'));
const listed=()=>w.native('extensionInstalled',[ID]);
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false,direct:[]});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 assert.equal(await listed(),null,'a fresh profile has no 1Password');
 await w.native('createTab',[LISTING]);
 const target=await w.waitFor(async()=>(await f.targets()).find(t=>t.type==='page'&&t.url.includes(ID)),Boolean,'the listing',20000);
 const page=await f.connectTarget(target);
 const button=await w.waitFor(()=>page.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^Add to /.test(b.innerText.trim())&&b.offsetParent);
  if(!b)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {text:b.innerText.trim(),x:r.x+r.width/2,y:r.y+r.height/2,switchCard:/Switch to Chrome\\?/.test(document.body.innerText)};})()`).catch(()=>null),
  Boolean,'the listing\'s install button',30000);
 // Blanc renames the Store's button (blanc_webstore_promotion.h); give the
 // rule a moment, and record what the button says either way.
 result.button=await w.waitFor(()=>page.eval(`[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).find(t=>/^Add to /.test(t))`).catch(()=>null),
  t=>t==='Add to Blanc',"the button renamed 'Add to Blanc'",10000).catch(()=>button.text);
 result.checks.push(`the listing's install button reads "${result.button}"`);
 assert.equal(button.switchCard,false,'no "Switch to Chrome?" card');
 // Google's account bar can float a callout over the button for a fresh
 // profile; a person closes it first, so the check sets it aside and says so.
 const covered=await page.eval(`(()=>{const callout=document.querySelector('iframe[name=callout]');
  const covered=!!callout&&callout.getBoundingClientRect().width>0;if(covered)callout.parentElement.style.display='none';
  window.__blancClicks=[];window.__blancBegun=false;const ws=chrome.webstorePrivate,begin=ws.beginInstallWithManifest3;
  ws.beginInstallWithManifest3=function(...a){window.__blancBegun=true;return begin.apply(this,a);};
 document.addEventListener('click',e=>window.__blancClicks.push(e.isTrusted),true);
  [...document.querySelectorAll('button')].find(b=>/^Add to /.test(b.innerText.trim())).scrollIntoView({block:'center'});return covered;})()`);
 if(covered)result.checks.push("a Google account callout covered the button and was set aside, as a person would close it");
 // The Store scrolls smoothly, enables the button once it knows the
 // extension's status, and can push it down as the page fills in: measure
 // an enabled button once it has stopped moving, before every click.
 const settle=async()=>{let last=null;
  return w.waitFor(async()=>{const now=await page.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^Add to /.test(b.innerText.trim()));
    const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,top=document.elementFromPoint(x,y);
    // The button, or Material's touch wrapper around it.
    return {x,y,enabled:!b.disabled&&getComputedStyle(b).pointerEvents!=='none',onTop:top?.closest('button')===b||!!top?.contains(b),top:top?.outerHTML.slice(0,200)};})()`);
   const still=last&&now.enabled&&last.x===now.x&&last.y===now.y;last=now;return still?now:null;},Boolean,'an enabled install button that has stopped moving',20000);};
 // The Store draws its button before its click handler is ready, so a
 // click that starts nothing is made again, up to three times.
 for(let attempt=1;;attempt++){
  const at=await settle();
  assert.ok(at.onTop,`nothing covers the install button; found ${at.top}`);
  for(const type of ['mouseMoved','mousePressed','mouseReleased'])
   await page.send('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,button:'left',clickCount:1});
  const begun=await w.waitFor(()=>page.eval('window.__blancBegun'),Boolean,'the Store starts the install',5000).catch(()=>false);
  if(begun){result.clicks=attempt;break;}
  assert.ok(attempt<3,'three clicks on the install button started no install');
 }
 let seen=null;
 const dialog=await w.waitFor(async()=>{const d=await w.native('extensionInstallDialog',[false]);if(d?.others)seen=d.others;
   return d&&!d.others?d:null;},Boolean,'Chromium\'s install dialog',60000).catch(async e=>{
   result.afterClick={windows:seen,page:await page.eval(`[...document.querySelectorAll('button,[role=dialog],[role=alert]')].map(b=>b.innerText.trim()).filter(Boolean).slice(0,15)`).catch(()=>null)};throw e;});
 result.dialog=dialog;
 const {bounds:b,window:win}=dialog;
 assert.equal(dialog.inIslandWindow,false,'the dialog belongs to the browser window');
 assert.ok(b.x>=win.x&&b.y>=win.y&&b.x+b.width<=win.x+win.width&&b.y+b.height<=win.y+win.height,
  `expected the dialog inside the window ${JSON.stringify(win)}; found ${JSON.stringify(b)}`);
 result.checks.push(`clicking it opens Chromium's install dialog (${b.width} by ${b.height}) inside the browser window`);
 await w.waitFor(()=>w.native('extensionInstallDialog',[false]),d=>d?.addEnabled===true,'Add enabled in the install dialog',10000);
 result.checks.push('Add becomes enabled after Chromium\'s short delay');
 await w.native('extensionInstallDialog',[true]);
 const item=await w.waitFor(listed,Boolean,'1Password installed',60000);
 result.installed={name:item.name,enabled:item.enabled};
 assert.equal(item.enabled,true,'1Password is enabled');
 result.checks.push(`Add installs and enables "${item.name}"`);
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
