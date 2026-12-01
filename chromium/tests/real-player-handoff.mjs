// The real Mac handoff to an installed Blanc Player (design
// docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md):
// a launch without test hooks, so the build calls NSWorkspace for real.
// Blanc Player must be installed and running with a debugging port
// (PLAYER_PORT), so this can see each page arrive there. Pages load as typed
// addresses (CDP Page.navigate, browser-initiated, typed transition).
//   PLAYER_PORT=55950 node chromium/tests/real-player-handoff.mjs CONFIG OUT
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';import {waitFor} from './lib/cdp.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
fs.mkdirSync(out,{recursive:true});
const port=process.env.PLAYER_PORT,f=new NativeFixture(),parent=fs.mkdtempSync(path.join(os.tmpdir(),'real-player-'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),result={candidate:config.candidate,checks:[]};
const playerPages=async()=>(await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t=>t.type==='page').map(t=>t.url);
const arrives=url=>waitFor(playerPages,pages=>pages.includes(url),'Blanc Player showing '+url,15000);
try{
 assert.ok(port,'PLAYER_PORT');
 await f.launch(config,path.join(parent,'fixture'),{testHooks:false,diskAssets:false});
 f.server.removeAllListeners('request');
 f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>Watch</title><video></video><script>navigator.requestMediaKeySystemAccess('com.widevine.alpha',[{initDataTypes:['cenc'],videoCapabilities:[{contentType:'video/mp4; codecs="avc1.42E01E"'}]}]).catch(()=>0);</script>`);});
 const site=f.base.replace('127.0.0.1','localhost');
 const target=await waitFor(async()=>(await f.targets()).find(t=>t.type==='page'&&t.url.startsWith(f.base)),Boolean,'the first tab',15000);
 const page=await f.connectTarget(target);
 const go=async url=>{await page.send('Page.navigate',{url});await sleep(2500);};
 const notice=()=>f.host.eval('window.BlancPrototypeHost.protectedNoticeState()');
 const shown=()=>waitFor(notice,n=>n.visible&&n.mode==='player'&&n.playerInstalled,'the Player notice',15000);

 // 1. Open in Blanc Player.
 await go(site+'/watch?open');const n=await shown();
 assert.equal(n.alwaysOffered,true);
 await f.host.eval("window.BlancPrototypeHost.protectedNotice('open')");await arrives(site+'/watch?open');
 result.checks.push('Open in Blanc Player opened the page in the installed Player');

 // 2. Always for the site, then a typed address on it goes straight to Player.
 await go(f.base+'/watch?always');await shown();
 await f.host.eval("window.BlancPrototypeHost.protectedNotice('always')");await arrives(f.base+'/watch?always');
 await go(f.base+'/plain?typed');await arrives(f.base+'/plain?typed');
 const now=(await f.targets()).find(t=>t.id===target.id)?.url;
 assert.equal(now,f.base+'/watch?always','expected the Blanc tab to stay on its page');
 result.checks.push('Always for the site opened it in Player, and a later typed address on it went straight to Player while the tab stayed');
 result.result='pass';
}catch(e){result.result='fail';result.error=String(e.stack||e);process.exitCode=1;console.error(e);}
finally{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');console.log(JSON.stringify(result));await f.close?.().catch(()=>0);fs.rmSync(parent,{recursive:true,force:true});}
