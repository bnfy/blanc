// The Blanc Player notice and its Settings list, captured for the owner
// (design docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md):
// the notice with Player installed (Not now, Always, Open in Blanc Player)
// and without it (Get Blanc Player), in light and dark, and Settings →
// Privacy's Sites that open in Blanc Player. Captures the browser window by
// its id, so it needs no focus; over SSH screencapture can't read the screen,
// so run it from a logged-in session.
//   swiftc -O -o /tmp/window-id chromium/tests/lib/window-id.swift
//   WINID=/tmp/window-id node chromium/tests/native-player-notice-captures.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {inSettings} from './adapters/commands.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,shots:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-player-notice-'));
const WINID=process.env.WINID;assert.ok(WINID,'WINID names the window-id helper');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// A page that asks for Widevine, as a streaming site does.
const serve=(q,r)=>{r.writeHead(200,{'content-type':'text/html'});
 r.end(`<title>Watch</title><body style="font:15px system-ui;padding:40px">A video page<video></video><script>navigator.requestMediaKeySystemAccess('com.widevine.alpha',[{initDataTypes:['cenc'],videoCapabilities:[{contentType:'video/mp4; codecs="avc1.42E01E"'}]}]).catch(()=>0);</script>`);};
const shown=()=>w.waitFor(()=>w.hostEval(`(()=>{const fr=document.getElementById('protectedNotice');return !fr.hidden&&fr.contentDocument?.readyState==='complete'&&!!fr.contentDocument.getElementById('protectedOpen');})()`),Boolean,'the notice',12000);
const capture=async name=>{
 await w.call('focusWindow');await pause(1200);
 const id=execFileSync(WINID,[String(f.process.pid)],{encoding:'utf8'}).trim();assert.ok(Number(id)>0,'the browser window\'s id');
 execFileSync('screencapture',['-x','-o',`-l${id}`,path.join(out,name)]);result.shots.push(name);console.log('captured',name);
};
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==='1'});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 f.server.removeAllListeners('request');f.server.on('request',serve);
 const site=f.base.replace('127.0.0.1','localhost');
 await w.native('setProtectedMediaChannel',['release']);
 const tab=await w.call('openTab',f.base+'/plain');
 for(const theme of ['light','dark']){
  result[theme]=await w.call('setAppearance',theme);
  for(const [name,installed] of [['player',true],['get',false]]){
   await w.native('resetProtectedMedia');await w.native('setProtectedMediaPlayerInstalled',[installed]);
   await w.call('activateTab',tab);await w.call('navigateTab',tab,`${site}/watch?${theme}-${name}`);await shown();
   await capture(`${theme}-notice-${name}.png`);
  }
 }
 // Settings → Privacy with two sites.
 await w.call('setAppearance','light');
 await w.native('setPlayerSites',[['netflix.com','spotify.com']]);
 await w.api('openPage',['settings','privacy']);
 await inSettings(w,'privacy',(a,d)=>{const list=d.find('#blancPlayerSites');list?.scrollIntoView({block:'center'});return {value:!!list};});
 await capture('light-settings.png');
 await w.hostEval('window.BlancPrototypeHost.closeSheet()');
 await w.native('setPlayerSites',[[]]);
 result.result='captured';
}catch(error){result.result='fail';result.error=String(error?.stack??error);process.exitCode=1;console.error(error);}
finally{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');await f.close?.().catch(()=>0);fs.rmSync(parent,{recursive:true,force:true});}
