// Double-clicking the band to maximize, frame by frame. macOS steps the window
// through a zoom without returning to the run loop, and in beta.27 the Island's
// glass slid down over the page, its icons trailed it and the new area showed
// Chromium's blue frame color until the page caught up (owner, 2026-12-22).
// A screen recording is the only witness: glass is drawn by macOS, and the
// page cannot run script until the zoom is over.
//   [GLASS=on|off] [LAYOUTS=top,vertical] [MEASURE=1] [DISABLE=Feature] node chromium/tests/native-window-zoom.mjs CONFIG OUT
// MEASURE=1 records without judging, for an older build. Before patch 0154,
// bare window reached 463 pixels or more and the pill was off for 22 to 40
// frames; with it, at most 37 and 9 (2026-12-22, Mac Studio). DISABLE=Feature turns one of
// Chromium's features off. macOS only. It needs a
// logged-in session with Screen Recording: run it from Terminal, not over SSH.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {createWorld} from './world.mjs';

const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assert.equal(process.platform,'darwin');assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,glass:process.env.GLASS??'build default',cases:[],failures:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-window-zoom-')),pause=ms=>new Promise(r=>setTimeout(r,ms));
f.extraArgs=['-AppleLanguages','(en)','-NSRequiresAquaSystemAppearance','YES'];
if(process.env.GLASS)f.extraArgs.push(`--${process.env.GLASS==='on'?'enable':'disable'}-features=BlancMacLiquidGlass`);
if(process.env.DISABLE)f.extraArgs.push(`--disable-features=${process.env.DISABLE}`);

