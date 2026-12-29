// What the blocker does inside pages, and what that costs. No suite scenario
// covers element hiding, and on 2026-12-23 Blanc Beta reached 4.5 GB on the
// owner's Mac because every frame was sent the blocker's whole procedural
// program (121 KB) four times a second. This checks that
// - plain and procedural rules hide what they should, in the page and in its
//   frames, when it loads, when it changes later, in a hidden tab, and when the
//   blocker is turned off and on without a reload;
// - an idle page's memory stays still while the blocker is on;
// - on a Mac, the Dock icon doesn't cost the browser process hundreds of MB.
//   node chromium/tests/native-blocker-pages.mjs CONFIG OUT
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';

const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,checks:[],failures:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-blocker-pages-'));
const pause=ms=>new Promise(r=>setTimeout(r,ms)),mac=process.platform==='darwin';
// Every part runs, so one failure doesn't hide the others.
const check=async(name,run)=>{
 try{const note=await run();result.checks.push(name+(note?` (${note})`:''));}
 catch(error){result.failures.push(`${name}: ${error.message.split('\n')[0]}`);}
};

// Bundled EasyList rules: ##.ad_728 and ##.ADBox everywhere, and the
// procedural animalfunfacts.net#?#center:has-text(ADVERT).
const HOST='animalfunfacts.net',QUIET='nas.home.arpa',BUSY='insecure.test';
const PARTS='<div class="ad_728">plain</div><center class="proc">ADVERT</center><center class="keep">story</center>';
const page=url=>{
 const frames=+(url.searchParams.get('frames')||0),bare=url.searchParams.has('bare');
 return '<!doctype html><title>Blocker page</title>'+(bare?'<p>idle, no script</p>':PARTS)+
  Array.from({length:frames},()=>`<iframe src="/?${bare?'bare':'frame'}"></iframe>`).join('');
};
// What each part of a document shows: '' when hidden.
const SHOWN=`(doc=>{const at=s=>[...doc.querySelectorAll(s)].map(e=>doc.defaultView.getComputedStyle(e).display==='none'?'':e.textContent).join('');
 return {plain:at('.ad_728'),late:at('.ADBox'),proc:at('.proc'),keep:at('.keep')};})`;
const shown=(p,frame=false)=>p.evalExpression(`${SHOWN}(${frame?'document.querySelector("iframe").contentDocument':'document'})`);
const hidden=s=>s.plain===''&&s.late===''&&s.proc==='';
const settled=(p,what,want,frame=false,timeout=4000)=>w.waitFor(()=>shown(p,frame),want,what,timeout);
const ADD='(()=>{const a=document.createElement("div");a.className="ADBox";a.textContent="late";const b=document.createElement("center");b.className="proc";b.textContent="ADVERT later";document.body.append(a,b);})()';

// A page's renderer: the process whose CPU time a busy loop in it raises. A
// new process isn't it, because Chromium keeps a spare one ready.
const cpu=async()=>new Map((await f.browser.send('SystemInfo.getProcessInfo')).processInfo.filter(p=>p.type==='renderer').map(p=>[p.id,p.cpuTime]));
const rendererOf=async p=>{
 const before=await cpu();await p.evalExpression('(()=>{const t=performance.now();while(performance.now()-t<600);})()');
 const [[pid,spent]]=[...await cpu()].map(([id,t])=>[id,t-(before.get(id)??0)]).sort((a,b)=>b[1]-a[1]);
 assert.ok(spent>0.4,'found the page\'s process');return pid;
};
const MB={B:1/1048576,KB:1/1024,MB:1,GB:1024};
const footprint=async(pid,line)=>{
 const {stdout}=await promisify(execFile)('/usr/bin/footprint',['-p',String(pid)]);
 const m=stdout.match(line);return m?+m[1]*MB[m[2]]:0;
};
const TOTAL=/phys_footprint:\s*([\d.]+) (\w+)/,CG_IMAGE=/^\s*([\d.]+) (\w+).*CG Image\s*$/m;

