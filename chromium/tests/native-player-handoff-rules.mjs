// The protected-video notice's handoff to Blanc Player (design
// docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md):
// the site an Always rule stores, the shared sites that never get one, a
// stored list read back clean, and the command a Linux desktop entry gives.
// Pure rules, read through the test hooks; nothing is launched.
import fs from 'node:fs';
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
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-player-rules-'));
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 const site=url=>w.native('playerSiteFor',[url]);

 // 1. The site an Always rule stores: the registrable domain.
 assert.equal(await site('https://www.netflix.com/watch/1'),'netflix.com');
 assert.equal(await site('https://open.spotify.com/'),'spotify.com');
 assert.equal(await site('https://www.primevideo.com/'),'primevideo.com');
 assert.equal(await site('http://127.0.0.1:8080/x'),'127.0.0.1');
 result.checks.push('an Always rule stores the registrable domain, or the whole host when there is none');

 // 2. Shared sites and other schemes get none.
 for(const u of ['https://www.amazon.com/gp/video','https://www.amazon.co.uk/','https://play.google.com/','https://www.youtube.com/',
  'https://tv.apple.com/','https://www.microsoft.com/','https://www.facebook.com/','file:///x','blanc://newtab/'])
  assert.equal(await site(u),null,u);
 result.checks.push('shared sites (amazon.*, google.*, YouTube, Apple, Microsoft, Facebook) and non-web addresses get no Always rule');

 // 3. A stored list is read back clean.
 const many=Array.from({length:120},(_,i)=>`s${i}.example`);
 assert.deepEqual(await w.native('cleanPlayerSites',[['Netflix.com','netflix.com','https://hulu.com/','amazon.com','',7,...many]]),
  ['netflix.com',...many.slice(0,99)]);
 result.checks.push('a stored list keeps lowercase domains once, drops addresses, shared sites and junk, and keeps at most 100');

 // 4. Player's command from a Linux desktop entry.
 const entry='[Desktop Entry]\nName=Blanc Player\nExec="/home/u/Apps/Blanc Player.AppImage" --no-sandbox %U\nStartupWMClass=blanc-player\n[Desktop Action x]\nExec=other\n';
 const command=(text,url)=>w.native('playerCommandFromDesktopEntry',[text,url]);
 assert.deepEqual(await command(entry,'https://www.netflix.com/'),['/home/u/Apps/Blanc Player.AppImage','--no-sandbox','https://www.netflix.com/']);
 assert.deepEqual(await command(entry.replace(' %U',''),'https://a.example/'),['/home/u/Apps/Blanc Player.AppImage','--no-sandbox','https://a.example/']);
 assert.deepEqual(await command(entry.replace('%U','%F %u %i'),'https://a.example/'),['/home/u/Apps/Blanc Player.AppImage','--no-sandbox','https://a.example/']);
 assert.equal(await command(entry.replace('blanc-player','blanc'),'https://a.example/'),null);
 assert.equal(await command('[Desktop Entry]\nStartupWMClass=blanc-player\n','https://a.example/'),null);
 result.checks.push('a desktop entry for blanc-player gives its Exec with the address for %U or %u, other field codes dropped');

 result.result='pass';console.log(JSON.stringify(result,null,1));
}catch(error){result.result='fail';result.error=String(error?.stack??error);process.exitCode=1;console.error(error);}
finally{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');await f.close?.().catch(()=>0);fs.rmSync(parent,{recursive:true,force:true});}