// Reads the recording in a page, at 960 pixels across. The page is one flat
// color, which the band takes too, so in every frame the window is that color
// with only the Island on it.
//   bare   how far the window goes on past the page, right or down, in
//          pixels: what changed on the screen there and is not the page
//   stray  the part of the page that is not its own flat color, as under glass
//   pill   how far the pill, looked for at the middle of the band, is from the
//          pill at rest: the mean difference of its pixels, 0 to 255
const read=(page,url,pill)=>page.eval(`(async()=>{
 const v=document.createElement('video');v.muted=true;v.src=${jsLiteral(url)};
 await new Promise((ok,no)=>{v.onloadeddata=ok;v.onerror=()=>no(Error('The recording does not play: '+v.error?.message));});
 const W=960,H=Math.round(960*v.videoHeight/v.videoWidth),c=new OffscreenCanvas(W,H),x=c.getContext('2d',{willReadFrequently:true});
 const at=async t=>{const seeked=new Promise(r=>v.addEventListener('seeked',r,{once:true}));v.currentTime=t;await seeked;x.drawImage(v,0,0,W,H);return x.getImageData(0,0,W,H).data;};
 const isPage=(d,k)=>d[k]>150&&d[k+2]>150&&d[k+1]<110;
 const box=d=>{const cols=new Uint16Array(W),rows=new Uint16Array(H);
  for(let y=24;y<H;y++)for(let i=0;i<W;i++)if(isPage(d,(y*W+i)*4)){cols[i]++;rows[y]++;}
  const span=(a,min)=>{let lo=a.findIndex(n=>n>=min),hi=a.length-1;while(hi>lo&&a[hi]<min)hi--;return [lo,hi+1];};
  const [l,r]=span(cols,60),[t,b]=span(rows,60);return {l,r,t,b};};
 const scale=W/${pill.screen},P={w:Math.round(${pill.width}*scale)+4,h:Math.round(${pill.height}*scale)+4,y:Math.round(${pill.y}*scale)-2};
 const crop=(d,b,dx=0,dy=0)=>{const left=Math.round((b.l+b.r)/2-P.w/2)+dx,top=b.t+P.y+dy,o=new Uint8Array(P.w*P.h*3);let n=0;
  for(let y=0;y<P.h;y++)for(let i=0;i<P.w;i++){const k=((top+y)*W+left+i)*4;o[n++]=d[k];o[n++]=d[k+1];o[n++]=d[k+2];}return o;};
 const rest=(await at(1.2)).slice(),restBox=box(rest),end=v.duration-0.2,frames=[];
 const middle=(Math.round((restBox.t+restBox.b)/2)*W+restBox.l+40)*4,flat=rest.slice(middle,middle+3);
 const isFlat=(d,k)=>Math.max(Math.abs(d[k]-flat[0]),Math.abs(d[k+1]-flat[1]),Math.abs(d[k+2]-flat[2]))<=22;
 // The last of the largest windows seen is the maximized one at rest: what
 // covers its page there (a system dialog, a notification) is not Blanc's.
 let full=null,fullBox=null;const area=b=>(b.r-b.l)*(b.b-b.t),coarse=[];
 for(let t=1.3;t<end;t+=0.1){const d=await at(t),b=box(d);coarse.push([t,area(b)]);if(!fullBox||area(b)>=area(fullBox)*0.995){full=d.slice();fullBox=b;}}
 const over=new Uint8Array(W*H);
 for(let y=6;y<H-6;y++)for(let i=6;i<W-6;i++)if(!isFlat(full,(y*W+i)*4))for(let q=-6;q<=6;q+=3)for(let p=-6;p<=6;p+=3)over[(y+q)*W+i+p]=1;
 // Every frame around a change of size, ten a second elsewhere.
 const near=t=>coarse.some(([at,a],n)=>n&&Math.abs(a-coarse[n-1][1])>area(restBox)*0.01&&t>coarse[n-1][0]-0.4&&t<at+0.2);
 const times=[];for(let n=0,t=1.3;t<end;t=1.3+ ++n/60)if(n%6===0||near(t))times.push(t);
 const same=[crop(rest,restBox),crop(full,fullBox)];
 for(const t of times){
  const d=await at(t),b=box(d);let stray=0;
  // Along lines out from the page's edges, so a notification or the Dock
  // elsewhere on the screen is not mistaken for the window.
  const changed=(i,y)=>{const k=(y*W+i)*4;return Math.max(Math.abs(d[k]-rest[k]),Math.abs(d[k+1]-rest[k+1]),Math.abs(d[k+2]-rest[k+2]))>40;};
  const runs=[[],[]];
  for(let n=1;n<10;n++){
   const y=Math.round(b.t+(b.b-b.t)*n/10),i=Math.round(b.l+(b.r-b.l)*n/10);let r=0,q=0;
   while(b.r+2+r<W&&changed(b.r+2+r,y))r++;while(b.b+2+q<H&&changed(i,b.b+2+q))q++;
   runs[0].push(r);runs[1].push(q);
  }
  const bare=Math.max(...runs.map(r=>r.sort((a,b)=>a-b)[4]));
  for(let y=24;y<H;y+=2)for(let i=0;i<W;i+=2){const n=y*W+i,k=n*4;if(isFlat(d,k))continue;
   if(y>b.t+${pill.strip}*scale&&y<b.b-4&&i>b.l+4&&i<b.r-4&&!over[n])stray+=4;}
  let best=255;
  for(const s of same)for(let dy=-2;dy<=2;dy++)for(let dx=-3;dx<=3;dx++){const o=crop(d,b,dx,dy);let sum=0;for(let n=0;n<o.length;n++)sum+=Math.abs(o[n]-s[n]);best=Math.min(best,sum/o.length);}
  frames.push({t:+t.toFixed(3),width:b.r-b.l,bare,stray:+(stray/(W*H)).toFixed(4),pill:+best.toFixed(1)});
 }
 // A step that misses its frame shows for a frame or two, in any build.
 const steps=new Set(frames.map(f=>f.width)).size,off=frames.filter(f=>f.pill>14).length,worst=key=>frames.reduce((a,b)=>b[key]>a[key]?b:a);
 return {steps,off,from:restBox,to:fullBox,worst:{bare:worst('bare'),stray:worst('stray'),pill:worst('pill')},frames};
})()`,undefined,120000);

