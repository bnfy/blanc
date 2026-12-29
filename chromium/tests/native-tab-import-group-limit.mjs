// Bring Your Tabs, the organize step: the import accepts 12 Named Groups
// (tab-import-session.js MAX_SESSION_GROUPS). The page let a person make a
// thirteenth, and the import then failed at its last step with only "Blanc
// couldn't open those tabs". Making one more than the import accepts is now
// refused where it is made, in words that say why.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {sessionBytes} from './lib/import-fixture.mjs';
import {importSheet} from './adapters/import.mjs';
import {chromeProfileRoot} from './lib/platform.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tab-import-group-limit-'));
const here=path.dirname(fileURLToPath(import.meta.url));
const own=JSON.parse(fs.readFileSync(path.join(here,'../blanc/fork-strings.json'),'utf8'));
const LIMIT=12,limitText=own['tabImport.groupName.limit'].en.replace('{max}',String(LIMIT));
const NAMES=['Alpha','Bravo','Charlie','Delta','Echo','Foxtrot','Golf','Hotel','India','Juliet','Kilo','Lima','Mike','November'];
const page=body=>importSheet(w,`async()=>{${body}}`);
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const sessions=path.join(chromeProfileRoot(f.browserHome),'Default','Sessions');fs.mkdirSync(sessions,{recursive:true});
 fs.writeFileSync(path.join(sessions,'Session_100'),sessionBytes(Array.from({length:4},(_,i)=>({url:f.base+'/limit-'+i,title:'Limit '+i}))));
 await w.api('openPage',['tab-import']);
 await w.waitFor(()=>page('return document.readyState==="complete"&&!!window.bowserPages?.tabImport;'),Boolean,'the Bring Your Tabs sheet',10000);
 await w.waitFor(()=>page(`return document.querySelectorAll('.tab-import-source-btn').length;`),n=>n>0,'Chrome\'s profile',10000);
 await page(`document.querySelector('.tab-import-source-btn').click();`);
 await w.waitFor(()=>page(`return document.querySelector('[data-step-panel="tabs"]')?.hidden===false&&!document.getElementById('tabImportContinueToOrganize').disabled;`),Boolean,'the source\'s tabs',15000);
 await page(`document.getElementById('tabImportContinueToOrganize').click();`);
 await w.waitFor(()=>page(`return document.querySelectorAll('#tabImportOrganizeBoard select').length;`),n=>n>0,'the organize step',10000);
 const groups=()=>page(`return [...document.querySelectorAll('#tabImportOrganizeBoard .tab-import-group-name')].map(input=>input.value);`);
 const make=name=>page(`const input=document.getElementById('tabImportNewGroupName');input.value=${JSON.stringify(name)};document.getElementById('tabImportNewGroupForm').requestSubmit();
  return {status:document.getElementById('tabImportStatus').textContent,left:input.value};`);
 const start=(await groups()).length;assert.ok(start<LIMIT,'expected room to make groups: '+start);
 const made=NAMES.slice(0,LIMIT-start);
 for(const name of made){const after=await make(name);assert.equal(after.status,'','expected "'+name+'" made without a complaint: '+after.status);}
 assert.equal((await groups()).length,LIMIT);
 result.checks.push('a person can make groups up to the '+LIMIT+' the import accepts');

 const extra=NAMES[made.length],refused=await make(extra);
 assert.equal((await groups()).length,LIMIT,'expected no thirteenth group: '+JSON.stringify(await groups()));
 assert.equal(refused.status,limitText);
 assert.equal(refused.left,extra,'expected the typed name kept for the person');
 result.checks.push('one more is refused where it is made, the page says "'+limitText+'", and the typed name stays');

 // Removing a group makes room again.
 await page(`[...document.querySelectorAll('#tabImportOrganizeBoard section.tab-import-review-group')].find(section=>section.querySelector('.tab-import-group-name')?.value===${JSON.stringify(made[0])}).querySelector('.tab-import-restore-btn').click();`);
 await w.waitFor(groups,names=>names.length===LIMIT-1,'a group removed',10000);
 const again=await make(extra);
 assert.equal(again.status,'');assert.ok((await groups()).includes(extra));
 result.checks.push('removing a group makes room for another');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result='fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
