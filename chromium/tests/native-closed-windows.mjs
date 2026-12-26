// A closed window in Recently closed is named after the page it showed, and
// says how many tabs it held; it used to read only "Window". A private tab's
// title never names a window, and a window that held nothing but an unused
// Start Page leaves no row.
//   node chromium/tests/native-closed-windows.mjs CONFIG OUT
import fs from 'node:fs';
import http from 'node:http';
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
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-closed-windows-'));
const LONG='A very long page title that cannot fit on one row of the panel, so its end fades out before the edge of the list';
const TITLES={harbor:'Harbor tides',orchard:'Orchard notes',lantern:'Lantern repair',long:LONG,secret:'Private surprise'};
const server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>${TITLES[q.url.slice(1)]??'Other'}</title><p>Local synthetic page</p>`);});
const visible=()=>assertRendering(e=>f.host.eval(e));
const closed=async()=>(await w.snapshot()).closed;
let base;
// Opens a window on `pages`, then closes the whole window. Its first tab, the
// Start Page every new window has, is closed unless `keepStart`.
async function closeWindowOf(pages,{keepStart=false,privatePage=null}={}){
 const id=await w.call('openNewWindow');
 const start=(await w.call('windowRuntimes')).find(r=>r.id===id);assert.ok(start);
 const first=start.tabs?.[0]?.id??start.activeTabId;
 for(const page of pages)await w.call('openTabInWindow',id,`${base}/${page}`);
 if(privatePage)await w.call('openTabInWindow',id,`${base}/${privatePage}`,{private:true});
 if(!keepStart)await w.call('closeTabInWindow',id,String(first));
 assert.equal(await w.call('closeWindowRuntime',id),true);
}
const row=(rows,title)=>rows.find(r=>r.title===title);
// The rows as the panel draws them, with whether each count is in view.
const drawn=()=>w.frame('overlay').evaluate(()=>[...document.querySelectorAll('.closed-row')].map(el=>{
 const count=el.querySelector('.closed-count'),box=el.getBoundingClientRect(),c=count?.getBoundingClientRect();
 return {title:el.querySelector('.row-title').textContent,count:count?.textContent??null,forget:el.querySelector('.closed-forget').getAttribute('aria-label'),
  whole:!count||(count.scrollWidth<=count.clientWidth+1&&c.left>=box.left&&c.right<=box.right)};}));
try{
 await new Promise((ok,no)=>server.listen(0,'127.0.0.1',ok).on('error',no));base=`http://127.0.0.1:${server.address().port}`;
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});
 await installDriver(f.host);await visible();await w.reset();await w.api('clearClosedEntries');

 await closeWindowOf(['harbor']);
 await w.waitFor(closed,rows=>rows.some(r=>r.window||r.title==='Window'||r.title==='Harbor tides'),'the closed window');
 result.rows=await closed();
 assert.equal(row(result.rows,'Harbor tides')?.tabCount,1,'a one-page window is named after its page');
 result.checks.push('a closed window with one page is named after that page');

 await w.api('clearClosedEntries');
 await closeWindowOf(['harbor','orchard','lantern']);
 let rows=await w.waitFor(closed,r=>r.length===1,'one closed window');
 assert.equal(rows[0].title,'Lantern repair');assert.equal(rows[0].tabCount,3);assert.equal(rows[0].window,true);
 result.checks.push('a closed window with several pages is named after the page it showed, and keeps its count');

 await w.api('clearClosedEntries');
 await closeWindowOf(['orchard'],{keepStart:true,privatePage:'secret'});
 rows=await w.waitFor(closed,r=>r.length===1,'the window without its private tab');
 assert.equal(rows[0].title,'Orchard notes');assert.ok(!JSON.stringify(rows).includes('Private surprise'));
 result.checks.push('a private tab, active when the window closed, never names it; nor does an unused Start Page');

 await w.api('clearClosedEntries');
 await closeWindowOf([],{keepStart:true});
 await new Promise(r=>setTimeout(r,1000));
 result.startOnly=await closed();
 assert.deepEqual(result.startOnly,[]);
 result.checks.push('a window with only an unused Start Page leaves no row');

 await closeWindowOf(['harbor','long']);await closeWindowOf(['orchard']);
 await w.waitFor(closed,r=>r.length===2,'two closed windows');
 await w.call('openPanel');
 await w.waitFor(()=>w.call('overlayMode'),m=>m==='panel','the panel');
 await w.frame('overlay').evaluate(()=>{const b=document.querySelector('[data-drag-section="closed"]');if(b.dataset.collapsed==='true')b.querySelector('.ghead-toggle').click();});
 result.drawn=await w.waitFor(drawn,r=>r.length===2,'the closed rows');
 const long=result.drawn.find(r=>r.title===LONG),one=result.drawn.find(r=>r.title==='Orchard notes');
 assert.equal(long?.count,'2 tabs');assert.equal(long.whole,true);assert.ok(long.forget.includes('2 tabs'));
 assert.equal(one?.count,null);
 result.checks.push('the panel shows the page title, and a long one never hides the count');
 // The panel grows open; picture it once its height has stopped changing.
 let height=-1;await w.waitFor(async()=>{const box=await w.call('overlayPanelRect'),h=box?box.bottom-box.top:0,same=h>0&&h===height;height=h;if(!same)await new Promise(r=>setTimeout(r,250));return same;},Boolean,'the panel to finish opening');
 const shot=await f.host.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'panel.png'),Buffer.from(shot.data,'base64'));

 await w.relaunch();await visible();
 rows=await w.waitFor(closed,r=>r.length===2,'the rows after a relaunch');
 assert.deepEqual(rows.map(r=>[r.title,r.tabCount]),[[LONG,2],['Orchard notes',1]]);
 result.checks.push('the names survive a relaunch');
 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 server.close();
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
