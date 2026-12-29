import fs from 'node:fs';
import {phase} from './timing.mjs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {loadShippingModule}=createRequire(import.meta.url)('./shipping-core.cjs');
// Shipping hooks.js TLS fixtures: secure.test is trusted only by the per-run
// SPKI pin; badcert.test's key is deliberately left out of it.
function mintCertificate(dir,name,hosts=[name],file=name){
  const key=path.join(dir,file+'-key.pem'),cert=path.join(dir,file+'-cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-keyout',key,'-out',cert,'-days','2','-nodes','-subj','/CN='+name,'-addext','subjectAltName='+hosts.map(h=>'DNS:'+h).join(',')],{stdio:'pipe'});
  const spki=crypto.createHash('sha256').update(crypto.createPublicKey(fs.readFileSync(cert)).export({type:'spki',format:'der'})).digest('base64');
  return {key:fs.readFileSync(key),cert:fs.readFileSync(cert),spki};
}
// Like shipping's BeforeAll, certificate material belongs to this runner,
// not a browser profile. Every case still owns fresh profiles, servers,
// response state, TLS contexts and certificate exception decisions. The five
// keys stay distinct; nothing is shared across runner processes or persisted.
const certificateCache=new Map();
export function fixtureCertificate(name,hosts=[name],file=name){
 const key=JSON.stringify([name,hosts,file]);
 if(!certificateCache.has(key)){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-fixture-cert-'));
  try{certificateCache.set(key,mintCertificate(dir,name,hosts,file));}
  finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 const value=certificateCache.get(key);
 return {key:Buffer.from(value.key),cert:Buffer.from(value.cert),spki:value.spki};
}
// What a browser that doesn't quit is waiting on (local-profiles:27 hung on the
// Mac nights of December 12 and 16, 2026, with nothing in its log to say why).
// macOS only, where `sample` ships with the system; a failed sample says nothing.
function sampleStuckQuit(pid,file){
 if(process.platform!=='darwin'||!pid)return;
 try{execFileSync('/usr/bin/sample',[String(pid),'1','-mayDie','-file',file],{stdio:'ignore',timeout:20000});}catch{}
}
// Local-use names (F39/N5): two untrusted keys A and B, plus one trusted by pin.
const LOCAL_HOSTS=['nas.home.arpa','lab.home.arpa'];
const TLS_HOSTS=['insecure.test','secure.test','badcert.test',...LOCAL_HOSTS];
import {connect, waitFor, pause} from './cdp.mjs';
import {chromeProfileRoot,listProcesses,candidateIdentityFiles,initialWindowFlags} from './platform.mjs';
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
// Shipping's acceptance home: a Chrome with two profiles to import from.
function browserHome(fixture){
 const home=fs.mkdtempSync(path.join(process.platform==='linux'?fixture.directory:os.tmpdir(),'blanc-browser-home-'));fixture.browserHome=home;
 const root=chromeProfileRoot(home);
 fs.mkdirSync(path.join(root,'Default'),{recursive:true});fs.mkdirSync(path.join(root,'Profile 1'),{recursive:true});
 fs.writeFileSync(path.join(root,'Local State'),JSON.stringify({profile:{info_cache:{Default:{name:'Acceptance profile'},'Profile 1':{name:'Tab migration fixture'}}}}));
 fs.writeFileSync(path.join(root,'Default','Bookmarks'),JSON.stringify({roots:{
  bookmark_bar:{type:'folder',name:'Bookmarks bar',children:[
   {type:'url',name:'Migration one',url:'https://migration-one.example/',date_added:'13370000000000000'},
   {type:'folder',name:'Reading',children:[{type:'url',name:'Migration two',url:'https://migration-two.example/',date_added:'13371000000000000'},
    {type:'url',name:'Browser internals',url:'chrome://settings/'}]}]},
  other:{type:'folder',name:'Other bookmarks',children:[{type:'url',name:'Migration three',url:'https://migration-three.example/'}]}}}));
 fs.writeFileSync(path.join(root,'Profile 1','Bookmarks'),JSON.stringify({roots:{bookmark_bar:{type:'folder',name:'Bookmarks bar',
  children:[{type:'url',name:'Hotels',url:'https://hotels.example/stay'}]}}}));
 return home;
}
export class NativeFixture {
  async launch(config, directory, {testHooks=false, privateMode=false, pages=null, diskAssets=true, direct=null, installedHome=null, personHome=null, resolverMap=true} = {}) {
    this.directory=directory; this.connections=[]; this.sockets=new Set();
    if(fs.existsSync(directory))throw Error('Refusing to overwrite fixture');
    if(candidateIdentityFiles(config).some(([file,sha256])=>digest(file)!==sha256))throw Error('Candidate identity mismatch');
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    this.launchEnv=undefined;
    if(installedHome){
      if(process.platform!=='linux')throw Error('Installed fixture mode requires Linux');
      if(!path.isAbsolute(installedHome))throw Error('Expected an absolute disposable home');
      const configHome=path.join(installedHome,'.config');
      this.profile=path.join(configHome,'blanc-prototype');
      this.launchEnv={...process.env,HOME:installedHome,XDG_CONFIG_HOME:configHome,
        XDG_DATA_HOME:path.join(installedHome,'.local/share'),XDG_CACHE_HOME:path.join(installedHome,'.cache'),
        XDG_STATE_HOME:path.join(installedHome,'.local/state')};
      for(const key of ['CHROME_CONFIG_HOME','CHROME_USER_DATA_DIR','CHROME_DESKTOP'])delete this.launchEnv[key];
    }else{
      this.profile=path.join(directory,'profile');fs.mkdirSync(this.profile,{mode:0o700});
      // `personHome` ({home, config}): a disposable HOME and XDG_CONFIG_HOME in
      // place of the stand-in home, for the imports' own choice of folder.
      if(personHome){
        if(process.platform!=='linux')throw Error('A person\'s config home requires Linux');
        if(![personHome.home,personHome.config].every(p=>path.isAbsolute(p)))throw Error('Expected absolute disposable folders');
        this.launchEnv={...process.env,HOME:personHome.home,XDG_CONFIG_HOME:personHome.config};
        for(const key of ['CHROME_CONFIG_HOME','CHROME_USER_DATA_DIR'])delete this.launchEnv[key];
      }
    }
    const track=s=>{this.sockets.add(s);s.once('close',()=>this.sockets.delete(s));};
    // `pages` is an already-listening loopback page server ({base, close});
    // without one the fixture serves a single synthetic page.
    this.pages=pages;
    if(!pages){
      this.server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end('<title>Native test fixture</title><p>Local synthetic page</p>');});
      this.server.on('connection',track);
    }
    // The only egress the browser is given: it records each request's target
    // (CONNECT host:port, or an absolute URL) and refuses it. With
    // BLANC_EGRESS_LOG set, each record is appended there as one JSON line
    // (the outbound-isolation check, tests/outbound/).
    this.egress=[];
    this.proxy=net.createServer(s=>{track(s);s.once('data',chunk=>{
      const [method,target]=chunk.toString('latin1').split('\r\n',1)[0].split(' ');
      const record={at:new Date().toISOString(),method:method??'',target:target??''};
      this.egress.push(record);
      if(process.env.BLANC_EGRESS_LOG)fs.appendFileSync(process.env.BLANC_EGRESS_LOG,JSON.stringify(record)+'\n');
      // Armed by the F20 proxy scenario: an absolute-form request is answered
      // as an authenticating proxy, as shipping's fixtures server does.
      if(this.proxyAuthRequired&&/^http:\/\//.test(target??'')){
        const body='407 body for fixture-proxy';
        s.end(`HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="fixture-proxy"\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body}`);
        return;
      }
      s.destroy();});s.setTimeout(5000,()=>s.destroy());});
    for(const s of [this.server,this.proxy].filter(Boolean))await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});
    this.base=pages?pages.base:`http://127.0.0.1:${this.server.address().port}`;
    let tlsFlags=[];
    if(pages){
      const {startSecure}=loadShippingModule('test/desktop/support/fixtures-server.js');
      const secure=fixtureCertificate('secure.test'),untrusted=fixtureCertificate('badcert.test');
      this.secureServer=await startSecure(secure);this.untrustedServer=await startSecure(untrusted);
      this.secureBase=`https://secure.test:${this.secureServer.port}`;
      this.untrustedBase=`https://badcert.test:${this.untrustedServer.port}`;
      const local=Object.fromEntries(['a','b','trusted'].map(k=>[k,fixtureCertificate(LOCAL_HOSTS[0],LOCAL_HOSTS,'local-'+k)]));
      const pair=({key,cert})=>({key,cert});
      this.localServer=await startSecure(pair(local.a));
      this.localFixtures={handle:this.localServer,certA:pair(local.a),certB:pair(local.b),certTrusted:pair(local.trusted)};
      tlsFlags=[`--ignore-certificate-errors-spki-list=${secure.spki},${local.trusted.spki}`];
    }
    this.config=config;this.launches=0;this.exits=[];
    const packagedBlocker = installedHome || (process.platform==='linux' && !config.blockerAssets);
    this.flags=[...(installedHome?[]:[`--user-data-dir=${this.profile}`]),'--remote-debugging-port=0',
      ...(!installedHome&&diskAssets?[`--blanc-prototype-assets=${config.assets}`]:[]),
      ...(packagedBlocker?[]:[`--blanc-blocker-assets=${config.blockerAssets}`]),
      // `direct` (outbound-isolation controls only) drops the proxy and the
      // resolver map and adds its own flags, so the browser itself tries the
      // paths the OS block must stop.
      ...(direct?['--no-proxy-server',...direct]:[`--proxy-server=http://127.0.0.1:${this.proxy.address().port}`,`--proxy-bypass-list=127.0.0.1;localhost;${TLS_HOSTS.join(';')}`,
      // `resolverMap: false` (linux-frame.mjs's window-size check) leaves the
      // map out: Chromium warns about the flag in a bar between the Island
      // and the page. The proxy still keeps every other host local.
      ...(resolverMap?[`--host-resolver-rules=${TLS_HOSTS.map(h=>'MAP '+h+' 127.0.0.1, ').join('')}MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`]:[]),'--disable-quic']),...tlsFlags,
      ...initialWindowFlags(),
      ...(process.platform==='linux'&&config.deviceScaleFactor?['--force-device-scale-factor='+config.deviceScaleFactor]:[]),
      '--disable-background-networking','--no-first-run','--no-default-browser-check',...(installedHome?[]:['--use-mock-keychain']),
      ...(testHooks?['--blanc-test',...(installedHome||personHome?[]:[`--blanc-test-browser-home=${browserHome(this)}`])]:[]),...(privateMode?['--incognito']:[])];
    await this.start(this.base+'/initial');
    this.page=await connect((await this.targets()).find(t=>t.url===this.base+'/initial'));this.connections.push(this.page);
    await waitFor(this.snapshot,s=>s.tabs.some(t=>t.url===this.base+'/initial'&&!t.isLoading),'local page');
    if(privateMode){
      const info=(await this.browser.send('Target.getTargets')).targetInfos;
      const h=info.find(t=>t.url.includes('/host.html')),p=info.find(t=>t.url===this.base+'/initial');
      const contexts=await this.browser.send('Target.getBrowserContexts');
      if(!h.browserContextId||h.browserContextId===contexts.defaultBrowserContextId||h.browserContextId!==p.browserContextId)throw Error('Private native context not established');
    }
    return this;
  }
  // One browser process on the fixture profile; `url` is the launch page, or
  // none for a relaunch, where the browser's own session restore decides.
  // `waitBlocker:false` skips the ready wait: after a crash relaunch the
  // window may hold nothing but Chromium's native "Restore pages?" bubble,
  // which starts no web page and so never starts the blocker.
  async start(url=null,{waitBlocker=true}={}){
    return phase('browserLaunch',async()=>{
    this.exit=null;this.launchError=null;fs.rmSync(path.join(this.profile,'DevToolsActivePort'),{force:true});
    const fd=fs.openSync(path.join(this.directory,'browser.log'),'a');
    const child=this.process=spawn(this.config.executable,[...this.flags,...(this.extraArgs||[]),...(url?[url]:[])],{stdio:['ignore',fd,fd],env:this.launchEnv});
    fs.closeSync(fd);this.launches++;
    child.on('exit',(code,signal)=>{this.exits.push({code,signal});if(this.process===child)this.exit={code,signal};});
    child.on('error',e=>{this.launchError=e.message;});
    this.port=await waitFor(()=>{if(this.launchError)throw Error(this.launchError);return +fs.readFileSync(path.join(this.profile,'DevToolsActivePort'),'utf8').split('\n')[0];},p=>p>0,'debug port');
    this.targets=()=>fetch(`http://127.0.0.1:${this.port}/json/list`).then(r=>r.json());
    this.browser=await connect(await fetch(`http://127.0.0.1:${this.port}/json/version`).then(r=>r.json()));this.connections.push(this.browser);
    const targets=await waitFor(this.targets,ts=>ts.some(t=>t.url.includes('/host.html'))&&(!url||ts.some(t=>t.url===url)),'Island');
    const hostTarget=targets.find(t=>t.url.includes('/host.html'));this.hostTargetId=hostTarget.id;
    this.host=await connect(hostTarget);this.connections.push(this.host);
    this.snapshot=()=>this.host.eval('window.BlancPrototypeHost.api.getAllTabs()');
    if(waitBlocker)await phase('blockerReadiness',()=>waitFor(this.snapshot,s=>s.blockerHealth==='ready','blocker'));
    });
  }
  // Quit (Browser.close, which must exit cleanly) or crash (SIGKILL), keeping
  // the profile and fixture servers for the next start.
  async stop({crash=false}={}){
    const child=this.process;
    if(crash)child.kill('SIGKILL');else try{await this.browser.send('Browser.close');}catch{}
    for(const c of this.connections)try{c.close();}catch{}
    this.connections=[];
    for(let i=0;i<150&&!this.exit;i++)await pause(100);
    if(!this.exit){
      if(!crash)sampleStuckQuit(child.pid,path.join(this.directory,'quit-sample.txt'));
      throw Error('Browser did not exit after '+(crash?'SIGKILL':'quit'));
    }
    if(!crash&&this.exit.code!==0){
      const watchdog=fs.readFileSync(path.join(this.directory,'browser.log'),'utf8').split('\n').filter(l=>/watchdog/i.test(l)).at(-1);
      throw Error('Browser quit with '+JSON.stringify(this.exit)+(watchdog?': '+watchdog.trim():''));
    }
  }
  // A browser its teardown watchdog terminates can orphan helpers. Every
  // helper carries this fixture's unique profile path, so only those match.
  reapHelpers(){
    if(!this.profile)return [];
    const flag='--user-data-dir='+this.profile;
    const orphans=listProcesses().filter(p=>p.command.includes(flag+' ')||p.command.endsWith(flag)).map(p=>p.pid).filter(pid=>pid!==process.pid);
    for(const pid of orphans)try{process.kill(pid,'SIGKILL');}catch{}
    this.reapedHelpers=orphans.length;return orphans;
  }
  async connectTarget(target){const c=await connect(target);this.connections.push(c);return c;}
  async close(){
    if(this.browser)try{await this.browser.send('Browser.close');}catch{}
    for(const c of this.connections||[])try{c.close();}catch{}
    if(this.process)for(let i=0;i<100&&!this.exit;i++)await pause(100);
    if(this.process&&!this.exit){this.process.kill('SIGTERM');for(let i=0;i<50&&!this.exit;i++)await pause(100);}
    for(const s of this.sockets||[])s.destroy();
    for(const s of [this.server,this.proxy])if(s?.listening)await new Promise(resolve=>s.close(resolve));
    if(this.pages)await this.pages.close();
    for(const s of [this.secureServer,this.untrustedServer,this.localServer])if(s)await s.close();
    this.reapHelpers();
    return this.exit;
  }
}
