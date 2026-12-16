// The Island's finished-download button clears by itself (owner, 2026-12-14:
// it shouldn't need a click). A real download lands, the button holds full
// ("Download complete") for a few seconds, then fades out and the Island
// gives its room back, with nothing clicked; the profile's activity no longer
// counts the download as unseen.
//   node chromium/tests/native-download-clears.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';

const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-download-clears-'));
// The button as the Island draws it: shown, held full, fading.
const button=()=>f.host.eval(`(()=>{const strip=document.getElementById('strip')?.contentDocument??document;
 const b=strip.querySelector('.pill-download');if(!b)return null;
 return {hidden:b.hidden,done:b.classList.contains('dl-done'),leaving:b.classList.contains('dl-leaving'),
  opacity:getComputedStyle(b).opacity,label:b.getAttribute('aria-label')};})()`);
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==='1'});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const activity=async()=>(await w.snapshot()).downloadsActivity;
 assert.equal((await button())?.hidden,true,'no downloads button before a download');

 assert.equal(await w.native('testStartDownload',[f.base+'/report.html',false]),true);
 const held=await w.waitFor(button,b=>b&&!b.hidden&&b.done,'the button held full after the download',10000);
 const heldAt=Date.now();result.held=held;
 assert.equal((await activity()).hasRecent,true);
 result.checks.push('a finished download holds the button full');

 // Still there a few seconds on: it clears, it doesn't vanish.
 await new Promise(r=>setTimeout(r,5000));
 const later=await button();result.after5s=later;
 assert.ok(later&&!later.hidden&&later.done,`still held five seconds on: ${JSON.stringify(later)}`);

 const gone=await w.waitFor(button,b=>b?.hidden===true,'the button to clear by itself',12000);
 const clearedAfter=Date.now()-heldAt;result.clearedAfterMs=clearedAfter;result.gone=gone;
 assert.ok(clearedAfter>=7000&&clearedAfter<=12000,`cleared ${clearedAfter} ms after it held`);
 assert.equal((await activity()).hasRecent,false,'the download no longer counts as unseen');
 result.checks.push(`it fades and clears by itself ${Math.round(clearedAfter/100)/10} s after holding full, with nothing clicked`);
 result.result='pass';
}catch(error){result.result='fail';result.error=String(error?.stack??error);process.exitCode=1;console.error(error);}
finally{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');console.log(JSON.stringify(result));await f.close?.().catch(()=>0);fs.rmSync(parent,{recursive:true,force:true});}
