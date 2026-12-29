// The Electron profile importer, task 2 (plan
// docs/superpowers/plans/2026-11-16-electron-profile-importer.md): the
// Personal profile's Favorites, history, site icons, Start Page pins, Tab
// Archive and Spaces come across from an Electron Blanc data folder, which is
// left byte for byte as it was. The source is always the synthetic fixture in
// a temporary folder; no real profile, Keychain item or network is touched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {makeImportSource,digestTree} from './lib/profile-import-fixture.mjs';
import {nativeCall} from './lib/test-driver.mjs';
import {profileHosts} from './fork-steps/profiles.mjs';
const NAMED='profile_22222222222242228222222222222222';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-profile-import-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
const run=dir=>w.native('profileImportRun',[dir]);
const AT=1794614400000;
// Both apps drop an archived tab after 30 days, so the fixture's are made recent.
const ARCHIVED=Date.now()-86400000;
const archivedLately=dir=>{for(const folder of [dir,path.join(dir,'profiles',NAMED)]){const file=path.join(folder,'archive.json'),saved=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const entry of saved.entries)entry.archivedAt=ARCHIVED;fs.writeFileSync(file,JSON.stringify(saved));}};
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();

 // The test's own pages are already in history; imports are counted from here.
 const base=await w.native('profileImportHistoryCount');
 // 1. A damaged store: nothing of that profile is imported, and the store is named.
 const damaged=makeImportSource(parent,dir=>{archivedLately(dir);fs.writeFileSync(path.join(dir,'workspaces.json'),'{"workspaces": [}');
  const file=path.join(dir,'profiles',NAMED,'history.json'),history=JSON.parse(fs.readFileSync(file,'utf8'));delete history.siteIcons;fs.writeFileSync(file,JSON.stringify(history));});
 let r=await run(damaged.userData);
 assert.equal(r.ok,true);assert.deepEqual(r.errors,[{profile:'personal',store:'workspaces.json',reason:'invalid-json'}]);
 assert.equal(r.profiles.personal,undefined,'expected the damaged profile not imported');
 assert.equal((await w.api('listFavorites')).length,0,'expected no Favorite from a failed profile');
 assert.equal(await w.native('profileImportHistoryCount'),base,'expected no history from a failed profile');
 // Only that profile fails: the other one in the folder still comes across.
 assert.deepEqual(Object.keys(r.profiles),[NAMED]);
 assert.deepEqual(Object.keys((await w.native('profileImportState')).profiles??{}),[NAMED]);
 result.checks.push('a damaged store leaves its own profile untouched and is named, while the other profile still imports');

 // 2. Refusals: not a Blanc folder, and a source older than v1.40.0.
 const empty=path.join(parent,'empty');fs.mkdirSync(empty);
 assert.deepEqual(await run(empty),{ok:false,error:'no-source'});
 const old=makeImportSource(parent,dir=>{const file=path.join(dir,'settings.json');fs.writeFileSync(file,JSON.stringify({...JSON.parse(fs.readFileSync(file,'utf8')),lastRunVersion:'1.39.2'}));});
 assert.deepEqual(await run(old.userData),{ok:false,error:'unsupported-version',sourceVersion:'1.39.2'});
 assert.deepEqual(await run(path.join(parent,'missing')),{ok:false,error:'no-source'});
 result.checks.push('a folder that is not Blanc\'s, and one older than v1.40.0, are refused whole');

 const windowsBefore=(await w.native('profileImportWindows')).length;
 // 3. The fixture: the Personal profile comes across.
 const source=makeImportSource(parent,dir=>{archivedLately(dir);const file=path.join(dir,'settings.json');
  fs.writeFileSync(file,JSON.stringify({...JSON.parse(fs.readFileSync(file,'utf8')),islandSize:'large',islandHoverOpen:true,tabSleep:'6h',pageZoom:125,
   surfaceStyle:'bogus',tabSwitchOrder:'list',bangsEnabled:false,adblockExceptions:['example.org']}));
  // Shapes found on real profiles: an empty Space, and (for the named profile) a history file without site icons.
  const spaces=path.join(dir,'workspaces.json'),held=JSON.parse(fs.readFileSync(spaces,'utf8'));
  held.workspaces.push({...held.workspaces[0],id:'personal_empty',name:'Empty one',urls:[],groupIds:[],pinned:[],meta:[],groups:[],activeIndex:0,color:'#376694',symbol:'star'});
  // A pinned tab that browsed away from its own home address, with a name the
  // person gave it, beside a tab a restricted page opened.
  Object.assign(held.workspaces[0],{urls:['https://named.example.com/moved-on','https://named.example.com/restricted'],groupIds:[null,null],pinned:[true,false],activeIndex:0,
   meta:[{title:'Moved on',favicon:null,customTitle:'My pinned tab',pinnedHomeUrl:'https://named.example.com/home'},{title:'Restricted',favicon:null}],
   documentPolicy:1,inheritsDocumentPolicy:[false,true]});
  fs.writeFileSync(spaces,JSON.stringify(held));
  const perms=path.join(dir,'site-permissions.json'),saved=JSON.parse(fs.readFileSync(perms,'utf8'));
  saved.decisions['https://old-deny.example.com|media']='deny';saved.decisions['https://old-allow.example.com|media']='allow';
  saved.decisions['not a site|geolocation']='allow';saved.decisions['https://odd.example.com|notifications']='maybe';
  fs.writeFileSync(perms,JSON.stringify(saved));});
 const before=digestTree(source.userData);
 r=await run(source.userData);
 assert.equal(r.ok,true,JSON.stringify(r).slice(0,400));assert.equal(r.sourceVersion,'1.49.1');assert.deepEqual(r.errors,[]);
 assert.deepEqual(r.profiles.personal,{favorites:2,history:5000,siteIcons:1,zoom:0,downloads:1,pins:1,archive:1,spaces:2,permissions:6,cookies:0});
 assert.deepEqual(Object.keys(r.profiles),['personal']);assert.deepEqual(r.alreadyImported,[NAMED],'expected the named profile, imported above, not imported again');
 const favorites=await w.api('listFavorites');
 assert.deepEqual(favorites.map(x=>[x.url,x.title,x.folder??null]),[['https://personal.example.com/zeta','Zeta','Reading'],['https://personal.example.com/alpha','Alpha',null]]);
 assert.ok(!favorites.some(x=>/removed/.test(x.url)),'expected no tombstoned Favorite');
 result.checks.push('Favorites come across in order, with their folder, without tombstones');

 // 4. History: 5,000 visits with their own times and titles.
 assert.equal(await w.native('profileImportHistoryCount'),base+5000);
 const recent=(await w.api('listHistory',[{limit:20}])).filter(x=>x.url.startsWith('https://example.com/personal/')).slice(0,5);
 assert.deepEqual(recent.map(x=>[x.url,x.title]),[0,1,2,3,4].map(i=>[`https://example.com/personal/visit-${i}`,`Visit ${i}`]));
 const when=recent.map(x=>x.visitedAt??x.time??x.lastVisit);
 assert.deepEqual(when,[0,1,2,3,4].map(i=>AT-i),'expected each visit\'s own time: '+JSON.stringify(recent[0]));
 result.checks.push('history has the 5,000 newest visits with their own times and titles');

 // 5. Pins and the archive.
 assert.deepEqual(await w.native('profileImportPins'),[{url:'https://personal.example.com/pin',title:'Pinned fixture'}]);
 const archived=await w.api('archiveList');
 assert.deepEqual(archived.map(x=>[x.id,x.url,x.title,x.archivedAt,x.spaceName]),[[`arch-${AT}-1`,'https://personal.example.com/archived','Saved reading',ARCHIVED,'Fixture space']]);
 result.checks.push('the Start Page pin and the archived tab come across');

 // 6. The Space, by name, with its tab.
 const spaces=(await w.api('listWorkspaces')).items;
 assert.deepEqual(spaces.map(x=>[x.name,x.tabCount]),[['Fixture space',2],['Empty one',1]]);
 const emptySpace=await w.native('profileImportSpace',[spaces[1].id]);
 assert.deepEqual(emptySpace.tabs.map(t=>t.url),['chrome://newtab/'],'expected an empty Space kept with one new tab');assert.equal(emptySpace.symbol,'star');
 // Read once the Shared Spaces pass has rewritten the closed Space's record,
 // which it does within a second or two, with Sync on or off.
 const space=await w.waitFor(()=>w.native('profileImportSpace',[spaces[0].id]),s=>Array.isArray(s?.sharedCapture?.tabIds),'the Shared Spaces pass over the imported Space',15000);
 assert.deepEqual(space.tabs.map(t=>[t.url,t.pinned,t.group,t.pinnedHomeUrl??null,t.inheritsDocumentPolicy??false]),[
  ['https://named.example.com/moved-on',true,-1,'https://named.example.com/home',false],
  ['https://named.example.com/restricted',false,-1,null,true]]);
 assert.deepEqual(space.sharedCapture.meta.map(m=>m.customTitle??null),['My pinned tab',null]);
 assert.equal(space.color,'#426c4c');assert.equal(space.symbol,'book');
 result.checks.push('the Space comes across with its name, color, symbol and tabs: a pin\'s home address, a tab\'s given name and a restricted tab\'s mark stay through the Shared Spaces pass');

 // 7. Settings and the install id.
 assert.equal(r.settings.synced>=3,true,JSON.stringify(r.settings));assert.deepEqual(r.settings.refused,[]);
 assert.deepEqual(r.settings.skipped,[{key:'surfaceStyle',reason:'invalid-value'}]);assert.equal(r.install,true);
 const names=['blanc.island.size','blanc.island.hover_open','blanc.prototype.quiet_delay','blanc.page_zoom','blanc.tabs.switch_order',
  'blanc.appearance.surface_style','blanc.telemetry.usage_ping','blanc.first_run.completed_at','blanc.telemetry.install'];
 const read=await w.native('profileImportPrefs',[names]);
 assert.deepEqual(read.prefs,{'blanc.island.size':'large','blanc.island.hover_open':true,'blanc.prototype.quiet_delay':'6h','blanc.page_zoom':125,
  'blanc.tabs.switch_order':'list','blanc.appearance.surface_style':'sunrise','blanc.telemetry.usage_ping':false,
  'blanc.first_run.completed_at':1794528000000,
  'blanc.telemetry.install':{id:'99999999-9999-4999-8999-999999999999',createdAt:1794528000000,day1Default:false,day1Browsed:true}});
 assert.equal(read.synced.theme,'dark');assert.equal(read.synced.bangsEnabled,false);assert.deepEqual(read.synced.adblockExceptions,['example.org']);
 result.checks.push('settings land in their preferences (a value the fork would refuse is skipped), and the install id is kept');

 // 7b. Site permissions: the answers Blanc asked about, kept as answered.
 const answer=(origin,kind)=>w.native('profileImportPermission',[origin,kind]);
 const site='https://personal.example.com';
 assert.deepEqual([await answer(site,'microphone'),await answer(site,'camera'),await answer(site,'geolocation'),await answer(site,'notifications')],['allow','deny','deny','allow']);
 // An old "media" answer covered both devices: a deny still holds for both;
 // an allow is asked again, as shipping does, because it may have been for one.
 assert.deepEqual([await answer('https://old-deny.example.com','microphone'),await answer('https://old-deny.example.com','camera')],['deny','deny']);
 assert.deepEqual([await answer('https://old-allow.example.com','microphone'),await answer('https://old-allow.example.com','camera')],['ask','ask']);
 assert.deepEqual([await answer('https://odd.example.com','notifications'),await answer('https://never-asked.example.com','geolocation')],['ask','ask']);
 assert.ok(!r.notImported.some(x=>/downloads\.json$/.test(x.source)),'expected the downloads list imported, not left behind');
 result.checks.push('site permissions keep their answers; an old broad allow is asked again; the downloads list comes across');

 // 8. The open session: Personal's saved window opens as a window of its own, quiet.
 assert.deepEqual(r.session,{windows:1,tabs:3,held:0});
 const windows=await w.waitFor(()=>w.native('profileImportWindows'),list=>list.length===windowsBefore+1&&list.some(x=>x.tabs.length===3),'the saved window to open',10000);
 await new Promise(r=>setTimeout(r,1500));
 assert.equal((await w.native('profileImportWindows')).length,windowsBefore+1,'expected one new window for Personal\'s saved window');
 const restored=windows.find(x=>x.tabs.some(t=>t.url==='https://example.com/left'));
 assert.ok(restored,'expected the saved window: '+JSON.stringify(windows).slice(0,600));
 result.sessionWindow=restored;
 assert.deepEqual(restored.tabs.map(t=>[t.url,t.pinned,t.group,t.groupColor]),[
  ['https://example.com/home',true,null,null],
  ['https://example.com/left',false,'Reading','#426c4c'],
  ['https://example.com/right',false,'Reading','#426c4c']]);
 assert.deepEqual(restored.tabs.map(t=>t.active),[false,true,false],'expected the saved current tab');
 // The two panes of the saved split are on screen, so they load (and, with
 // no network in a test, are titled by their host); the tab behind them stays
 // unloaded and keeps its saved title.
 assert.deepEqual(restored.tabs.map(t=>t.quiet),[true,false,false]);
 assert.equal(restored.tabs[0].title,'personal page 1');
 assert.deepEqual(restored.tabs.map(t=>[t.customTitle,t.pinnedHomeUrl,t.restricted]),[['Home fixture','https://example.com/home',false],['','',false],['','',false]]);
 assert.ok(restored.tabs[1].split&&restored.tabs[1].split===restored.tabs[2].split&&!restored.tabs[0].split,'expected the saved split');
 result.checks.push('the saved window opens with its tabs, titles, a tab\'s given name, pin, group, color, split and current tab, the others unloaded');

 // 9. The named profile is an ordinary Chromium profile with its own data and window.
 const hosts=await w.waitFor(()=>profileHosts(w),list=>list.some(x=>x.name==='Fixture profile'),'a window of the named profile',15000);
 const named=hosts.find(x=>x.name==='Fixture profile');
 assert.notEqual(named.directory,'Default');assert.ok(!hosts.some(x=>x.name==='Removed fixture'),'expected no profile for one being deleted');
 assert.deepEqual(await nativeCall(named.cdp,'profileImportFavorites'),[['https://named.example.com/zeta','Zeta','Reading'],['https://named.example.com/alpha','Alpha',null]]);
 const namedVisits=await nativeCall(named.cdp,'profileImportHistoryCount');
 assert.ok(namedVisits>=5000&&namedVisits<=5002,'expected the named profile\'s own 5,000 visits: '+namedVisits);
 assert.deepEqual(await nativeCall(named.cdp,'profileImportPins'),[{url:'https://named.example.com/pin',title:'Pinned fixture'}]);
 const namedPrefs=(await nativeCall(named.cdp,'profileImportPrefs',[['blanc.tabs.archive_entries','blanc.spaces.meta','blanc.island.size']])).prefs;
 assert.deepEqual(namedPrefs['blanc.tabs.archive_entries'].map(x=>x.id),[`arch-${AT}-2`]);
 assert.deepEqual(Object.values(namedPrefs['blanc.spaces.meta'].items).map(x=>x.name),['Fixture space']);
 assert.equal(namedPrefs['blanc.island.size'],'default','expected the named profile on Chromium\'s per-profile defaults');
 const namedWindow=(await w.native('profileImportWindows')).find(x=>x.tabs.some(t=>t.url==='https://named.example.com/page'));
 assert.ok(namedWindow&&namedWindow.tabs.length===1,'expected the named profile\'s saved window');
 assert.equal(namedWindow.profile,named.directory,'expected that window in the named profile');
 assert.deepEqual((await w.api('listFavorites')).map(x=>x.url),['https://personal.example.com/zeta','https://personal.example.com/alpha'],'expected Personal\'s Favorites to stay its own');
 const marker=await w.native('profileImportState');
 assert.deepEqual(Object.keys(marker.profiles).sort(),['personal',NAMED]);assert.equal(marker.profiles[NAMED].directory,named.directory);
 result.checks.push('the named profile is created as a Chromium profile with its own Favorites, history, pin, archive, Space and window');

 // 10. The source is untouched, and a second run adds nothing.
 assert.equal(digestTree(source.userData),before,'expected the Electron folder byte for byte as it was');
 const state=await w.native('profileImportState');
 assert.equal(state.sourceVersion,'1.49.1');
 r=await run(source.userData);
 assert.equal(r.ok,true);assert.deepEqual(r.profiles,{},'expected nothing imported twice');assert.deepEqual(r.alreadyImported.sort(),['personal',NAMED]);
 assert.equal((await w.api('listFavorites')).length,2);assert.equal(await w.native('profileImportHistoryCount'),base+5000);
 assert.equal((await w.api('listWorkspaces')).items.length,2);
 assert.equal((await w.native('profileImportWindows')).length,windowsBefore+1,'expected no window opened twice');
 assert.equal((await w.native('profileImportProfiles')).length,2,'expected no profile created twice');
 assert.equal(digestTree(source.userData),before);
 result.checks.push('the Electron folder is unchanged, and a second run imports nothing again');

 // 11. Opening the imported Space: its pin still knows its home address, and
 // the tab keeps its given name and the restricted one its mark.
 const opened=await w.api('openWorkspace',[spaces[0].id,{}]);assert.equal(opened?.ok,true,JSON.stringify(opened));
 const live=await w.waitFor(async()=>(await w.native('profileImportWindows')).find(x=>x.tabs.some(t=>t.url.endsWith('/moved-on'))),Boolean,'the imported Space to open',15000);
 const row=live.tabs.find(t=>t.url.endsWith('/moved-on'));
 assert.deepEqual([row.pinned,row.customTitle,row.pinnedHomeUrl],[true,'My pinned tab','https://named.example.com/home']);
 assert.equal(live.tabs.find(t=>t.url.endsWith('/restricted'))?.restricted,true);
 result.checks.push('the imported Space opens with its pin\'s home address, its tab\'s given name and its restricted tab still marked');
 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
