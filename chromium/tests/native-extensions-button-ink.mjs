// The Island's Extensions button (patch 0124) is drawn in the theme's colors,
// as the Island's own buttons are: the glyph ink at rest, the accent on
// hover, and a dimmed glyph where no extension may run. Chromium draws
// that button natively, so this reads the colors from its drawn icon
// (extensionsButtonInk) and compares them with what the Island's CSS
// resolves to, in several themes, light and dark. The test extension makes
// chrome:// pages count as restricted, so the dimmed state shows there. A
// private tab turns the Island private in an ordinary window, and the button
// with it, at rest.
//   [GLASS=on|off] node chromium/tests/native-extensions-button-ink.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {inSettings} from './adapters/commands.mjs';

const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const extension=path.join(path.dirname(fileURLToPath(import.meta.url)),'fixtures','open-popup-extension');
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,cases:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-extensions-ink-'));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// GLASS=off draws the Island in the browser window, as Windows, Linux and
// Macs before macOS 26 do; the default leaves macOS glass as the build has it.
const glassOff=process.env.GLASS==='off';
const glassOn=process.env.GLASS==='on';
f.extraArgs=[`--load-extension=${extension}`,`--disable-features=DisableLoadExtensionCommandLineSwitch${glassOff?',BlancMacLiquidGlass':''}`];
if(glassOn)f.extraArgs.push('--enable-features=BlancMacLiquidGlass');
const THEMES=['champagne','midnight','monochrome','muted-blues'];

// '#RRGGBBAA' from the hook; 'rgb(r, g, b)', 'rgba(r, g, b, a)' or
// 'color(srgb r g b / a)' from getComputedStyle.
const hex=v=>({r:parseInt(v.slice(1,3),16),g:parseInt(v.slice(3,5),16),b:parseInt(v.slice(5,7),16),a:parseInt(v.slice(7,9),16)});
function css(v){
 let m=v.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/);
 if(m)return {r:+m[1],g:+m[2],b:+m[3],a:Math.round(255*(m[4]===undefined?1:+m[4]))};
 m=v.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
 if(m)return {r:Math.round(255*m[1]),g:Math.round(255*m[2]),b:Math.round(255*m[3]),a:Math.round(255*(m[4]===undefined?1:+m[4]))};
 throw Error(`Unreadable color ${v}`);
}
// Antialiasing and premultiplied storage round each channel by a step or
// two, and a more transparent pixel rounds further.
function close(drawn,want,label){
 const d=hex(drawn),c=css(want),slack=d.a<200?6:3;
 for(const k of ['r','g','b','a'])assert.ok(Math.abs(d[k]-c[k])<=slack,`${label}: drew ${drawn}, the Island's buttons use ${want}`);
}
// The Island's colors, resolved by the browser from its own CSS inside the
// resting Island (so glass, light and dark apply as they do on screen).
const islandInk=()=>f.host.eval(`(()=>{const strip=document.getElementById('strip')?.contentDocument??document;
 const pill=strip.getElementById('islandPill');if(!pill)return null;
 const probe=strip.createElement('span');pill.append(probe);
 const read=value=>{probe.style.color=value;return getComputedStyle(probe).color;};
 const glass=pill.getAttribute('data-native-glass')==='on';
 const ink={glass,glyph:read('var(--glyph)'),accent:read('var(--accent)'),
  dim:read(glass?'color-mix(in srgb, var(--ink) 65%, transparent)':'color-mix(in srgb, var(--text-dim) 45%, transparent)')};
 probe.remove();return ink;})()`);
const setTheme=theme=>inSettings(w,'appearance',async value=>{
 await new Promise((resolve,reject)=>chrome.settingsPrivate.setPref('blanc.appearance.visual_theme',value,'',ok=>ok?resolve():reject(Error('Preference rejected'))));
 return {value:true};},theme);

try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==='1'});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 await w.waitFor(async()=>(await f.targets()).find(t=>t.type==='service_worker'&&/^chrome-extension:\/\/[a-p]{32}\//.test(t.url)),Boolean,'the test extension',15000);
 const tab=await w.call('openTab',f.base+'/plain');
 for(const appearance of ['light','dark']){
  await w.call('setAppearance',appearance);
  for(const theme of THEMES){
   await setTheme(theme);
   for(const [page,url] of [['site',f.base+'/plain'],['restricted','chrome://version/'],['private',f.base+'/plain?private']]){
    const opened=page==='private'?await w.call('openTab',url,{private:true}):null;
    if(opened===null){await w.call('activateTab',tab);await w.call('navigateTab',tab,url);}
    else await w.waitFor(()=>f.host.eval(`document.documentElement.dataset.theme`),v=>v==='private','the private Island');
    const label=`${appearance} ${theme} ${page}`;
    // The button and the Island redraw when the theme or the page's state
    // reaches them; give both a moment before failing.
    let drawn,want;
    for(let i=0;;i++){
     want=await islandInk();drawn=await w.native('extensionsButtonInk',[]);
     assert.ok(want,`${label}: the Island`);assert.ok(drawn,`${label}: the Extensions button`);
     try{
      if(page!=='restricted'){close(drawn.normal,want.glyph,`${label} at rest`);close(drawn.hovered,want.accent,`${label} on hover`);}
      else close(drawn.normal,want.dim,`${label} dimmed`);
      break;
     }catch(error){if(i===19)throw error;await pause(250);}
    }
    if(glassOn)assert.ok(want.glass&&drawn.inIslandWindow,label+' uses native glass');
    if(glassOff)assert.equal(drawn.inIslandWindow,false,`${label}: the button stays in the browser window without glass`);
    result.cases.push({appearance,theme,page,drawn,island:want});
    console.log('ok',label,page!=='restricted'?`${drawn.normal} ${drawn.hovered}`:drawn.normal,drawn.inIslandWindow?'(glass)':'(browser window)');
    if(opened!==null){await w.call('activateTab',tab);await w.call('closeTab',opened);}
   }
  }
 }
 result.result='pass';
}catch(error){result.result='fail';result.error=String(error?.stack??error);process.exitCode=1;console.error(error);}
finally{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');await f.close?.().catch(()=>0);fs.rmSync(parent,{recursive:true,force:true});}
