// X2, the protected-video notice (replacement spec D3; owner's design,
// 2026-11-16): a page that asks for protected playback gets a notice under
// the Island with Not now and Open in Blanc. Blanc Beta has no Widevine, so
// the request itself is the signal. Nothing leaves the machine: the pages are
// this test's own, and a test launch records the handoff instead of starting
// the Electron app.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createEvidenceDirectory} from './lib/evidence-file.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {inSettings} from './adapters/commands.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();createEvidenceDirectory(out);
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-protected-media-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
const here=path.dirname(fileURLToPath(import.meta.url));
const own=JSON.parse(fs.readFileSync(path.join(here,'../blanc/fork-strings.json'),'utf8'));
const shipping=JSON.parse(fs.readFileSync(path.join(here,'../../copy/messages/en.json'),'utf8'));
const shippingDe=JSON.parse(fs.readFileSync(path.join(here,'../../copy/messages/de.json'),'utf8'));
const text=key=>own[key]?.en??shipping[key].message;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// A page that asks for Widevine, as a streaming site does, and one that asks for nothing.
const serve=(q,r)=>{if(q.url.startsWith('/redirect?to=')){r.writeHead(302,{location:decodeURIComponent(q.url.slice(13))});r.end();return;}
 r.writeHead(200,{'content-type':'text/html'});
 // Asking alone, as a bot check does (apple.com's store, 2026-12-26): several
 // systems at once and no media element.
 const ask=`Promise.allSettled(['com.widevine.alpha','com.microsoft.playready','com.apple.fps','org.w3.clearkey'].map(k=>navigator.requestMediaKeySystemAccess(k,[{initDataTypes:['cenc'],videoCapabilities:[{contentType:'video/mp4; codecs="avc1.42E01E"'}]}]))).then(()=>{document.title='asked'})`;
 if(q.url.startsWith('/bot-check')){r.end(`<title>Shop</title><p>No video here</p>${q.url.includes('frame')?'<iframe src="/video-frame"></iframe>':''}<script>${ask}</script>`);return;}
 if(q.url.startsWith('/video-frame')){r.end('<title>Frame</title><video></video>');return;}
 // A player that asks first and then makes a video it never adds to the page (Spotify, Apple TV).
 if(q.url.startsWith('/late-video')){r.end(`<title>Player</title><script>${ask}.then(()=>{setTimeout(()=>{window.player=document.createElement('video')},1500)})</script>`);return;}
 // A page whose player is in a frame.
 if(q.url.startsWith('/framed-player')){r.end('<title>Framed</title><iframe src="/protected"></iframe>');return;}
 r.end(q.url.startsWith('/protected')
  ?`<title>Protected</title><video></video><script>navigator.requestMediaKeySystemAccess('com.widevine.alpha',[{initDataTypes:['cenc'],videoCapabilities:[{contentType:'video/mp4; codecs="avc1.42E01E"'}]}]).then(()=>{document.title='granted'},e=>{document.title='refused '+e.name});</script>`
  :`<title>Plain ${q.url}</title><p>${q.url}</p>`);};
// The notice as a person reads it.
const notice=()=>w.hostEval(`(()=>{const frame=document.getElementById('protectedNotice');const d=frame.contentDocument;
 if(frame.hidden||!d||d.readyState!=='complete'||!d.getElementById('protectedLater'))return {visible:false};
 const r=frame.getBoundingClientRect(),strip=document.getElementById('strip').getBoundingClientRect();
 return {visible:true,title:d.getElementById('protectedTitle').textContent,body:d.getElementById('protectedBody').textContent,
  buttons:[...d.querySelectorAll('button')].map(b=>b.textContent.trim()),belowIsland:r.top>=strip.bottom,centered:Math.abs((r.left+r.width/2)-innerWidth/2)<=2,
  focused:document.activeElement===frame};})()`);
