// A private tab reads as one dark look whatever the system's own appearance
// is (owner, 2026-12-19): the Island's labels and icons stand out
// against what is really drawn behind them, at rest and in the open panel,
// and the band and the Start Page meet without a seam. With native glass the
// material is drawn by macOS, so this reads the screen itself; DevTools
// captures leave the glass out. Ordinary tabs are captured beside them. On
// Windows and Linux, which have no glass, the window's own minimize, maximize
// and close buttons are drawn over the band, so they are read too, as they are
// over a dark site in an ordinary tab.
// GNOME and the desktops like it have Chromium draw those buttons with the GTK
// theme instead, so Linux looks a second time as GNOME, into OUT/gnome.
//   [GLASS=on|off] [SYSTEM=light] [THEMES=midnight,champagne] [MEASURE=1]
//     node chromium/tests/native-private-look.mjs CONFIG OUT
// SYSTEM=light runs the app as on a Mac in light appearance. MEASURE=1 records
// without judging, for a capture of an older build. The Mac needs a logged-in
// session with Screen Recording, so run it from Terminal there, not over SSH;
// hosted Windows and Linux runners take it as a native check.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {captureRect} from './lib/screen-capture.mjs';
import {createWorld} from './world.mjs';
import {inSettings} from './adapters/commands.mjs';

const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();const mac=process.platform==='darwin';assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,glass:process.env.GLASS??'build default',system:process.env.SYSTEM??'as set',cases:[],failures:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-private-look-'));
// A light GTK theme draws a light shadow under each dark symbol, and on a dark
// band the shadow alone reads well. So a button has to show the symbol it shows
// in an ordinary light window: |same| is the share of their pixels in common.
const sameSymbols=()=>{
 const named=name=>result.cases.find(c=>c.name===name)?.marks.filter(m=>m.selector==='window')??[];
 for(const c of result.cases){
  const like=c.name==='ordinary-dark-site'?`ordinary-rest-${result.appearances[0]}-${THEMES[0]}`:c.name.replace(/^private-rest/,'ordinary-rest');
  if(like===c.name)continue;
  for(const m of c.marks.filter(m=>m.selector==='window')){
   const shape=named(like).find(o=>o.label===m.label).shape;let both=0,either=0;
   for(let i=0;i<shape.length;i++){const a=shape[i]==='1',b=m.shape[i]==='1';both+=a&&b;either+=a||b;}
   m.same=+(both/either).toFixed(2);
   if(m.same<0.6)result.failures.push(`${c.name}: ${m.label} is not the symbol an ordinary light window shows (${m.same})`);
  }
  if(c.marks.some(m=>'same' in m))console.log(c.name,'same symbols',c.marks.flatMap(m=>'same' in m?[m.same]:[]).join(', '));
 }
};
let site=null;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
f.extraArgs=mac?['-AppleLanguages','(en)']:[];
if(mac&&process.env.SYSTEM==='light')f.extraArgs.push('-NSRequiresAquaSystemAppearance','YES');
if(mac&&process.env.GLASS)f.extraArgs.push(`--${process.env.GLASS==='on'?'enable':'disable'}-features=BlancMacLiquidGlass`);
const THEMES=(process.env.THEMES??'midnight,champagne').split(',');
// Text needs 4.5:1; an icon, as a graphic, 3:1 (WCAG 1.4.3 and 1.4.11).
// A disabled control recedes but still has to be seen: the Island's rule gives
// about 2 to 2.8:1, less what antialiasing takes from a thin line.
const FLOOR={text:4.5,icon:3,disabled:1.6};

const setTheme=theme=>inSettings(w,'appearance',async value=>{
 await new Promise((resolve,reject)=>chrome.settingsPrivate.setPref('blanc.appearance.visual_theme',value,'',ok=>ok?resolve():reject(Error('Preference rejected'))));
 return {value:true};},theme);

// What to read, in host coordinates: the pill's labels and buttons at rest,
// the panel's field, rows and footer when it is open.
const targets=async open=>[...await f.host.eval(`(()=>{
 const frame=document.getElementById(${open?"'overlay'":"'strip'"}),doc=frame.contentDocument,box=frame.getBoundingClientRect();
 const list=${open?`[['text','#addressInput'],['text','.row-title'],['icon','.act-btn svg'],['text','.footer-new span:first-of-type'],['icon','#islandFooter button svg']]`
  :`[['text','#pillDomain'],['text','#pillPrivateChip span'],['icon','#pillNav button svg'],['icon','#pillActions button svg'],['icon','#nativeExtensions']]`};
 const found=[];
 for(const [kind,selector] of list)for(const node of doc.querySelectorAll(selector)){
  const r=node.getBoundingClientRect();
  if(r.width<4||r.height<4||getComputedStyle(node).visibility==='hidden'||node.closest('[hidden]'))continue;
  found.push({kind:node.closest('button')?.disabled?'disabled':kind,selector,label:(node.closest('button')?.ariaLabel||node.textContent||selector).trim().slice(0,40),
   x:box.x+r.x,y:box.y+r.y,width:r.width,height:r.height});
 }
 return found.slice(0,24);
})()`),...open?[]:await windowButtons()];
// The window's own buttons, which the system's frame draws over the band:
// Windows' are 45 DIPs wide with 1 between (windows-frame.mjs), and Linux
// reports where its theme put them.
async function windowButtons(){
 if(mac)return [];
 const at=process.platform==='win32'?(width=>[['close',22],['maximize',68],['minimize',114]].map(([kind,right])=>({kind,x:width-right-10,y:4,width:20,height:20})))(await f.host.eval('innerWidth'))
  :(await f.host.eval('window.BlancPrototypeHost.windowButtons()')).buttons;
 // The symbol is the middle 16; over the whole button a thin line is too few
 // of its pixels to count.
 return at.map(b=>({kind:'icon',selector:'window',label:'window '+b.kind,x:b.x+b.width/2-8,y:b.y+b.height/2-8,width:16,height:16}));
}