// The fixture's own flags, with the rule's site sent to the page server too.
f.extraArgs=[`--host-resolver-rules=${[HOST,QUIET,BUSY].map(h=>`MAP ${h} 127.0.0.1, `).join('')}MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
 `--proxy-bypass-list=127.0.0.1;localhost;${[HOST,QUIET,BUSY].join(';')}`];
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:process.env.DISK_ASSETS==='1'});
 await installDriver(f.host);await assertRendering(e=>f.host.eval(e));await w.reset();
 f.server.removeAllListeners('request');
 f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(page(new URL(q.url,'http://page')));});
 const port=f.server.address().port,open=async(host,query)=>tabPage(w,await w.call('openTab',`http://${host}:${port}/?${query}`));
 assert.equal((await w.snapshot()).adblockEnabled,true);

 const site=await open(HOST,'frames=1');
 await check('plain and procedural rules hide their elements as the page loads, and nothing else',async()=>{
  assert.equal((await settled(site,'the page\'s ads hidden',hidden)).keep,'story');});
 await check('the same rules hide them inside a frame',async()=>{
  assert.equal((await settled(site,'the frame\'s ads hidden',hidden,true)).keep,'story');});
 await check('elements the page adds later are hidden',async()=>{
  await site.evalExpression(ADD);await settled(site,'the added ads hidden',hidden);});

 // The idle pages open over the first one, which is hidden from here on.
 const busy=await open(BUSY,'bare&frames=4');
 assert.equal(await site.evalExpression('document.visibilityState'),'hidden');
 await check('a hidden tab\'s page is still followed',async()=>{
  await site.evalExpression('window.sameDocument=true;'+ADD);await settled(site,'ads added to a hidden page hidden',hidden,false,8000);});

 // Idle memory: five frames and no script of their own.
 const pid=await rendererOf(busy);await pause(500);
 await busy.cdp.send('Memory.startSampling',{samplingInterval:32768,suppressRandomness:true});
 const from=mac?await footprint(pid,TOTAL):0,at=Date.now();
 await pause(12000);
 const seconds=(Date.now()-at)/1000,growth=mac?(await footprint(pid,TOTAL)-from)/seconds:null;
 const {profile}=await busy.cdp.send('Memory.getSamplingProfile');await busy.cdp.send('Memory.stopSampling');
 const bySize=new Map();for(const s of profile.samples)bySize.set(s.size,(bySize.get(s.size)??0)+Math.max(1,Math.round(s.total/s.size)));
 const repeated=[...bySize].filter(([size,n])=>size>=16384&&n>=8).map(([size,n])=>`${n} x ${size} B`);
 result.idle={seconds,growthMBPerSecond:growth,repeated};
 await check('an idle page isn\'t sent large scripts again and again',()=>{
  assert.deepEqual(repeated,[],`live copies after ${seconds.toFixed(0)} s: ${repeated.join(', ')}`);});
 if(mac)await check('an idle page\'s memory stays still',()=>{
  assert.ok(growth<0.25,`grew ${growth.toFixed(2)} MB a second`);return `${growth.toFixed(2)} MB a second`;});
 if(mac)await check('the Dock icon stays small in memory',async()=>{
  const image=await footprint(f.process.pid,CG_IMAGE);result.dockImageMB=image;
  assert.ok(image<40,`${image} MB of images`);return `${image.toFixed(1)} MB of images in the browser process`;});

 // Off and on again. The switch reloads only the tab in front, so the hidden
 // one keeps its document and takes the change in place.
 await check('turning the blocker off shows them again, and on hides them, in the same document',async()=>{
  const toggle=()=>w.hostEval('window.BlancPrototypeHost.api.toggleAdblock()');
  await toggle();assert.equal((await w.snapshot()).adblockEnabled,false);
  const off=await settled(site,'ads shown with the blocker off',s=>s.plain&&s.late&&s.proc);
  assert.equal(off.keep,'story');
  await toggle();assert.equal((await w.snapshot()).adblockEnabled,true);
  await settled(site,'ads hidden again',hidden,false,8000);await settled(site,'the frame\'s ads hidden again',hidden,true,8000);
  assert.equal(await site.evalExpression('window.sameDocument'),true,'the page was not reloaded');});
 result.pass=result.failures.length===0;
}catch(error){result.pass=false;result.failures.push(error.stack);}
finally{
 try{await f.close();}catch(error){result.failures.push('close: '+error.message);result.pass=false;}
 fs.rmSync(parent,{recursive:true,force:true});
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,1)+'\n');
 console.log(JSON.stringify(result,null,1));process.exitCode=result.pass?0:1;
}