const press=id=>w.hostEval(`(()=>{document.getElementById('protectedNotice').contentDocument.getElementById(${jsLiteral(id)}).click();return true;})()`);
const shown=label=>w.waitFor(notice,n=>n.visible,'the protected-video notice '+label,12000);
const hidden=label=>w.waitFor(notice,n=>!n.visible,'no protected-video notice '+label,8000);
const open=async url=>{const id=await w.call('openTab',url);await w.waitForState(s=>s.activeTabId===id&&s.tabs.some(t=>t.id===id&&!t.loading));return id;};
const urls=async()=>(await w.snapshot()).tabs.map(t=>t.url);
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();
 f.server.removeAllListeners('request');f.server.on('request',serve);
 const other=f.base.replace('127.0.0.1','localhost');
 await w.native('setProtectedMediaChannel',['beta']);await w.native('setProtectedMediaPlayerInstalled',[false]);
 await w.native('setProtectedMediaBlancInstalled',[true]);

 // 1. An ordinary page: nothing.
 const plain=await open(f.base+'/plain');await sleep(2500);
 assert.equal((await notice()).visible,false,'expected no notice on a page that asks for nothing');
 result.checks.push('a page that asks for nothing shows no notice');

 // 1b. Asking about protected playback without a video is not a video that needs
 // it: no notice, also when another frame of the page has an ordinary video.
 for(const address of ['/bot-check','/bot-check?frame']){
  const id=await open(f.base+address);
  await w.waitForState(s=>s.tabs.some(t=>t.id===id&&t.title==='asked'));await sleep(3000);
  assert.equal((await notice()).visible,false,'expected no notice on '+address);
  await w.call('closeTab',id);
 }
 result.checks.push('a page that only asks which systems the browser has, with no video of its own, shows no notice');

 // 1c. The players the notice is for: a video made after asking and never added
 // to the page, and a player in a frame. A dedicated video service needs only to ask.
 for(const address of ['/late-video','/framed-player']){
  const id=await open(f.base+address);await shown('on '+address);await w.call('closeTab',id);
 }
 result.checks.push('a player that makes its video after asking, or sits in a frame, shows the notice');
 await w.native('addVideoServiceForTest',['127.0.0.1']);
 const service=await open(f.base+'/bot-check?service');await shown('on a dedicated video service that only asked');
 await w.call('closeTab',service);await w.native('resetProtectedMedia');
 result.checks.push('a dedicated video service shows the notice as soon as it asks');

 // Blanc Player is public on the Mac and Windows (1.0.0, December 22, 2026), so
 // a beta there always shows the Player notice. A Linux beta without Player
 // keeps the released-Blanc one.
 const playerBeta=process.platform!=='linux';
 // 2. A page asking for protected playback: the notice, under the Island.
 const protectedTab=await open(f.base+'/protected');
 let n=await shown('on a page asking for protected playback');
 if(playerBeta){
  assert.equal(n.title,"Blanc can't play this video");assert.equal(n.body,'Protected video plays in Blanc Player, a small companion app.');
  assert.deepEqual(n.buttons,['Not now','Get Blanc Player']);
 }else{
  assert.equal(n.title,text('protectedMedia.title'));assert.equal(n.body,text('protectedMedia.body'));
  assert.deepEqual(n.buttons,[text('sharedSpaces.notNow'),text('protectedMedia.open')]);
  assert.equal(n.title,"Blanc Beta can't play this video yet");assert.equal(n.body,'Protected video works in the released Blanc app.');
  assert.deepEqual(n.buttons,['Not now','Open in released Blanc']);
 }
 assert.ok(n.belowIsland,'expected the notice below the Island');assert.ok(n.centered,'expected it centered');
 assert.equal(n.focused,false,'expected the notice not to take focus');
 result.checks.push('a page asking for protected playback shows the notice under the Island, in the owner\'s words, without taking focus');

 // 3. It belongs to that tab.
 await w.call('activateTab',plain);await hidden('on another tab');
 await w.call('activateTab',protectedTab);await shown('back on its tab');
 result.checks.push('the notice shows only while its tab is the current one');

 // 4. The Island panel takes its place while open.
 await w.call('openPanel');await hidden('while the Island panel is open');
 await w.call('closeOverlay');await shown('after the panel closes');
 result.checks.push('the open Island panel hides the notice, and closing it brings it back');

 // 5. Not now puts it away for the site, across a reload.
 await press('protectedLater');await hidden('after Not now');
 await w.call('navigateTab',protectedTab,f.base+'/protected?again');await sleep(3000);
 assert.equal((await notice()).visible,false,'expected Not now to hold for the site');
 result.checks.push('Not now puts the notice away for that site, across a reload');

 // 6. Another site asks afresh; leaving it takes the notice away.
 const second=await open(other+'/protected');await shown('on another site');
 await w.call('navigateTab',second,other+'/plain');await hidden('after leaving the site\'s protected page');
 result.checks.push('another site gets its own notice, and it goes when the tab leaves that page');

 if(!playerBeta){
 // 7. Open in Blanc hands the page's address to the Electron app.
 await w.native('resetProtectedMedia');const before=await urls();
 await w.call('navigateTab',second,other+'/protected?watch=1');await shown('before Open in Blanc');
 await press('protectedOpen');await hidden('after Open in Blanc');
 assert.deepEqual(await w.native('protectedMediaHandoffs'),[{url:other+'/protected?watch=1',handedOff:true,target:'blanc'}]);
 assert.equal((await urls()).length,before.length,'expected no tab opened by the handoff');
 result.checks.push('Open in Blanc hands the current page\'s address to the Electron app and puts the notice away');

 // 8. With the Electron app absent, the action is getting it.
 await w.native('resetProtectedMedia');await w.native('setProtectedMediaBlancInstalled',[false]);
 await w.call('navigateTab',second,other+'/protected?watch=2');n=await shown('with Blanc absent');
 assert.deepEqual(n.buttons,[text('sharedSpaces.notNow'),text('protectedMedia.getBlanc')]);
 await press('protectedOpen');
 await w.waitForState(s=>s.tabs.some(t=>/blanc\.day\/download/.test(t.url)||/blanc\.day\/download/.test(t.loadedUrl||'')));
 assert.deepEqual(await w.native('protectedMediaHandoffs'),[{url:other+'/protected?watch=2',handedOff:false,target:'blanc'}]);
 result.checks.push('with the released app absent the button reads Get released Blanc and opens its download page');
 }else{
 // 7b. A beta offers Player even where released Blanc is installed, never both.
 await w.native('resetProtectedMedia');await w.native('setProtectedMediaPlayerInstalled',[true]);
 await w.call('navigateTab',second,other+'/protected?watch=1');n=await shown('in a beta with Player installed');
 assert.deepEqual(n.buttons,['Not now','Always for localhost','Open in Blanc Player']);
 await press('protectedOpen');await hidden('after Open in Blanc Player in a beta');
 assert.deepEqual(await w.native('protectedMediaHandoffs'),[{url:other+'/protected?watch=1',handedOff:true,target:'player'}]);
 result.checks.push('a beta offers Blanc Player, not released Blanc, and Open hands it the page');
 }
 // ---- Blanc 2.0: the Player notice (design 2026-11-30-protected-video-player-handoff).
 await w.native('setProtectedMediaChannel',['release']);await w.native('setProtectedMediaPlayerInstalled',[true]);
 const playerButtons=['Not now','Always for localhost','Open in Blanc Player'];

 // 9. The owner's words, three buttons, and Open hands the page to Player.
 // (Check 8 left the download page's tab in front.)
 await w.native('resetProtectedMedia');await w.call('activateTab',second);
 await w.call('navigateTab',second,other+'/protected?p=1');n=await shown('in Blanc 2.0 with Player installed');
 assert.equal(n.title,"Blanc can't play this video");assert.equal(n.body,'Protected video plays in Blanc Player, a small companion app.');
 assert.deepEqual(n.buttons,playerButtons);assert.equal(n.focused,false);
 await press('protectedOpen');await hidden('after Open in Blanc Player');
 assert.deepEqual(await w.native('protectedMediaHandoffs'),[{url:other+'/protected?p=1',handedOff:true,target:'player'}]);
 result.checks.push('Blanc 2.0: "Blanc can\'t play this video", Not now / Always for the site / Open in Blanc Player, and Open hands the page to Player');

 // 10. Always hands the page off too and puts the notice away.
 await w.native('resetProtectedMedia');
 await w.call('navigateTab',second,other+'/protected?p=2');await shown('before Always');
 await press('protectedAlways');await hidden('after Always');
 assert.deepEqual(await w.native('protectedMediaHandoffs'),[{url:other+'/protected?p=2',handedOff:true,target:'player'}]);
 assert.deepEqual(await w.native('playerSites'),['localhost']);
 result.checks.push('Always for the site hands the page to Player, puts the notice away and stores the site');
 await w.native('setPlayerSites',[[]]);

 // 11. Without installation support, Get Blanc Player opens its page.
 await w.native('resetProtectedMedia');await w.native('setProtectedMediaPlayerInstalled',[false]);
 await w.call('navigateTab',second,other+'/protected?p=3');n=await shown('with Player absent');
 assert.deepEqual(n.buttons,['Not now','Get Blanc Player']);
 await press('protectedOpen');
 await w.waitForState(s=>s.tabs.some(t=>/blanc\.day\/player/.test(t.url)||/blanc\.day\/player/.test(t.loadedUrl||'')));
 assert.deepEqual(await w.native('protectedMediaHandoffs'),[{url:other+'/protected?p=3',handedOff:false,target:'player'}]);
 await w.call('activateTab',second);await sleep(1500);
 assert.equal((await notice()).visible,false,'expected the notice to stay away for the site after Get Blanc Player');
 result.checks.push('with Player absent the notice offers Get Blanc Player, which opens blanc.day/player, and stays away for that site');

 // Exercise the supported state with a loopback configuration and no click.
 const {generateKeyPairSync}=await import('node:crypto');
 const publicKey=generateKeyPairSync('ed25519').publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64');
 assert.equal(await w.native('setPlayerInstallTest',[{installFileUrl:f.base+'/player.json',
  platformKey:'mac-arm64',publicKey,outcome:'fails'}]),true);
 await w.native('resetProtectedMedia');
 await w.call('navigateTab',second,other+'/protected?p=install');
 n=await shown('with installation supported');
 assert.deepEqual(n.buttons,['Not now','Install Blanc Player']);
 assert.equal((await w.native('playerInstallStatus')).stage,'idle');
 result.checks.push('when supported the Player notice offers Install Blanc Player');

 // 12. A private tab hands nothing to Player (reduced-role spec decision 8,
 // 2026-11-30): the notice says protected video doesn't play there and
 // offers only Not now, and even a forced Open hands nothing off.
 await w.native('resetProtectedMedia');await w.native('setProtectedMediaPlayerInstalled',[true]);
 const privateTab=await w.call('openTab',other+'/protected?p=4',{private:true});
 await w.waitForState(s=>s.activeTabId===privateTab);n=await shown('in a private tab');
 assert.equal(n.body,text('protectedMedia.player.privateBody'));
 assert.deepEqual(n.buttons,['Not now']);
 await w.hostEval(`BlancPrototypeHost.protectedNotice('open')`);
 assert.deepEqual(await w.native('protectedMediaHandoffs'),[]);
 await w.native('setProtectedMediaPlayerInstalled',[false]);await w.native('resetProtectedMedia');
 await w.call('navigateTab',privateTab,other+'/protected?p=5');n=await shown('in a private tab without Player');
 assert.deepEqual(n.buttons,['Not now']);
 await w.native('setProtectedMediaPlayerInstalled',[true]);
 await w.call('closeTab',privateTab);
 result.checks.push('a private tab is offered only Not now, says protected video does not play there, and hands nothing off');

 // 13. A shared site gets no Always.
 await w.native('resetProtectedMedia');await w.native('addSharedVideoSiteForTest',['127.0.0.1']);
 const shared=await open(f.base+'/protected?p=5');n=await shown('on a shared site');
 assert.deepEqual(n.buttons,['Not now','Open in Blanc Player']);
 await w.call('closeTab',shared);
 result.checks.push('a shared site (amazon.com and the like) is offered Open in Blanc Player but never Always');

 // 14. German labels at a narrow window: nothing cut, the site whole, the card unclipped.
 await w.native('resetProtectedMedia');await w.call('activateTab',second);
 const size=await w.call('windowContentBounds');await w.call('setWindowContentSize',520,size.height);
 await w.call('navigateTab',second,other+'/protected?p=6');await shown('at a narrow window');
 const fit=await w.hostEval(`(()=>{const frame=document.getElementById('protectedNotice'),d=frame.contentDocument;
  const labels={protectedLater:${jsLiteral(shippingDe['sharedSpaces.notNow'].message)},protectedAlways:${jsLiteral(own['protectedMedia.player.always'].de.replace('{site}','localhost'))},protectedOpen:${jsLiteral(own['protectedMedia.player.open'].de)}};
  for(const [id,label] of Object.entries(labels))d.getElementById(id).textContent=label;
  return new Promise(r=>setTimeout(()=>{const card=d.getElementById('protectedNotice').getBoundingClientRect();
   r({cut:[...d.querySelectorAll('button')].filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.id),
    always:d.getElementById('protectedAlways').textContent,cardBottom:card.bottom,cardRight:card.right,
    frameHeight:frame.getBoundingClientRect().height,frameWidth:frame.getBoundingClientRect().width,cardWidth:card.width});},600));})()`);
 assert.deepEqual(fit.cut,[],'expected no German label cut: '+JSON.stringify(fit));
 assert.match(fit.always,/localhost/);assert.ok(fit.cardBottom<=fit.frameHeight,'expected the card unclipped: '+JSON.stringify(fit));
 assert.ok(fit.cardRight<=fit.frameWidth&&fit.cardWidth<=440,'expected the card within its frame and at most 440px: '+JSON.stringify(fit));
 // A longer site name wraps the buttons: the frame grows with the card and
 // nothing is cut; the short name again, and the frame shrinks back, so no
 // empty part of it covers the page.
 const measure=()=>w.hostEval(`(()=>{const fr=document.getElementById('protectedNotice'),d=fr.contentDocument;
  return {frame:fr.getBoundingClientRect().height,card:d.getElementById('protectedNotice').getBoundingClientRect().bottom,
   cut:[...d.querySelectorAll('button')].filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.id)};})()`);
 const setAlways=label=>w.hostEval(`(()=>{document.getElementById('protectedNotice').contentDocument.getElementById('protectedAlways').textContent=${jsLiteral(label)};return true;})()`);
 const one=await measure();
 await setAlways(own['protectedMedia.player.always'].de.replace('{site}','a-rather-long-streaming-service-name.example'));
 const grown=await w.waitFor(measure,r=>r.frame>one.frame,'the notice frame growing with wrapped buttons',6000);
 assert.deepEqual(grown.cut,[],'expected no label cut when the buttons wrap: '+JSON.stringify(grown));
 assert.ok(grown.card<=grown.frame,'expected the wrapped card unclipped: '+JSON.stringify(grown));
 await setAlways(own['protectedMedia.player.always'].de.replace('{site}','localhost'));
 const back=await w.waitFor(measure,r=>r.frame<grown.frame,'the notice frame shrinking back',6000);
 assert.ok(back.frame<=one.frame,'expected the frame back to its one-row height: '+JSON.stringify({one,back}));
 await w.call('setWindowContentSize',size.width,size.height);
 result.checks.push('in German at a 520px window no button label is cut and the site is whole; wrapped buttons grow the notice and it shrinks back after');

 // ---- Always sites: later visits the person starts go straight to Player.
 const handoffs=()=>w.native('protectedMediaHandoffs');
 const tabUrl=async id=>(await w.snapshot()).tabs.find(t=>String(t.id)===String(id))?.url;
 const settle=()=>sleep(1500);
 await w.native('setPlayerSites',[['localhost']]);await w.native('setProtectedMediaPlayerInstalled',[true]);
 await w.call('navigateTab',second,f.base+'/plain?start');await w.native('resetProtectedMedia');

 // 15. A typed address to an Always site goes to Player; the tab stays on its page.
 await w.call('navigateTab',second,other+'/plain?a=1').catch(()=>0);await settle();
 assert.deepEqual(await handoffs(),[{url:other+'/plain?a=1',handedOff:true,target:'player'}]);
 assert.equal(await tabUrl(second),f.base+'/plain?start');
 result.checks.push('a typed address on an Always site goes to Player, and the tab stays on its page');

 // 15b. A link from another app (the OS hands Blanc the address) goes to Player.
 await w.native('resetProtectedMedia');const appCount=(await w.snapshot()).tabs.length;
 assert.equal(await w.native(process.platform==='darwin'?'systemOpenURL':'externalLink',[other+'/plain?app=1']),true);
 await w.waitFor(handoffs,h=>h.length===1,'the handoff of a link from another app',8000);
 await w.waitForState(s=>s.tabs.length===appCount);
 assert.deepEqual(await handoffs(),[{url:other+'/plain?app=1',handedOff:true,target:'player'}]);
 result.checks.push('a link from another app to an Always site goes to Player, leaving no tab behind');

 // 16. A new tab opened for an Always site goes to Player and closes.
 await w.native('resetProtectedMedia');const count=(await w.snapshot()).tabs.length;
 await w.native('createTab',[other+'/plain?a=2']);
 await w.waitFor(handoffs,h=>h.length===1,'the new tab\'s handoff',8000);
 await w.waitForState(s=>s.tabs.length===count);
 assert.deepEqual(await handoffs(),[{url:other+'/plain?a=2',handedOff:true,target:'player'}]);
 result.checks.push('a new tab opened for an Always site hands it to Player and closes');

 // 17. A redirect into an Always site hands off the redirect's address.
 await w.native('resetProtectedMedia');await w.call('activateTab',second);
 await w.call('navigateTab',second,f.base+'/redirect?to='+encodeURIComponent(other+'/plain?a=3')).catch(()=>0);await settle();
 assert.deepEqual(await handoffs(),[{url:other+'/plain?a=3',handedOff:true,target:'player'}]);
 assert.equal(await tabUrl(second),f.base+'/plain?start');
 result.checks.push('a redirect into an Always site hands Player the redirect\'s address');

 // 18. Reload and Back to an Always page load in Blanc, with the notice.
 await w.native('setProtectedMediaPlayerInstalled',[false]);
 await w.call('navigateTab',second,other+'/protected?a=4');await shown('on an Always page loaded without Player');
 await w.native('setProtectedMediaPlayerInstalled',[true]);await w.native('resetProtectedMedia');
 await w.api('reload',[String(second)]);await settle();
 assert.equal(await tabUrl(second),other+'/protected?a=4');await shown('after a reload of an Always page');
 await w.call('navigateTab',second,f.base+'/plain?b=1');await w.call('goBack',second);await settle();
 assert.equal(await tabUrl(second),other+'/protected?a=4');
 assert.deepEqual(await handoffs(),[],'expected a reload and Back not to hand off');
 result.checks.push('a reload or Back to an Always page loads it in Blanc with the notice, nothing handed off');

 // 19. A tab brought back (Reopen Closed Tab; Spaces and synced tabs restore the same way) stays.
 const restoredCount=(await w.snapshot()).tabs.length;
 await w.call('closeTab',second);await w.waitForState(s=>s.tabs.length===restoredCount-1);
 await w.call('reopenClosed');await w.waitForState(s=>s.tabs.length===restoredCount);await settle();
 assert.ok((await w.snapshot()).tabs.some(t=>t.url===other+'/protected?a=4'),'expected the restored tab on its Always page');
 assert.deepEqual(await handoffs(),[],'expected a restored tab not to hand off');
 const third=(await w.snapshot()).tabs.find(t=>t.url===other+'/protected?a=4').id;
 result.checks.push('a restored tab on an Always site stays in Blanc (Reopen Closed Tab; Spaces and synced tabs restore the same way)');

 // 20. Player removed: the Always site loads in Blanc with Install, and the rule stays.
 await w.native('setProtectedMediaPlayerInstalled',[false]);await w.native('resetProtectedMedia');
 await w.call('activateTab',third);await w.call('navigateTab',third,other+'/protected?a=5');n=await shown('with Player removed');
 assert.deepEqual(n.buttons,['Not now','Install Blanc Player']);assert.deepEqual(await w.native('playerSites'),['localhost']);
 assert.deepEqual(await handoffs(),[]);
 result.checks.push('with Player removed an Always site loads in Blanc and offers Install Blanc Player; the rule stays');

 // 21. A launch that fails loads the page in Blanc, with the notice.
 await w.native('setProtectedMediaPlayerInstalled',[true]);await w.native('setProtectedMediaHandoffFails',[true]);
 await w.native('resetProtectedMedia');await w.call('navigateTab',third,f.base+'/plain?c=1');
 await w.call('navigateTab',third,other+'/protected?a=6').catch(()=>0);
 await w.waitFor(()=>tabUrl(third),u=>u===other+'/protected?a=6','the page loaded after a failed launch',10000);
 await shown('after a failed launch');
 assert.deepEqual(await handoffs(),[{url:other+'/protected?a=6',handedOff:true,target:'player'}]);
 await w.native('setProtectedMediaHandoffFails',[false]);
 result.checks.push('when Player fails to open, the Always page loads in Blanc with the notice');

 // 22. A private tab loads an Always site in Blanc.
 await w.native('resetProtectedMedia');
 const privateAlways=await w.call('openTab',other+'/plain?a=7',{private:true});await settle();
 assert.equal(await tabUrl(privateAlways),other+'/plain?a=7');assert.deepEqual(await handoffs(),[]);
 await w.call('closeTab',privateAlways);
 result.checks.push('a private tab loads an Always site in Blanc, never handing it off');

 // 23. A stored list is read back clean.
 const many=Array.from({length:120},(_,i)=>`s${i}.example`);
 await w.native('setPlayerSites',[['Netflix.com','amazon.com','https://x.example/',...many]]);
 assert.deepEqual(await w.native('playerSites'),['netflix.com',...many.slice(0,99)]);
 await w.native('setPlayerSites',[[]]);
 result.checks.push('a stored list with junk, a shared site and over 100 entries is read back clean');

 // 24. Settings → Privacy lists the sites, and Remove takes one out.
 await w.native('setPlayerSites',[['localhost','netflix.com']]);
 const listed=await inSettings(w,'privacy',async(a,d)=>{
  const rows=()=>d.all('.blanc-player-site').map(r=>r.textContent.trim());
  const before={title:d.find('#blancPlayerSitesTitle')?.textContent.trim()??null,rows:rows(),
   label:d.find('.blanc-player-site-remove[data-site="localhost"]')?.getAttribute('aria-label')??null};
  d.find('.blanc-player-site-remove[data-site="localhost"]')?.click();
  for(let i=0;i<50&&rows().length===before.rows.length;i++)await new Promise(r=>setTimeout(r,100));
  return {value:{...before,after:rows()}};
 });
 assert.deepEqual(listed,{title:'Sites that open in Blanc Player',rows:['localhost','netflix.com'],label:'Remove localhost',after:['netflix.com']});
 assert.deepEqual(await w.native('playerSites'),['netflix.com']);
 await w.native('setPlayerSites',[[]]);
 const empty=await inSettings(w,'privacy',(a,d)=>({value:d.find('#blancPlayerSites')===null}));
 assert.equal(empty,true,'expected no Blanc Player list when it is empty');
 result.checks.push('Settings → Privacy lists the sites that open in Blanc Player, Remove takes one out, and an empty list shows nothing');

 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory){
  try{fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));}
  catch(error){if(error.code!=='ENOENT')throw error;}
 }
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