// The ink and the surface inside each rectangle of a screen picture: the
// surface is its commonest tone, the ink the tone farthest from it that at
// least 1.5% of the pixels reach, so one stray pixel never counts.
const measure=(reader,png,rects,origin)=>reader.eval(`(async()=>{
 const i=new Image();i.src='data:image/png;base64,'+${jsLiteral(png.toString('base64'))};await i.decode();
 const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);
 const scale=i.width/${origin.width};
 const lin=v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;},lum=p=>0.2126*lin(p[0])+0.7152*lin(p[1])+0.0722*lin(p[2]);
 return ${jsLiteral(rects)}.map(r=>{
  const d=x.getImageData(Math.round(r.x*scale),Math.round(r.y*scale),Math.max(1,Math.round(r.width*scale)),Math.max(1,Math.round(r.height*scale))).data;
  const px=[];for(let k=0;k<d.length;k+=4)px.push([d[k],d[k+1],d[k+2]]);
  const bins=new Map();for(const p of px){const key=Math.round(lum(p)*100);bins.set(key,[...(bins.get(key)??[]),p]);}
  const common=[...bins.values()].sort((a,b)=>b.length-a.length)[0];
  const surface=[0,1,2].map(n=>Math.round(common.reduce((s,p)=>s+p[n],0)/common.length)),base=lum(surface);
  const ratio=p=>{const l=lum(p);return (Math.max(l,base)+0.05)/(Math.min(l,base)+0.05);};
  const ranked=px.map(p=>[ratio(p),p]).sort((a,b)=>b[0]-a[0]);
  const ink=ranked[Math.floor(ranked.length*0.015)];
  // A window button's drawn pixels: those at least halfway from the surface to
  // its ink, by color, so an antialiased edge counts the same light or dark.
  const span=ink[1].map((v,n)=>v-surface[n]),whole=span.reduce((t,v)=>t+v*v,0)||1;
  const shape=r.selector==='window'?{shape:px.map(p=>span.reduce((t,v,n)=>t+v*(p[n]-surface[n]),0)/whole>=0.5?1:0).join('')}:{};
  return {...r,surface,ink:ink[1],contrast:+ink[0].toFixed(2),...shape};
 });})()`,undefined,30000);

// The band's last row and the page's first, away from the Island.
const seam=(reader,png,bandHeight,width)=>reader.eval(`(async()=>{
 const i=new Image();i.src='data:image/png;base64,'+${jsLiteral(png.toString('base64'))};await i.decode();
 const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);
 const scale=i.width/${width},at=(fx,y)=>[...x.getImageData(Math.floor(fx*i.width),Math.round(y*scale),1,1).data].slice(0,3);
 const steps=[];for(let k=0;k<40;k++){const fx=0.03+0.94*k/39,a=at(fx,${bandHeight}-3),b=at(fx,${bandHeight}+3);steps.push(Math.max(...a.map((v,n)=>Math.abs(v-b[n]))));}
 steps.sort((a,b)=>a-b);return {median:steps[20],max:steps[39],band:at(0.05,${bandHeight}-3),page:at(0.05,${bandHeight}+3)};})()`,undefined,30000);

// macOS draws an inactive window's native controls in a neutral gray, so the
// Extensions button shows its own ink only while the app is in front.
const bringForward=()=>!mac||execFileSync('/usr/bin/osascript',['-l','JavaScript','-e',
 `ObjC.import('AppKit');const app=$.NSRunningApplication.runningApplicationWithProcessIdentifier(${f.process.pid});app.activateWithOptions(3);delay(0.5);app.active`],{encoding:'utf8',timeout:10000}).trim()==='true';

