// The preview deliberately has no Patron activation. Check the independent
// icon catalog and invalid legacy preference handling without claiming F17-2.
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
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-icon-catalog-'));
try {
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const catalog=await inSettings(w,'appearance',async(a,d)=>{const group=d.find('#blancAppIcon');
  if(!group)return {missing:'#blancAppIcon'};
  const card=d.find('#blancAppearance'),style=getComputedStyle(card);
  if(style.containerType!=='inline-size'||['paddingTop','paddingBottom','paddingLeft','paddingRight'].some(k=>!parseFloat(style[k])))
   throw Error('Appearance needs a padded responsive container');
  if(card.scrollWidth>card.clientWidth+1)throw Error('Appearance overflow');
  const images=[...group.querySelectorAll('img')];
  await Promise.all(images.map(img=>img.decode()));
  if(images.length!==5||images.some(img=>!img.naturalWidth))throw Error('Missing App icon previews');
  return {value:[...group.querySelectorAll('input[type=radio]:enabled')].map(el=>el.value)};
 });
 assert.deepEqual(catalog,['ink','blanc-2','blanc-2-cream','sunrise','sunrise-dark']);
 for(const icon of catalog){await w.call('setAppIcon',icon);await w.waitFor(()=>w.call('appIcon'),value=>value===icon,'catalog icon '+icon);}
 result.checks.push('all five catalog icons remain selectable without a Patron key');
 for(const retired of ['sunrise-gold','sunrise-amber','sunrise-spectrum']){
  await w.call('setAppIcon',retired);
  await w.waitFor(()=>w.call('appIcon'),value=>value==='sunrise','migrate '+retired);
 }
 result.checks.push('retired Sunrise variants keep the original sunrise mark');
 await w.call('setAppIcon','blanc-2');
 await w.waitFor(()=>w.call('appIcon'),value=>value==='blanc-2','select Blanc 2');
 await w.relaunch();
 assert.equal(await w.call('appIcon'),'blanc-2');
 result.checks.push('the optional Blanc 2 mark survives restart');
 await inSettings(w,'appearance',async()=>{await new Promise((resolve,reject)=>chrome.settingsPrivate.setPref('blanc.app_icon','ember','',ok=>ok?resolve():reject(Error('Preference rejected'))));return {value:true};});
 await w.waitFor(()=>w.call('appIcon'),value=>value==='ink','retired icon normalized');
 const stored=await inSettings(w,'appearance',async()=>({value:(await new Promise(resolve=>chrome.settingsPrivate.getPref('blanc.app_icon',resolve))).value}));
 assert.equal(stored,'ink');result.checks.push('a retired saved icon is normalized to Sunrise 2 in native preferences and snapshot');
 await w.relaunch();assert.equal(await w.call('appIcon'),'ink');
 result.checks.push('the normalized Sunrise 2 choice survives restart');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
} catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally {const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));}
