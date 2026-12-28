// N18 on Windows and Linux (readiness plan G2, the platform row tracker):
// Settings → About as each platform's build shows it. The Mac's own check,
// native-app-menu-about.mjs, drives the macOS menu bar; this one opens About
// as the Island's menu does, in the Settings sheet. It checks that About names
// the browser Blanc and keeps Chromium's credits (patch 0077), that the
// importer row shows in this prototype on all three platforms (on Windows
// and Linux the betas leave it out, patch 0127),
// and that Check for Updates… shows only in a Windows beta build (patch 0111,
// blancWindowsUpdater), so a prototype shows no update row at all.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {inSettings} from './adapters/commands.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,platform:process.platform,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-about-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
// Chromium's own words that stay: its copyright holder and the project it credits.
// The credits, and the trust receipt's Runtime row, which names the version on purpose.
const KEPT=/The Chromium Authors|Chromium open source project|Runtime\s+Chromium [\d.]+/g;
// The About page as a person reads it: its text through every shadow root,
// and which of Blanc's rows it shows.
const read=()=>inSettings(w,'help',async(a,d)=>{
 if(!d.find('#blancTrust'))return {missing:'#blancTrust'};
 const parts=[];const walk=r=>{for(const el of r.querySelectorAll('*'))if(el.shadowRoot)walk(el.shadowRoot);parts.push(r.textContent||'');};walk(document);
 const shown=sel=>{const el=d.find(sel);return !!el&&!el.hidden&&el.getClientRects().length>0;};
 return {value:{text:parts.join(' ').replace(/\s+/g,' '),importRow:!!d.find('#blancImport'),
  checkButton:!!d.find('#blancWindowsCheck'),updateStatus:shown('#updateStatusMessage')}};
});
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});
 await installDriver(f.host);await visible();await w.reset();
 const tabs=(await w.state()).tabs.length;
 const about=await read();
 assert.equal((await w.state()).tabs.length,tabs,'About opens no tab');
 assert.ok(!(await w.state()).tabs.some(t=>/settings|help/.test(t.url)),'no tab shows Settings');
 result.checks.push('About opens in the Settings sheet, not a tab');

 const stray=about.text.replace(KEPT,'').match(/.{0,30}\bChromium\b.{0,30}/g)??[];
 result.stray=stray;
 assert.match(about.text,/\bBlanc\b/,'About names the browser Blanc');
 assert.deepEqual(stray,[],'About names Chromium only in its credits and the Runtime row');
 result.checks.push('About names the browser Blanc and keeps Chromium\'s credits');

 assert.equal(about.importRow,true,'the released app can be imported on this platform');
 result.checks.push('About offers the Electron import');

 // A prototype is never a beta build, so no platform shows the update row here.
 assert.equal(about.checkButton,false,'a prototype shows no Check for Updates… button');
 assert.equal(about.updateStatus,false,'a prototype shows no update status');
 result.checks.push('a prototype shows no update row: Check for Updates… is the Windows beta\'s, through Chromium\'s updater');
 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