async function capture(b,file){
 if(mac)return execFileSync('/usr/sbin/screencapture',['-x',`-R${b.x},${b.y},${b.width},${b.height}`,file],{timeout:10000});
 const scale=await f.host.eval('devicePixelRatio'),px=v=>Math.round(v*scale);
 await captureRect({left:px(b.x),top:px(b.y),width:px(b.width),height:px(b.height)},file);
}
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==='1'});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const plain=await w.call('openTab',f.base+'/plain');
 // At the screen's left edge, clear of where macOS puts its dialogs: one left
 // unanswered there would be in the picture.
 const {windowId}=await f.browser.send('Browser.getWindowForTarget',{targetId:(await f.targets()).find(t=>t.type==='page'&&t.url===f.base+'/plain').id});
 await f.browser.send('Browser.setWindowBounds',{windowId,bounds:{left:0,top:40,width:mac?740:960,height:900}});
 const reader=await f.connectTarget((await f.targets()).find(t=>t.type==='page'&&t.url===f.base+'/plain'));
 // The person's own light or dark, and Blanc's theme, set before the private
 // tab opens: changing them opens Settings.
 // As GNOME, Blanc stays on System: a Light or Dark choice leaves the GTK theme.
 const gnome=process.env.AS_GNOME==='1';
 const appearances=gnome||mac&&process.env.SYSTEM==='light'?['system']:['light','dark'];
 result.appearances=appearances;
 for(const appearance of appearances)for(const theme of THEMES){
  await w.call('setAppearance',appearance);await setTheme(theme);
  for(const kind of ['private','ordinary']){
   const tab=kind==='private'?await w.call('openTab','blanc://newtab/?private=1',{private:true}):await w.call('openTab','blanc://newtab/');
   await w.call('activateTab',tab);await w.call('focusWindow');
   await w.waitFor(()=>f.host.eval(`document.documentElement.dataset.theme==='private'`),v=>v===(kind==='private'),kind+' Island');
   await pause(2600); // the page's 2 s wallpaper cross-fade
   const bounds=await w.call('windowContentBounds');
   for(const state of ['rest','panel']){
    if(state==='panel'){await w.call('openPanel');await pause(900);}
    const name=[kind,state,appearance,theme].join('-'),file=path.join(out,name+'.png');
    await w.waitFor(async()=>bringForward(),Boolean,'Blanc Prototype in front',10000);
    await capture(bounds,file);
    const png=fs.readFileSync(file),rects=await targets(state==='panel');
    assert.ok(rects.length>=(state==='panel'?2:4),`${name}: found ${rects.length} things to read`);
    const entry={name,marks:await measure(reader,png,rects,bounds)};
    if(state==='rest'){
     const band=await f.host.eval(`parseFloat(getComputedStyle(document.getElementById('headerBackdrop')).height)`);
     entry.seam=await seam(reader,png,band,bounds.width);
     if(kind==='private'&&entry.seam.median>6)result.failures.push(`${name}: the band and the page differ by ${entry.seam.median} along the seam`);
    }
    if(kind==='private')for(const m of entry.marks)
     if(m.contrast<FLOOR[m.kind])result.failures.push(`${name}: ${m.label} ${m.contrast}:1`);
    result.cases.push(entry);
    console.log(name,entry.seam?`seam ${entry.seam.median}`:'',entry.marks.map(m=>`${m.label} ${m.contrast}`).join(', '));
    if(state==='panel'){await w.api('closeOverlay',[false]);await pause(500);}
   }
   await w.call('activateTab',plain);await w.call('closeTab',tab);
  }
 }
 // A dark site tints the band of an ordinary light window the same way.
 if(!mac){
  await w.call('setAppearance',appearances[0]);await setTheme(THEMES[0]);
  site=http.createServer((_,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>Dark</title><style>html,body{background:#101418;color:#eee}</style>Dark site')).listen(0,'127.0.0.1');
  await once(site,'listening');
  const dark=await w.call('openTab',`http://127.0.0.1:${site.address().port}/`);
  await w.call('activateTab',dark);await w.call('focusWindow');await pause(1500);
  const bounds=await w.call('windowContentBounds'),name='ordinary-dark-site',file=path.join(out,name+'.png');
  await capture(bounds,file);
  const entry={name,marks:await measure(reader,fs.readFileSync(file),await windowButtons(),bounds)};
  for(const m of entry.marks)if(m.contrast<FLOOR.icon)result.failures.push(`${name}: ${m.label} ${m.contrast}:1`);
  result.cases.push(entry);console.log(name,entry.marks.map(m=>`${m.label} ${m.contrast}`).join(', '));
 }
 if(!mac)sameSymbols();
 result.result=result.failures.length&&process.env.MEASURE!=='1'?'fail':'pass';
 if(result.result==='fail'){process.exitCode=1;console.error(result.failures.join('\n'));}
}catch(error){result.result='fail';result.error=String(error?.stack??error);process.exitCode=1;console.error(error);}
finally{
 site?.closeAllConnections();site?.close();
 await f.close?.().catch(()=>0);
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');
}
if(process.platform==='linux'&&process.env.AS_GNOME!=='1'){
 console.log('== as GNOME');
 const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url),configFile,path.join(out,'gnome')],
  {stdio:'inherit',env:{...process.env,XDG_CURRENT_DESKTOP:'GNOME',AS_GNOME:'1',THEMES:'champagne'}});
 if(run.status!==0)process.exitCode=1;
}
