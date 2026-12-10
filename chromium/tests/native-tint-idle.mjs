// #1842: the Island's page tint reads the page only after an event. Each read
// is a copy of the page's surface (Viz's FrameSinkManagerImpl::RequestCopyOfOutput),
// which on Windows changes how that frame is drawn; Intel users saw white
// flashes at the old 250ms idle read's rhythm. This counts the copies in a
// trace: none while the page sits idle, some while it scrolls (the positive
// control), none again once the scroll's burst ends, and one after a
// same-document navigation, which the idle read used to catch. A pointer
// resting near the top of the page (where a hover style can recolor the
// strip the tint reads) reads it once; resting lower down reads nothing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {NativeFixture} from "./lib/fixture.mjs";
import {installDriver} from "./lib/test-driver.mjs";
import {assertRendering,assertNodeRuntime} from "./lib/render-guard.mjs";
import {pause} from "./lib/cdp.mjs";
import {createWorld} from "./world.mjs";
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,"expected a new output folder");fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
// The pixel path: Windows reads styles by default (native-tint-styles.mjs).
f.extraArgs=['--disable-features=BlancIslandTintFromStyles'];
const visible=()=>assertRendering(e=>f.host.eval(e));
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tint-idle-'));
const raw=async url=>(await f.snapshot()).tabs.find(t=>t.url===url);
const COPY='FrameSinkManagerImpl::RequestCopyOfOutput';
// Page copies Viz received while `during` ran.
async function copies(during){
 const events=[];const off=f.browser.on('Tracing.dataCollected',({value})=>events.push(...value));
 let stop=()=>{},timer;
 try{
  await f.browser.send('Tracing.start',{traceConfig:{includedCategories:['viz']},transferMode:'ReportEvents'});
  try{await during();}finally{
   const done=new Promise((resolve,reject)=>{
    stop=f.browser.on('Tracing.tracingComplete',resolve);
    timer=setTimeout(()=>reject(Error('the trace never completed')),15000);});
   await f.browser.send('Tracing.end');await done;
  }
 }finally{clearTimeout(timer);stop();off();}
 return events.filter(e=>e.name===COPY&&e.ph!=='E').length;
}
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();
 const url=f.base+'/tint-idle',id=await w.call('openTab',url);
 await w.waitFor(()=>w.snapshot(),s=>s.tabs.some(t=>String(t.id)===String(id)&&t.url===url&&!t.isLoading),'the fixture page',10000);
 const page=await f.connectTarget((await f.targets()).find(t=>t.type==='page'&&t.url===url));
 await page.eval(`(()=>{document.documentElement.style.background=document.body.style.background='#1f6f4a';
  document.body.style.height='4000px';})()`);
 const viewport=await page.eval('innerHeight');
 assert.ok(viewport>=400,`expected a page at least 400 px tall, got ${viewport}`);
 const green=v=>{if(typeof v!=='string'||!/^#[0-9a-f]{6}$/.test(v))return false;const [r,g,b]=[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));return g>r&&g>b;};
 await w.waitFor(()=>raw(url),t=>green(t?.pageBg),'the page\'s color reported to the Island',15000);
 result.checks.push('the Island takes the page\'s color');

 // Past every burst (2.4 s, plus 1.2 s after a change), an idle page is never copied.
 await pause(4500);
 const idle=await copies(()=>pause(5000));
 result.idleCopies=idle;
 assert.equal(idle,0,`expected no page copies in 5 s idle, saw ${idle}`);
 result.checks.push('no page copies while the page sits idle for 5 s');

 // Positive control: scrolling the page reads it while the burst lasts.
 const wheel=async()=>{for(let i=0;i<10;i++){
  await page.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:200,y:300,deltaX:0,deltaY:120});await pause(100);}};
 // A pointer that moves, then rests, at `y`.
 const hover=async y=>{for(let x=100;x<=400;x+=30){
  await page.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await pause(30);}
  await pause(1000);};
 const scrolled=await copies(async()=>{await wheel();await pause(500);});
 result.scrollCopies=scrolled;
 assert.ok(scrolled>=3,`expected page copies while scrolling, saw ${scrolled}`);
 result.checks.push(`the page is read while it scrolls (${scrolled} copies)`);

 await pause(4500);
 const after=await copies(()=>pause(4000));
 result.afterScrollCopies=after;
 assert.equal(after,0,`expected no page copies once the scroll's burst ended, saw ${after}`);
 result.checks.push('no page copies once the scroll\'s burst ends');

 // A same-document navigation reads the page again.
 const routed=await copies(async()=>{await page.eval(`history.pushState({}, '', '/tint-idle/next')`);await pause(1500);});
 result.routeCopies=routed;
 assert.ok(routed>=1,`expected a page copy after a same-document navigation, saw ${routed}`);
 result.checks.push('a same-document navigation reads the page again');

 // Past that burst, a pointer resting lower down reads nothing; near the top, once.
 await pause(4500);
 const low=await copies(()=>hover(viewport-50));
 result.lowHoverCopies=low;
 assert.equal(low,0,`expected no page copies after the pointer rested low on the page, saw ${low}`);
 result.checks.push('a pointer resting low on the page reads nothing');
 const high=await copies(()=>hover(60));
 result.highHoverCopies=high;
 assert.equal(high,1,`expected one page copy after the pointer rested near the top, saw ${high}`);
 result.checks.push('a pointer resting near the top of the page reads it once');
 await visible();result.result='pass';
}catch(error){result.result=error.code==="BLANC_ENVIRONMENT_STOP"?"blocked-environment":"fail";result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result="fail";process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,"browser.log")))fs.copyFileSync(path.join(f.directory,"browser.log"),path.join(out,"browser.log"));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,"result.json"),JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify(result));
}