let site=null;
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 site=http.createServer((q,r)=>{
  const name=/^\/([a-z]+)\.mov$/.exec(q.url)?.[1];
  if(name&&['top','vertical'].includes(name)){
   // Seeking needs ranges.
   const data=fs.readFileSync(path.join(out,name+'.mov')),m=/bytes=(\d+)-(\d*)/.exec(q.headers.range??''),from=m?+m[1]:0,to=m&&m[2]?+m[2]:data.length-1;
   r.writeHead(m?206:200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':to-from+1,...(m&&{'Content-Range':`bytes ${from}-${to}/${data.length}`})});r.end(data.subarray(from,to+1));return;
  }
  r.writeHead(200,{'Content-Type':'text/html'});r.end('<!doctype html><title>Zoom</title><style>html,body{margin:0;background:#d020d0;min-height:100vh}</style>');
 }).listen(0,'127.0.0.1');
 await once(site,'listening');
 const base=`http://127.0.0.1:${site.address().port}`,url=base+'/zoom';
 for(const layout of (process.env.LAYOUTS??'top,vertical').split(',')){
  if(layout==='vertical'){await w.api('setTabLayout',['vertical']);await pause(800);}
  const tab=await w.call('openTab',url);await w.call('activateTab',tab);
  const target=(await f.targets()).find(t=>t.type==='page'&&t.url===url);
  const {windowId}=await f.browser.send('Browser.getWindowForTarget',{targetId:target.id});
  const bounds=b=>f.browser.send('Browser.setWindowBounds',{windowId,bounds:b});
  await bounds({left:40,top:80,width:900,height:600});
  execFileSync('/usr/bin/osascript',['-l','JavaScript','-e',`ObjC.import('AppKit');$.NSRunningApplication.runningApplicationWithProcessIdentifier(${f.process.pid}).activateWithOptions(3);delay(0.5)`],{timeout:10000});
  await pause(1200);
  const pill=await f.host.eval(`(()=>{const s=document.getElementById('strip'),b=s.contentDocument.getElementById('islandPill').getBoundingClientRect();
   return {width:b.width,height:b.height,y:s.getBoundingClientRect().y+b.y,screen:screen.width,strip:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--strip-h'))||68};})()`);
  const file=path.join(out,layout+'.mov'),recorder=spawn('/usr/sbin/screencapture',['-v','-V5','-x',file],{stdio:'inherit'}),ended=once(recorder,'exit');
  await pause(1700);
  await bounds({windowState:'maximized'});await pause(1300);
  await bounds({windowState:'normal'});await ended;
  const page=await f.connectTarget(target),entry={name:layout,pill,...await read(page,`${base}/${layout}.mov`,pill)};
  result.cases.push(entry);
  console.log(layout,'widths seen',entry.steps,'worst',JSON.stringify(entry.worst));
  const fail=text=>result.failures.push(`${layout}: ${text}`);
  if(entry.steps<6)fail(`only ${entry.steps} window widths were recorded, so this proves nothing`);
  // The rail is beside the page and not its color, so only a window without
  // one can tell bare window from the rest.
  if(layout==='top'&&entry.worst.bare.bare>60)fail(`the window went on ${entry.worst.bare.bare} of 960 pixels past its page at ${entry.worst.bare.t} s`);
  if(entry.worst.stray.stray>0.001)fail(`something lay over ${(entry.worst.stray.stray*100).toFixed(1)}% of the screen's page at ${entry.worst.stray.t} s`);
  if(entry.off>12)fail(`the pill did not look as it does at rest in ${entry.off} frames, worst at ${entry.worst.pill.t} s (${entry.worst.pill.pill})`);
 }
 result.result=result.failures.length&&process.env.MEASURE!=='1'?'fail':'pass';
 if(result.result==='fail'){process.exitCode=1;console.error(result.failures.join('\n'));}
}catch(error){result.result='fail';result.error=String(error?.stack??error);process.exitCode=1;console.error(error);}
finally{
 site?.closeAllConnections();site?.close();
 await f.close?.().catch(()=>0);
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');
}
