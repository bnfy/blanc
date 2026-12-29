// #1842: on Windows the Island takes the page's color from its styles, never
// by copying the page's surface (Intel graphics flash white on each copy).
// This turns that path on (BlancIslandTintFromStyles, on by default only on
// Windows) and checks the tint it gives: the page's background, a header over
// it, a translucent header blended over it, a header drawn with an image
// (unknown, so the tint stays), a same-document navigation, and a scroll that
// moves a header away; that a page whose top can't be read follows the
// theme-color it sets late; and that no copy of the page is made along the way.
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
f.extraArgs=['--enable-features=BlancIslandTintFromStyles'];
const visible=()=>assertRendering(e=>f.host.eval(e));
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tint-styles-'));
const COPY='FrameSinkManagerImpl::RequestCopyOfOutput';
let copyCount=0;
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
const near=(a,b)=>{if(typeof a!=='string'||!/^#[0-9a-f]{6}$/.test(a))return false;
 return [1,3,5].every(i=>Math.abs(parseInt(a.slice(i,i+2),16)-parseInt(b.slice(i,i+2),16))<=2);};
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();
 const url=f.base+'/tint-styles',id=await w.call('openTab',url);
 await w.waitFor(()=>w.snapshot(),s=>s.tabs.some(t=>String(t.id)===String(id)&&t.url===url&&!t.isLoading),'the fixture page',10000);
 const page=await f.connectTarget((await f.targets()).find(t=>t.type==='page'&&t.url===url));
 const tint=async()=>(await f.snapshot()).tabs.find(t=>String(t.id)===String(id))?.pageBg;
 const expect=async(color,what)=>{
  await w.waitFor(tint,v=>near(v,color),what,10000);
  result.checks.push(what);
 };
 const run=async(body)=>{copyCount+=await copies(body);};

 await run(async()=>{
  await page.eval(`(()=>{document.documentElement.style.background=document.body.style.background='#1f6f4a';
   document.body.style.margin='0';document.body.style.height='4000px';
   const h=document.createElement('div');h.id='head';
   h.style.cssText='position:absolute;top:0;left:0;right:0;height:120px;background:#8a1c2b';
   document.body.append(h);})()`);
  await expect('#8a1c2b','a header at the top of the page gives the Island its color');
  await page.eval(`document.getElementById('head').style.background='rgba(0, 0, 255, 0.5)'`);
  await expect('#1038a5','a translucent header is blended over the page behind it');
  await page.eval(`document.getElementById('head').style.background='#224466'`);
  await expect('#224466','a header recolored by the page is followed');
  await page.eval(`document.getElementById('head').style.background='linear-gradient(90deg, #ff0000, #0000ff)'`);
  await pause(1500);
  assert.ok(near(await tint(),'#224466'),`a header drawn with an image should keep the tint, got ${await tint()}`);
  result.checks.push('a header drawn with an image keeps the tint the Island had');
  await page.eval(`(()=>{document.getElementById('head').style.background='#553300';history.pushState({}, '', '/tint-styles/next');})()`);
  await expect('#553300','a same-document navigation reads the page again');
  // Scrolling moves the header away and shows the page behind it.
  for(let i=0;i<6;i++){await page.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:200,y:300,deltaX:0,deltaY:120});await pause(80);}
  await expect('#1f6f4a','scrolling the header away gives the Island the page\'s own color');
  // Live sites the first styles read missed (December 2026): a stripe drawn as
  // the header's top border, a soft gradient over the header's own color, and
  // a top-to-bottom gradient over nothing.
  await page.eval(`(()=>{scrollTo(0,0);const h=document.getElementById('head');
   h.style.background='#ffffff';h.style.borderTop='3px solid #e7700d';})()`);
  await expect('#e7700d','a top border across the page gives the Island its color');
  await page.eval(`(()=>{const h=document.getElementById('head');h.style.borderTop='';
   h.style.backgroundColor='#0a0907';h.style.backgroundImage='radial-gradient(50% 160% at 50% 0, rgba(255, 200, 100, 0.2), transparent)';})()`);
  await expect('#0a0907','a soft gradient over a header color gives that color');
  await page.eval(`(()=>{const h=document.getElementById('head');
   h.style.background='linear-gradient(#102039, #08101e)';})()`);
  await expect('#102039','a top-to-bottom gradient gives its first color');

  // A page drawn by a gradient from its first paint, whose theme-color comes later.
  const fixed=f.server.listeners('request');f.server.removeAllListeners('request');
  f.server.on('request',(q,r)=>{if(!q.url.startsWith('/theme-late')){for(const l of fixed)l.call(f.server,q,r);return;}
   r.writeHead(200,{'content-type':'text/html'});
   r.end(`<title>theme late</title><style>html{background:linear-gradient(90deg,#ff0000,#0000ff) fixed}</style><body style="height:3000px">
<script>setTimeout(()=>{const m=document.createElement('meta');m.name='theme-color';m.content='#3355aa';document.head.append(m);},1500)</script>`);});
  await page.eval(`location.href='/theme-late'`);
  await expect('#3355aa','a page whose top can\'t be read takes the theme-color it sets late');
 });
 result.copies=copyCount;
 assert.equal(copyCount,0,`expected no page copies with styles on, saw ${copyCount}`);
 result.checks.push('no copy of the page was made');
 await visible();result.result='pass';
}catch(error){result.result=error.code==="BLANC_ENVIRONMENT_STOP"?"blocked-environment":"fail";result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result="fail";process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,"browser.log")))fs.copyFileSync(path.join(f.directory,"browser.log"),path.join(out,"browser.log"));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,"result.json"),JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify(result));
}
