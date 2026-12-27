// The Blancmail card on a crowded Start Page (shipping #1876, F35-22).
// Shipping v1.55.0 and the fork measured the page to choose between the card
// and its pill, before the shortcut tiles had loaded, so on a crowded page the
// card never came, then showed only as the pill, and the pill would not open
// it. The card is an overlay now, and the minimized card is a capsule in the
// footer's left group after Mahjong.
//   node chromium/tests/native-blancmail-crowded.mjs <runtime-config.json> <out>
// Checks, through the pages adapter that F35-22 will use once the suite's
// shipping pin includes it: on a crowded Start Page (twelve shortcuts, the
// tallest clock, a 1180 x 820 window) the card opens and covers part of the
// shortcut grid; minimized, it is a capsule in the footer's left group, the
// Sunrise before the lettering, level with the item before it (the Mahjong
// pill); the capsule opens it again.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-blancmail-crowded-'));
const middle=r=>(r.top+r.bottom)/2;
const meets=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const read=()=>w.call('readBlancmailPromo');
// The Start Page itself, not the window's Island strip.
const shot=async name=>{const page=await tabPage(w,(await w.snapshot()).activeTabId);const {data}=await page.cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name),Buffer.from(data,'base64'));};
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==="1"});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 await w.call('setBlancmailPromoState',{minimized:false,enabled:true});
 assert.equal(await w.call('setCrowdedStartPage'),true);
 await w.call('newTab');
 await w.waitFor(read,v=>v?.visible===true&&v.shortcuts?.length===12,'the card beside twelve shortcuts',15000);
 // Kickturn's icon-only shortcuts leave the card its corner in this window, so
 // a smaller page brings the two together.
 {const page=await tabPage(w,(await w.snapshot()).activeTabId);await page.cdp.send('Emulation.setDeviceMetricsOverride',{width:760,height:520,deviceScaleFactor:0,mobile:false});}
 const open=await w.waitFor(read,v=>v?.visible===true&&v.viewportWidth===760&&v.shortcuts?.length===12,'the card on a smaller page',5000);
 result.open={card:open.card,shortcuts:open.shortcuts.length,viewportWidth:open.viewportWidth};
 assert.equal(open.pillVisible,false,'the card opens as the card, not the pill');
 const covered=open.shortcuts.filter(r=>meets(r,open.card)).length;
 assert.ok(covered>0,`the page is crowded enough to test: the card ${JSON.stringify(open.card)} meets a shortcut`);
 result.checks.push(`the card opened over a crowded Start Page, covering ${covered} of 12 shortcuts`);
 await shot('card.png');
 assert.equal(await w.call('clickBlancmailPromoButton','blancmailPromoMinimize'),true);
 const pill=await w.waitFor(read,v=>v?.pillVisible===true&&v.card===null,'the capsule',5000);
 result.pill={pill:pill.pill,inFooterLeft:pill.pillInFooterLeft,marks:pill.pillMarks,before:pill.pillBefore};
 assert.equal(pill.pillExpanded,'false');
 assert.equal(pill.pillInFooterLeft,true,'the capsule is one of the footer\'s left items');
 assert.deepEqual(pill.pillMarks,['blancmail-wordmark-light.svg#ping','blancmail-lettering-light.svg']);
 assert.ok(pill.pillBefore&&Math.abs(middle(pill.pill)-middle(pill.pillBefore))<=1.5,
  `the capsule is level with the item before it (${JSON.stringify(pill.pill)} vs ${JSON.stringify(pill.pillBefore)})`);
 result.checks.push('minimized, the card is a capsule in the footer\'s left group, Ping first, level with the item before it');
 await shot('capsule.png');
 assert.equal(await w.call('clickBlancmailPromoButton','blancmailPromoPill'),true);
 await w.waitFor(read,v=>v?.visible===true&&v.pillVisible===false,'the card again',5000);
 result.checks.push('the capsule opened the card again');
 result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
