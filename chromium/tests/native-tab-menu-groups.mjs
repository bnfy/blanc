// A right-click on a site icon or pinned tile in the closed Island opens that
// tab's own menu, and Move to Group there moves it into an existing group.
// Before January 2027 the menu was always the current tab's, never listed the
// groups, and didn't open at all while the current tab sat in a folded group.
//   node chromium/tests/native-tab-menu-groups.mjs <runtime-config.json> <out>
// Right-clicks are simulated through the host (the Studio's SSH session may
// not post real events), so the window first moves clear of the real pointer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {avoidRealPointer} from './lib/real-pointer.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-tab-menu-groups-'));
const OV="document.getElementById('overlay').contentDocument",MENU=`${OV}.querySelector('body > .prototype-tab-menu')`;
const click=async(at,button)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased'])
 await f.host.send('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,button:type==='mouseMoved'?'none':button,clickCount:type==='mouseMoved'?0:1});};
// The middle of an element in one of the host's frames, in host coordinates.
const middle=(frame,find)=>w.waitFor(()=>w.hostEval(`(()=>{const fr=document.getElementById(${jsLiteral(frame)}),d=fr.contentDocument,el=${find};
 if(!el)return null;const a=fr.getBoundingClientRect(),b=el.getBoundingClientRect();
 return b.width?{x:Math.round(a.x+b.x+b.width/2),y:Math.round(a.y+b.y+b.height/2)}:null;})()`),Boolean,'the element '+find,4000);
const icon=id=>middle('strip',`d.querySelector('#islandPill .island-dot[data-tab-id='+JSON.stringify(${jsLiteral(String(id))})+']')`);
const choose=async action=>click(await middle('overlay',`d.querySelector('body > .prototype-tab-menu button[data-action='+JSON.stringify(${jsLiteral(action)})+']:enabled')`),'left');
const chooseGroup=async name=>click(await middle('overlay',`[...d.querySelectorAll('body > .prototype-tab-menu button[data-action="group-move"]:enabled')].find(b=>b.textContent===${jsLiteral(name)})`),'left');
const shot=async name=>{const s=await f.host.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(s.data,'base64'));};
const closeIsland=async()=>{await w.hostEval("window.BlancPrototypeHost.api.closeOverlay('escape')");
 await w.waitFor(()=>w.hostEval("document.getElementById('overlay').hidden"),Boolean,'the closed Island',4000);};
