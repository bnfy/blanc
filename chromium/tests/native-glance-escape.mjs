// Escape pressed on the Glance card just after it opens a picker or panel
// cancels that surface and leaves the Glance alone. The surface gets the
// keyboard a moment after it opens, so such an Escape lands on the card, which
// used to close the whole Glance.
//   node chromium/tests/native-glance-escape.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {checkLedger} from './lib/check-ledger.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const passed=checkLedger(result,['opening','open','panel','card']);
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-glance-escape-'));
// Escape on the card's own document, as the browser delivers it there.
const ESCAPE=`const card=document.getElementById('glanceCardFrame');
 const escape=()=>card.contentDocument.body.dispatchEvent(new card.contentWindow.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
 const overlay=document.getElementById('overlay'),frame=()=>new Promise(resolve=>setTimeout(resolve,0));
 const shown=async mode=>{for(const end=performance.now()+3000;overlay.hidden||overlay.dataset.mode!==mode;)if(performance.now()>end)throw Error(mode+' did not open');else await frame();};`;
const press=source=>f.host.eval(`(async()=>{${ESCAPE}${source}return true;})()`);
const settled=async(glance,what)=>{
 await w.waitFor(()=>w.call('overlayMode'),mode=>mode===null,what+' to close');
 // A close of the Glance would arrive with the same refreshes.
 await new Promise(resolve=>setTimeout(resolve,600));
 assert.equal((await w.snapshot()).glanceTabId,glance,'the Glance stays open');
};
const changeFocused=()=>w.waitFor(()=>f.host.eval(`(()=>{const d=document.getElementById('glanceCardFrame').contentDocument;return d.hasFocus()&&d.activeElement?.id==='glanceChange';})()`),Boolean,'the Change control to have the keyboard');
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:config.diskAssets!==false});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const reference=await w.call('openTab',f.base+'/glance-escape-reference'),main=await w.call('openTab',f.base+'/glance-escape-main');
 assert.equal(String((await w.snapshot()).activeTabId),String(main));
 assert.equal(await w.api('setGlanceTab',[String(reference)]),true);
 const glance=(await w.waitFor(()=>w.snapshot(),s=>s.glanceTabId!=null,'the Glance')).glanceTabId;
 await w.waitFor(()=>f.host.eval("!document.getElementById('glanceCardFrame').hidden"),Boolean,'the card');

 for(let i=0;i<5;i++){
  await press(`window.BlancPrototypeHost.api.openGlancePicker();escape();`);
  await settled(glance,'the picker');await changeFocused();
 }
 passed('opening: Escape in the same moment as Change cancels the picker, keeps the Glance and gives Change the keyboard');
 for(let i=0;i<5;i++){
  await press(`window.BlancPrototypeHost.api.openGlancePicker();await shown('glance');escape();`);
  await settled(glance,'the picker');await changeFocused();
 }
 passed('open: so does Escape once the picker shows but before it has the keyboard');
 for(let i=0;i<3;i++){
  await press(`window.BlancPrototypeHost.open();escape();`);
  await settled(glance,'the command panel');
 }
 passed('panel: Escape in the same moment as the command panel closes only the panel');
 await press('escape();');
 await w.waitFor(()=>w.snapshot(),s=>s.glanceTabId==null,'the Glance to close');
 passed('card: with nothing open, Escape on the card still closes the Glance');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