const api=(name,...args)=>w.hostEval(`window.BlancPrototypeHost.api[${jsLiteral(name)}](...${jsLiteral(args)})`);
const tab=async id=>(await w.state()).tabs.find(t=>String(t.id)===String(id));
const groupName=async id=>{const s=await w.state(),t=s.tabs.find(t=>String(t.id)===String(id));return s.groups.find(g=>g.id===t.groupId)?.name??null;};
// Right-click the tab's icon in the closed Island; the menu must name that tab.
const openMenu=async(id,title)=>{
 await click(await icon(id),'right');
 const name=await w.waitFor(()=>w.hostEval(`${MENU}?.getAttribute('aria-label')??null`),Boolean,'the menu of '+title,4000);
 assert.equal(name,title,'the menu belongs to the clicked tab');};
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==="1"});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 f.server.removeAllListeners('request');
 f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>Menu ${q.url.slice(1)}</title><body></body>`);});
 const ids={};for(const p of ['pin','work','folded','open','current','trip'])ids[p]=await w.call('openTab',f.base+'/'+p);
 await w.call('pinTab',ids.pin);
 for(const p of ['work','folded'])await w.call('groupTabByName',ids[p],'Work');
 await w.call('groupTabByName',ids.trip,'Trip');
 const front=async id=>{await w.call('activateTab',id);await (await tabPage(w,id)).bringToFront();
  await w.waitFor(()=>w.snapshot(),s=>s.windowActive===true&&String(s.activeTabId)===String(id),'the test window in front',4000);};
 // The closed Island shows the pins and the current tab's run of loose tabs, so
 // the two loose pages sit side by side between the groups.
 await front(ids.current);result.realPointer=await avoidRealPointer(f);

 await openMenu(ids.open,'Menu open');await choose('group');await shot('open-groups');await chooseGroup('Trip');
 await w.waitFor(()=>groupName(ids.open),name=>name==='Trip','the open tab in Trip',4000);
 assert.equal(String((await w.snapshot()).activeTabId),String(ids.current),'the current tab stays current');
 result.checks.push('an open icon that is not the current tab joins an existing group');
 await closeIsland();

 await openMenu(ids.pin,'Menu pin');
 for(const scheme of ['light','dark']){await f.host.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:scheme}]});await shot('pin-menu-'+scheme);}
 await f.host.send('Emulation.setEmulatedMedia',{features:[]});
 await choose('group');await shot('pin-groups');await chooseGroup('Trip');
 await w.waitFor(()=>groupName(ids.pin),name=>name==='Trip','the pinned tab in Trip',4000);
 assert.equal((await tab(ids.pin)).pinned,true,'the tab keeps its pin in the group');
 result.checks.push('a pinned tile joins an existing group and stays pinned');
 await closeIsland();

 // New Group… from a pin: the name prompt is bound to that tab, which keeps its pin.
 await api('setTabGroup',String(ids.pin),null);
 await w.waitFor(()=>tab(ids.pin),t=>t.pinned&&!t.groupId,'the pin as a tile again',4000);
 await openMenu(ids.pin,'Menu pin');await choose('group');await shot('pin-new-group');await choose('group-new');
 await w.waitFor(()=>w.hostEval(`${OV}.querySelector('#addressInput').value`),v=>v.startsWith('/group'),'the group name prompt',4000);
 await f.host.send('Input.insertText',{text:'Mail'});
 for(const type of ['keyDown','keyUp'])await f.host.send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,...(type==='keyDown'?{text:'\r'}:{})});
 await w.waitFor(()=>groupName(ids.pin),name=>name==='Mail','the pinned tab in a new group',4000);
 assert.equal((await tab(ids.pin)).pinned,true,'the tab keeps its pin in the new group');
 assert.equal(await groupName(ids.current),null,'the current tab joins nothing');
 result.checks.push('New Group… on a pinned tile makes a group and keeps the pin');
 await closeIsland();
 // Several tabs, one of them pinned: a selection's New Group….
 assert.equal(await api('groupTabsByName',[String(ids.pin),String(ids.current)],'Both'),true);
 for(const id of [ids.pin,ids.current])await w.waitFor(()=>groupName(id),name=>name==='Both','both tabs in the new group',4000);
 assert.deepEqual([(await tab(ids.pin)).pinned,(await tab(ids.current)).pinned],[true,false],'only the pin stays pinned');
 result.checks.push('a selection with a pin makes a group and keeps the pin');

 await front(ids.work);
 const work=(await w.state()).groups.find(g=>g.name==='Work');
 if(!work.collapsed)await w.call('toggleGroup',work.id);
 await w.waitFor(()=>w.state(),s=>s.groups.find(g=>g.id===work.id).collapsed===true,'Work folded',4000);
 await openMenu(ids.folded,'Menu folded');
 assert.equal(await w.hostEval(`[...${OV}.querySelectorAll('#islandList [data-tab-id]')].some(r=>r.dataset.tabId===${jsLiteral(String(ids.folded))})`),false,'the folded tab has no row in the panel');
 await choose('group');
 assert.deepEqual(await w.hostEval(`[...${MENU}.querySelectorAll('[data-action="group-move"]')].filter(b=>b.getAttribute('aria-checked')==='true').map(b=>b.textContent)`),['Work']);
 await shot('folded-groups');await choose('group-none');
 await w.waitFor(()=>groupName(ids.folded),name=>name===null,'the folded tab out of its group',4000);
 result.checks.push('a tab in a folded group opens its own menu, with its group checked, and leaves the group');
 await assertRendering(e=>f.host.eval(e));result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;await shot('failure').catch(()=>{});}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
